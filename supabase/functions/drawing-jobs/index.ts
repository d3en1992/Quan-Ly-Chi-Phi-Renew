// Edge Function drawing-jobs — cầu nối tab Tối Ưu Bản Vẽ với máy chủ bản vẽ (Google Cloud Run).
// Khóa của máy chủ chỉ nằm ở đây (secret), trình duyệt không bao giờ thấy. File đi thẳng trình duyệt ↔ máy chủ bằng link tạm có chữ ký.
//   create { feature, step, title, project_id, files: {"ban-ve": tên, "anh": tên, "ket-cau": tên}, sizes, options } → { job_id, upload: {vai: link PUT} }
//   start  { job_id }  tải file xong thì bắt đầu   ·  cancel { job_id }  hủy việc còn chờ
//   sync   {}          hỏi máy chủ các việc đang chạy, ghi vào drawing_jobs  ·  links { job_id } → { tên file: link tải 60 phút }
// Secret: DRAWING_API_URL (địa chỉ Cloud Run), DRAWING_API_KEY (= secret KHOA bên Google).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { type JobRow, jobOptions, patchFromServer, type ServerJob, stepAllowed } from '../_shared/drawings.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const env = (...names: string[]) => names.map((n) => Deno.env.get(n)).find(Boolean) ?? '';

const CAP_USD = 40; // trần tiền Gemini cả bộ công cụ (src/lib/calc/drawing-cost.ts)
const WATER_CAP_USD = 2; // phần nước (chức năng 5): anh Đen duyệt 24/12/2026, chạm trần thì vẫn vẽ nhưng không gọi AI
const COLS = 'id, status, progress, external_id, options, started_at, created_at';

/** Việc có gọi AI đang chờ / đang chạy cùng lúc: tiền chỉ biết khi xong, nên chặn gửi dồn để khỏi lọt trần */
const MAX_AI_RUNNING = 3;

class Fail extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Mã việc bên Google đưa vào đường dẫn: chỉ nhận chữ, số, gạch */
function jobPath(id: string | null, tail = ''): string {
  if (!id || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) throw new Fail(409, 'Việc này chưa có mã bên máy chủ bản vẽ, gửi lại việc mới');
  return `/viec/${id}${tail}`;
}

async function server<T>(method: string, path: string, body?: unknown): Promise<T | null> {
  const base = env('DRAWING_API_URL').replace(/\/+$/, '');
  const key = env('DRAWING_API_KEY');
  if (!base || !key) throw new Fail(503, 'Chưa nối máy chủ bản vẽ (thiếu DRAWING_API_URL / DRAWING_API_KEY)');
  let res: Response;
  try {
    res = await fetch(base + path, {
      method, headers: { 'X-Khoa': key, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new Fail(502, 'Máy chủ bản vẽ chưa trả lời, thử lại sau ít phút');
  }
  if (res.status === 404) return null;
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    if (res.status === 401) throw new Fail(503, 'Khóa nối máy chủ bản vẽ không đúng');
    throw new Fail(res.status === 409 ? 409 : 400, typeof data?.detail === 'string' ? data.detail : `Máy chủ bản vẽ lỗi ${res.status}`);
  }
  return data as T;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Chỉ nhận POST' });
  try {
    const url = env('SUPABASE_URL');
    const authHeader = req.headers.get('Authorization') ?? '';
    // Mọi việc đọc / thêm / sửa theo quyền người gọi đều đi qua phiên của họ (RLS)
    const caller = createClient(url, env('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY'), {
      global: { headers: { Authorization: authHeader } }, auth: { persistSession: false },
    });
    const { data: userData, error: userErr } = await caller.auth.getUser(authHeader.replace(/^Bearer\s+/i, ''));
    if (userErr || !userData.user) return json(401, { error: 'Chưa đăng nhập' });
    // Chỉ dùng để ghi trạng thái, tiền do máy chủ báo về
    const admin = createClient(url, env('SUPABASE_SERVICE_ROLE_KEY', 'SUPABASE_SECRET_KEY'), { auth: { persistSession: false } });

    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    const save = async (id: string, patch: Record<string, unknown>) => {
      const { error } = await admin.from('drawing_jobs').update(patch).eq('id', id).in('status', ['queued', 'running']);
      if (error) throw new Error(error.message);
    };
    /** Việc người gọi được SỬA (của mình, hoặc toàn quyền): RLS update trả dòng thì mới đúng */
    const mine = async (): Promise<JobRow> => {
      const { data, error } = await caller.from('drawing_jobs').update({ updated_at: new Date().toISOString() }).eq('id', String(body.job_id ?? '')).is('deleted_at', null).select(COLS);
      if (error || !data?.length) throw new Fail(403, 'Không tìm thấy việc này hoặc không có quyền sửa');
      return data[0] as JobRow;
    };

    switch (body.action) {
      case 'create': {
        const { data: ok } = await caller.rpc('has_permission', { module: 'drawings', level: 'add' });
        if (!ok) throw new Fail(403, 'Tài khoản này chưa có quyền gửi bản vẽ');
        const step = String(body.step ?? '');
        const feature = String(body.feature ?? '');
        if (!stepAllowed(feature, step)) throw new Fail(400, 'Chức năng này chưa làm');
        const options = jobOptions(step, (body.options ?? {}) as Record<string, unknown>);
        if (options.gemini) {
          // Cộng tiền cả công ty bằng quyền máy chủ (người chỉ xem vài công trình vẫn tính đủ), đọc theo trang 1.000 dòng
          const { data: company } = await caller.rpc('current_company_id');
          const rows: { feature: string; gemini_usd: number }[] = [];
          for (let from = 0; ; from += 1000) {
            const { data, error } = await admin.from('drawing_jobs').select('feature, gemini_usd').eq('company_id', company).gt('gemini_usd', 0).order('id').range(from, from + 999);
            if (error) throw new Error(error.message);
            rows.push(...(data ?? []));
            if ((data ?? []).length < 1000) break;
          }
          const { count, error: cErr } = await admin.from('drawing_jobs').select('id', { count: 'exact', head: true })
            .eq('company_id', company).in('status', ['queued', 'running']).is('deleted_at', null).eq('options->>gemini', 'true');
          if (cErr) throw new Error(cErr.message);
          if ((count ?? 0) >= MAX_AI_RUNNING) throw new Fail(429, `Đang có ${count} việc dùng AI chưa xong. Chờ xong bớt rồi gửi tiếp.`);
          const sum = (f?: string) => rows.filter((r) => !f || r.feature === f).reduce((s, r) => s + Math.round(Number(r.gemini_usd) * 1e6), 0) / 1e6;
          if (feature === '05') options.gemini = sum() < CAP_USD && sum('05') < WATER_CAP_USD;
          else if (sum() >= CAP_USD) throw new Fail(400, `Đã dùng hết trần ${CAP_USD} USD tiền Gemini của bộ bản vẽ`);
        }
        const files = (body.files ?? {}) as Record<string, string>;
        const sizes = (body.sizes ?? {}) as Record<string, number>;
        const s = await server<{ id: string; gui: Record<string, string> }>('POST', '/viec-moi', { loai: step, files, tuy_chon: options });
        if (!s) throw new Fail(502, 'Máy chủ bản vẽ đang chạy bản cũ, chưa có chức năng này');
        const { data, error } = await caller.from('drawing_jobs').insert({
          feature, step, title: String(body.title ?? '').trim().slice(0, 200), project_id: body.project_id || null, options,
          input_files: Object.entries(files).map(([role, name]) => ({ name: String(name), size: Number(sizes[role]) || 0, path: role })),
        }).select('id').single();
        const failed = error ?? (await admin.from('drawing_jobs').update({ external_id: s.id, progress: 'Đang tải file lên' }).eq('id', data.id)).error;
        if (failed) {
          // Không lưu được dòng thì hủy luôn việc bên Google, đừng để việc không ai quản
          await server('POST', jobPath(s.id, '/huy')).catch(() => undefined);
          if (data) await admin.from('drawing_jobs').update({ status: 'failed', error: 'Chưa lưu được mã việc, gửi lại' }).eq('id', data.id);
          throw new Fail(403, 'Không lưu được việc: ' + failed.message);
        }
        return json(200, { job_id: data.id, upload: s.gui });
      }
      case 'start': {
        const row = await mine();
        if (row.status !== 'queued') throw new Fail(409, 'Việc này đã chạy hoặc đã xong');
        try {
          if (!(await server('POST', jobPath(row.external_id, '/chay')))) throw new Fail(404, 'Máy chủ không còn giữ việc này');
        } catch (e) {
          await save(row.id, { status: 'failed', error: e instanceof Error ? e.message : String(e), progress: null, finished_at: new Date().toISOString() });
          throw e;
        }
        await save(row.id, { progress: 'Chờ tới lượt' });
        return json(200, { ok: true });
      }
      case 'cancel': {
        const row = await mine();
        await server('POST', jobPath(row.external_id, '/huy')); // 409 = đang làm rồi → báo lỗi, không đổi dòng
        await save(row.id, { status: 'canceled', progress: null, finished_at: new Date().toISOString() });
        return json(200, { ok: true });
      }
      case 'sync': {
        const { data, error } = await caller.from('drawing_jobs').select(COLS).in('status', ['queued', 'running']).not('external_id', 'is', null).is('deleted_at', null).order('created_at').limit(20);
        if (error) throw new Error(error.message);
        const rows = (data ?? []) as JobRow[];
        // Một việc hỏng không làm mất lượt cập nhật của các việc khác
        const done = await Promise.allSettled(rows.map(async (row) => {
          const patch = patchFromServer(row, await server<ServerJob>('GET', jobPath(row.external_id)), new Date());
          if (patch) await save(row.id, patch);
        }));
        const bad = done.filter((d): d is PromiseRejectedResult => d.status === 'rejected');
        if (bad.length) console.error('sync lỗi', bad.length, bad[0]!.reason);
        if (rows.length && bad.length === rows.length) throw bad[0]!.reason;
        return json(200, { active: rows.length });
      }
      case 'links': {
        const { data, error } = await caller.from('drawing_jobs').select('external_id').eq('id', String(body.job_id ?? '')).eq('status', 'done').is('deleted_at', null).maybeSingle();
        if (error || !data) throw new Fail(404, 'Không tìm thấy kết quả');
        const links = await server<Record<string, string>>('POST', jobPath(data.external_id, '/lien-ket'));
        if (!links) throw new Fail(404, 'File đã bị xóa khỏi kho');
        return json(200, { links });
      }
      default:
        return json(400, { error: 'Không rõ yêu cầu' });
    }
  } catch (e) {
    if (e instanceof Fail) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});
