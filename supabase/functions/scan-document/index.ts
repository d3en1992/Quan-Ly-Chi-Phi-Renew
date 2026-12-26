// Edge Function scan-document — Trợ lý AI (nút AI; trước là Chụp đa năng GĐ9, KẾ HOẠCH mục 4D, 4G).
// Nhận ảnh (đã thu nhỏ ≤ 1600px) / PDF / ghi âm (WAV) / chữ (Excel đã đổi ra chữ) + ghi chú + loại, gửi Gemini (mẫu JSON trong câu lệnh),
// kèm danh mục công trình / loại chi phí / NCC / thầu phụ / khách hàng để AI khớp tên. Trả kết quả + ô AI không chắc.
// Loại: invoice (hóa đơn / sổ cộng tiền), advance (tiền ứng thầu phụ), receipt (thu tiền khách), contract (hợp đồng / dự toán),
// subcontract (hợp đồng giao khoán thầu phụ), id_card (CCCD / danh thiếp → Danh Bạ), shop (bảng hiệu → Danh Bạ › Cửa hàng);
// save_info = nút "Lưu thông tin" (AI chọn id_card hoặc shop).
//
// Key Gemini: Supabase secret GEMINI_API_KEY (hóa đơn, gói miễn phí) và GEMINI_API_KEY_PAID (CCCD, gói trả tiền — Google không
// dùng dữ liệu). Không có key → chế độ GIẢ LẬP: trả fixtures/*.json (để làm và test giao diện). Key không bao giờ tới trình duyệt.
// Ảnh KHÔNG được lưu ở đây (CCCD đọc xong là bỏ; ảnh hóa đơn do app tự tải lên Storage lúc bấm Lưu).
//
// Gọi: supabase.functions.invoke('scan-document', { body: { files: [{ mime_type, data }], text?, note, kind, fixture? } })
//      (cách cũ { image_base64, mime_type } vẫn nhận)
import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  applyProjectGuess, buildPrompt, foldVi, normalizeScan, pickFixture, promptKinds, SCAN_FIXTURES, scanExtras, supplierRecentProjects, workerRecentProjects,
  type ExpenseHistoryRow, type KindPermissions, type ScanContext, type ScanKind, type ScanRequestKind, type ScanResponse, type TimesheetHistoryRow,
} from '../_shared/scan.ts';
import fxInvoiceNew from './fixtures/hoa-don-ncc-moi.json' with { type: 'json' };
import fxInvoiceBlur from './fixtures/hoa-don-chu-mo.json' with { type: 'json' };
import fxIdCard from './fixtures/cccd.json' with { type: 'json' };
import fxContract from './fixtures/hop-dong.json' with { type: 'json' };
import fxAdvance from './fixtures/tien-ung.json' with { type: 'json' };
import fxReceipt from './fixtures/thu-tien.json' with { type: 'json' };
import fxSubcontract from './fixtures/hd-thau-phu.json' with { type: 'json' };
import fxTimesheet from './fixtures/cham-cong.json' with { type: 'json' };
import fxShop from './fixtures/cua-hang.json' with { type: 'json' };

const FIXTURES: Record<string, unknown> = {
  'hoa-don-ncc-moi': fxInvoiceNew, 'hoa-don-chu-mo': fxInvoiceBlur, cccd: fxIdCard, 'hop-dong': fxContract,
  'tien-ung': fxAdvance, 'thu-tien': fxReceipt, 'hd-thau-phu': fxSubcontract, 'cham-cong': fxTimesheet, 'cua-hang': fxShop,
};

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, data: unknown) =>
  new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const env = (...names: string[]) => {
  for (const n of names) {
    const v = Deno.env.get(n);
    if (v) return v;
  }
  return '';
};

/** Chỉ kho trên máy mới được dùng dữ liệu mẫu; bản online thiếu key thì báo lỗi, không trả hóa đơn giả */
const isLocal = () => !/\.supabase\.(co|in)\b/.test(env('SUPABASE_URL')) || env('ALLOW_MOCK_SCAN') === 'true';

type InFile = { mime_type?: string; data?: string };
/** engine: 'groq' = bỏ qua Gemini, gọi thẳng Groq (để kiểm tra Groq; app bình thường không gửi) */
type Body = { image_base64?: string; mime_type?: string; files?: InFile[]; text?: string; note?: string; kind?: ScanRequestKind; fixture?: string; engine?: string };
const KINDS: ScanRequestKind[] = ['auto', 'save_info', 'invoice', 'advance', 'receipt', 'contract', 'subcontract', 'timesheet', 'id_card', 'shop'];
/** Loại tệp Gemini đọc được: ảnh, PDF, âm thanh (app đổi ghi âm sang WAV) */
const MIME_OK = /^(image\/(jpeg|png|webp)|application\/pdf|audio\/(wav|x-wav|webm|ogg|mp4|mpeg|aac|flac))$/;
const KIND_LABEL: Record<ScanKind, string> = {
  invoice: 'hóa đơn', advance: 'tiền ứng thầu phụ / trả nhà cung cấp', receipt: 'thu tiền khách', contract: 'hợp đồng', subcontract: 'hợp đồng thầu phụ', timesheet: 'phiếu chấm công', id_card: 'CCCD / thông tin người', shop: 'bảng hiệu cửa hàng',
};
/** Thứ tự xoay tua mặc định — model đầu đọc tốt nhất; mỗi model gói miễn phí có lượt riêng (≈ 5 lần/phút, 20 lần/ngày) */
// Model lite lên đầu (anh Tình chốt 13/11/2026: nhanh, đọc đủ chính xác, nhiều lượt/phút); bản 2.5 đã ngừng cho key mới
const DEFAULT_MODELS = 'gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-3.8-flash,gemini-3.7-flash';
/** Mức "suy nghĩ" của Gemini 3: minimal = nhanh nhất (giống bot n8n). Đổi bằng secret GEMINI_THINKING (minimal/low/medium/high) */
const DEFAULT_THINKING = 'minimal';
const PER_MODEL_TIMEOUT_MS = 30_000;
const TOTAL_BUDGET_MS = 110_000;
/** Số vòng xoay qua danh sách model khi Google bận, nghỉ giữa 2 vòng */
const MAX_ROUNDS = 3;
const RETRY_PAUSE_MS = 1_500;
/** Groq (dự phòng khi Gemini bận, chỉ chữ / ghi âm): secret GROQ_API_KEY; đổi model bằng GROQ_MODELS, GROQ_WHISPER_MODEL */
const GROQ_URL = 'https://api.groq.com/openai/v1';
const DEFAULT_GROQ_MODELS = 'openai/gpt-oss-120b,openai/gpt-oss-20b,qwen/qwen3.8-27b';
/** Model Groq xem được ảnh (đổi bằng secret GROQ_VISION_MODELS) */
const DEFAULT_GROQ_VISION = 'qwen/qwen3.8-27b';
const DEFAULT_GROQ_WHISPER = 'whisper-large-v3-turbo';
const GROQ_RESERVE_MS = 30_000;
/** Model nhỏ để đoán loại (lượt token / phút tính riêng từng model) */
const GROQ_CLASSIFY_MODEL = 'openai/gpt-oss-20b';
/** Độ dài tối đa câu lệnh + lời nhắn gửi Groq (gói miễn phí ~8.000 token / phút; ảnh tự tốn thêm token) */
const GROQ_MAX_CHARS_TEXT = 12_000;
const GROQ_MAX_CHARS_IMAGE = 8_000;
const MAX_BASE64 = 21_500_000; // tổng các tệp ~16 MB: PDF nhận tới 15 MB (app gửi bản đã nén nếu nén được), ảnh ~300 KB, ghi âm ~4 MB

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json(405, { error: 'Chỉ nhận POST' });

  try {
    const url = env('SUPABASE_URL');
    const anonKey = env('SUPABASE_ANON_KEY', 'SUPABASE_PUBLISHABLE_KEY');
    const authHeader = req.headers.get('Authorization') ?? '';
    const caller = createClient(url, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
    const { data: userData, error: userErr } = await caller.auth.getUser(authHeader.replace(/^Bearer\s+/i, ''));
    if (userErr || !userData.user) return json(401, { error: 'Chưa đăng nhập' });

    if (Number(req.headers.get('content-length') ?? 0) > MAX_BASE64 + 1_000_000) return json(413, { error: 'Tệp quá lớn — gửi ảnh / PDF nhỏ hơn, hoặc ghi âm ngắn hơn.' });
    const body = (await req.json().catch(() => ({}))) as Body;
    const kind: ScanRequestKind = KINDS.includes(body.kind as ScanRequestKind) ? (body.kind as ScanRequestKind) : 'auto';
    const note = String(body.note ?? '').slice(0, 500);

    // Quyền theo loại: hóa đơn = Nhập ở Chi phí; tiền ứng = Nhập ở Phiếu chi; thu tiền = Nhập ở Thu tiền; hợp đồng = Nhập ở Hợp đồng chính;
    // hợp đồng thầu phụ = Nhập ở Công nợ phải trả; phiếu chấm công = Nhập ở Chấm Công; CCCD = Nhập ở Danh Bạ + "Xem SĐT, số CCCD"
    const can = async (fn: 'has_permission' | 'has_special', args: Record<string, string>) => {
      const { data } = await caller.rpc(fn, args);
      return data === true;
    };
    const [canInvoice, canPayments, canRevenue, canContacts, canSeeIds, canTimesheets, canPayables, canReceipts] = await Promise.all([
      can('has_permission', { module: 'expenses', level: 'add' }), can('has_permission', { module: 'payments', level: 'add' }),
      can('has_permission', { module: 'revenue', level: 'add' }), can('has_permission', { module: 'contacts', level: 'add' }),
      can('has_special', { flag: 'see_contact_ids' }), can('has_permission', { module: 'timesheets', level: 'add' }),
      can('has_permission', { module: 'payables', level: 'add' }), can('has_permission', { module: 'receipts', level: 'add' }),
    ]);
    const perms: KindPermissions = {
      invoice: canInvoice, advance: canPayments, receipt: canReceipts, contract: canRevenue,
      subcontract: canPayables, timesheet: canTimesheets, id_card: canContacts && canSeeIds, shop: canContacts,
    };
    const allowed = kind === 'auto' || kind === 'save_info' ? promptKinds(kind, perms).some((k) => perms[k]) : !!perms[kind];
    if (!allowed) return json(403, { error: 'Tài khoản không có quyền dùng chức năng này.' });

    const ctx = await loadContext(caller);
    const freeKey = env('GEMINI_API_KEY');
    const paidKey = env('GEMINI_API_KEY_PAID');

    // ---------- Giả lập ----------
    if (!freeKey && !paidKey) {
      if (!isLocal()) return json(503, { error: 'Máy chủ chưa có key AI (GEMINI_API_KEY). Nhập tay, hoặc báo Admin.' });
      const name = body.fixture && (SCAN_FIXTURES as readonly string[]).includes(body.fixture) ? body.fixture : pickFixture(kind, `${note} ${body.text ?? ''}`);
      const raw = FIXTURES[name];
      const result = applyProjectGuess(normalizeScan(raw, ctx, kind), note, ctx);
      const resp: ScanResponse = { ...result, ...scanExtras(raw), mode: 'mock', warning: 'Chưa có key Gemini — đang dùng dữ liệu mẫu (giả lập).' };
      return checkKindAllowed(resp, perms) ?? json(200, resp);
    }

    // ---------- Gemini thật ----------
    const files: InFile[] = [...(body.files ?? []), ...(body.image_base64 ? [{ mime_type: body.mime_type, data: body.image_base64 }] : [])]
      .filter((f) => f && typeof f.data === 'string' && f.data.length > 0).slice(0, 4);
    const text = String(body.text ?? '').slice(0, 60_000);
    if (!files.length && !text.trim() && !note.trim()) return json(400, { error: 'Chưa có ảnh, tệp, ghi âm hay lời nhắn nào.' });
    if (files.reduce((n, f) => n + f.data!.length, 0) > MAX_BASE64) return json(413, { error: 'Tệp quá lớn — gửi ảnh / PDF nhỏ hơn, hoặc ghi âm ngắn hơn.' });
    const bad = files.find((f) => !MIME_OK.test(String(f.mime_type)));
    if (bad) return json(415, { error: `Chưa đọc được loại tệp ${bad.mime_type || '(không rõ)'} — gửi ảnh, PDF hoặc Excel .xlsx.` });
    const hasAudio = files.some((f) => String(f.mime_type).startsWith('audio/'));
    const hasDoc = files.some((f) => !String(f.mime_type).startsWith('audio/'));

    // CCCD → ưu tiên key trả tiền để Google không dùng ảnh giấy tờ cá nhân; các loại khác dùng key miễn phí
    // Nút "Lưu thông tin" có thể là ảnh CCCD → cũng dùng key trả tiền
    const privacy = kind === 'id_card' || kind === 'save_info';
    const key = privacy ? paidKey || freeKey : freeKey || paidKey;
    const warning = privacy && !paidKey ? 'Chưa có GEMINI_API_KEY_PAID — ảnh này được đọc bằng key miễn phí.' : undefined;
    // Xoay tua model (giống bot n8n): model nào hết lượt (429) / quá tải (503) / không dùng được (404…) / treo → chuyển model sau.
    // Đổi danh sách bằng secret GEMINI_MODELS="model-a,model-b,…" (không cần sửa code).
    const models = (env('GEMINI_MODELS', 'GEMINI_MODEL') || DEFAULT_MODELS).split(',').map((m) => m.trim()).filter(Boolean);

    const payload = JSON.stringify({
      systemInstruction: { parts: [{ text: buildPrompt(kind, note, ctx, perms) }] },
      contents: [{ role: 'user', parts: [
        { text: [
          hasDoc ? 'Người dùng gửi ảnh / tệp chứng từ.' : '',
          hasAudio ? 'Người dùng gửi GHI ÂM giọng nói (tiếng Việt) — nghe kỹ, chép lời vào transcript.' : '',
          note.trim() ? `Ghi chú / lời nhắn: ${note.trim()}` : '',
          text.trim() ? `Nội dung chữ (dán / từ tệp Excel):\n${text}` : '',
        ].filter(Boolean).join('\n') || 'Không có lời nhắn.' },
        ...files.map((f) => ({ inline_data: { mime_type: f.mime_type === 'audio/x-wav' ? 'audio/wav' : f.mime_type, data: f.data } })),
      ] }],
      generationConfig: {
        responseMimeType: 'application/json', temperature: 0.1, // không gửi responseSchema — mẫu JSON nằm trong câu lệnh
        thinkingConfig: { thinkingLevel: env('GEMINI_THINKING') || DEFAULT_THINKING },
      },
    });
    const started = Date.now();
    const groqKey = env('GROQ_API_KEY');
    // Groq thay được khi không có PDF: chữ / ghi âm → gpt-oss, ảnh → Qwen (xem được ảnh) — lúc đó chừa thời gian cho Groq
    const hasPdf = files.some((f) => f.mime_type === 'application/pdf');
    // Ảnh giấy tờ cá nhân (nút "Lưu thông tin" / CCCD) KHÔNG BAO GIỜ sang Groq gói miễn phí
    const groqUsable = !!groqKey && !hasPdf && !privacy;
    const testGroq = groqUsable && body.engine === 'groq' && (await caller.rpc('is_admin')).data === true;
    const geminiBudget = groqUsable ? TOTAL_BUDGET_MS - GROQ_RESERVE_MS : TOTAL_BUDGET_MS;
    const fails: { model: string; status: number }[] = [];
    /** Kết quả AI (JSON) → câu trả lời cho app */
    const finish = (raw: unknown, mode: 'gemini' | 'groq', model: string, transcript?: string) => {
      if (fails.length) console.log('Đổi model', fails.map((f) => `${f.model}:${f.status}`).join(' → '), '→', model);
      // Công trình: ghi chú > hóa đơn đã lưu gần đây (NCC hay giao cho đâu + địa chỉ trên phiếu) > AI tự đoán; không theo ghi chú → tô vàng
      const extras = scanExtras(raw);
      if (transcript && !extras.transcript) extras.transcript = transcript.slice(0, 2000);
      const result = applyProjectGuess(normalizeScan(raw, ctx, kind), `${note} ${text.slice(0, 500)}`, ctx, extras.transcript);
      const resp: ScanResponse = { ...result, ...extras, mode, model, warning };
      return checkKindAllowed(resp, perms) ?? json(200, resp);
    };
    // Tự thử lại (anh Tình 29/11/2026): Google hay báo bận (503) — không bắt người dùng bấm lại. Mỗi vòng xoay qua các model,
    // hết vòng nghỉ 1,5 giây rồi thử tiếp, tối đa MAX_ROUNDS vòng. Model hết lượt (429) / không dùng được (400/403/404) thì bỏ hẳn.
    const dead = new Set<string>();
    const rounds = testGroq ? 0 : MAX_ROUNDS;
    for (let round = 0; round < rounds; round++) {
      const live = models.filter((m) => !dead.has(m));
      if (!live.length || Date.now() - started > geminiBudget) break;
      if (round > 0) await new Promise((r) => setTimeout(r, RETRY_PAUSE_MS));
      for (const model of live) {
        const left = geminiBudget - (Date.now() - started);
        if (left < 3_000) break; // hàm máy chủ bị cắt ở ~150 giây
        let res: Response;
        try {
          res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: payload,
            signal: AbortSignal.timeout(Math.min(PER_MODEL_TIMEOUT_MS, left)),
          });
        } catch {
          fails.push({ model, status: 504 }); // treo quá lâu / mất mạng
          continue;
        }
        if (!res.ok) {
          console.error('Gemini lỗi', model, res.status, (await res.text()).slice(0, 300));
          fails.push({ model, status: res.status });
          if (![500, 502, 503, 504].includes(res.status)) dead.add(model);
          continue;
        }
        const out = await res.json().catch(() => null); // trả lời hỏng → thử model khác, đừng dừng cả lượt
        // Tên riêng (không trùng `text` = chữ người dùng dán): trước đây trùng tên nên JSON của AI bị coi là "ghi chú" → AI đoán công trình nào cũng thành "theo ghi chú"
        const answer: string = (out?.candidates?.[0]?.content?.parts ?? [])
          .filter((p: { thought?: boolean }) => !p.thought).map((p: { text?: string }) => p.text ?? '').join('')
          .replace(/^\s*```(json)?/i, '').replace(/```\s*$/, '');
        let raw: unknown;
        try { raw = JSON.parse(answer); } catch {
          fails.push({ model, status: 422 }); // trả về không phải JSON → thử model khác
          continue;
        }
        return finish(raw, 'gemini', model);
      }
    }
    // Gemini không được → Groq: ghi âm chép lời bằng Whisper, rồi model Groq điền mẫu JSON (có ảnh thì dùng model xem ảnh)
    const groqErrors: string[] = [];
    if (groqUsable) {
      try {
        const g = await askGroq(groqKey, promptKinds(kind, perms), (k, n) => buildPrompt(k, note, slimContext(ctx, n), perms), {
          note, text,
          audio: files.filter((f) => String(f.mime_type).startsWith('audio/')),
          images: files.filter((f) => String(f.mime_type).startsWith('image/')),
        }, groqErrors);
        if (g) return finish(g.raw, 'groq', g.model, g.transcript);
      } catch (e) {
        groqErrors.push(e instanceof Error ? e.message : String(e));
      }
      console.error('Groq lỗi', groqErrors.join(' | '));
      fails.push({ model: 'groq', status: 503 });
      // Chế độ kiểm tra Groq: trả lý do lỗi (không có key trong đó) để biết sửa gì
      if (testGroq) return json(503, { error: 'Groq lỗi', groq_errors: groqErrors });
    }
    // Mọi model đều lỗi
    const codes = fails.map((f) => f.status);
    if (codes.length && codes.every((c) => c === 429 || c === 404 || c === 403)) {
      return json(429, { error: 'Hết lượt AI miễn phí của tất cả mô hình. Đợi 1 phút (hoặc đến mai) rồi thử lại, hoặc nhập tay.' });
    }
    if (codes.some((c) => c === 503 || c === 500 || c === 502 || c === 504)) {
      return json(503, { error: `Máy chủ AI của Google đang bận (đã tự thử ${fails.length} lần với các mô hình khác nhau). Đợi 1–2 phút rồi bấm gửi lại, hoặc nhập tay.` });
    }
    return json(502, { error: `AI đọc ảnh lỗi (${codes.join(', ') || 'không có mô hình'}). Thử lại hoặc nhập tay.` });
  } catch (e) {
    console.error(e);
    return json(500, { error: e instanceof Error ? e.message : String(e) });
  }
});

/**
 * Dự phòng Groq khi Gemini bận: ghi âm → Whisper chép lời tiếng Việt; rồi model chữ (gpt-oss) điền đúng mẫu JSON của câu lệnh.
 * Có ảnh → model xem được ảnh (Qwen). Trả null nếu mọi model Groq đều lỗi. PDF không gửi (Groq không đọc PDF).
 * Gói miễn phí Groq chỉ nhận ~7–8 nghìn token / phút / model → câu lệnh phải gọn: "AI tự nhận" thì đoán loại trước
 * (1 lần gọi ngắn), rồi chỉ gửi mẫu của loại đó + danh mục rút gọn (promptFor(loại, số dòng mỗi danh mục)).
 */
async function askGroq(
  key: string,
  kinds: ScanKind[],
  promptFor: (kind: ScanKind, maxItems: number) => string,
  input: { note: string; text: string; audio: InFile[]; images: InFile[] },
  errs: string[] = [],
): Promise<{ raw: unknown; model: string; transcript: string } | null> {
  const auth = { Authorization: `Bearer ${key}` };
  const chat = async (model: string, system: string, user: unknown, maxTokens: number, timeoutMs: number) => {
    const res = await fetch(`${GROQ_URL}/chat/completions`, {
      method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        model, temperature: 0.1, max_completion_tokens: maxTokens, response_format: { type: 'json_object' },
        // gpt-oss: suy nghĩ ít cho nhanh; Qwen: giấu phần suy nghĩ để chỉ còn JSON
        ...(model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : { reasoning_format: 'hidden' }),
        messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
      }),
    });
    if (!res.ok) throw new Error(`${res.status} ${(await res.text()).slice(0, 300)}`);
    const out = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const answer = String(out.choices?.[0]?.message?.content ?? '').replace(/<think>[\s\S]*?<\/think>/g, '')
      .replace(/^\s*```(json)?/i, '').replace(/```\s*$/, '');
    return JSON.parse(answer) as Record<string, unknown>;
  };

  let transcript = '';
  for (const a of input.audio) {
    const bin = Uint8Array.from(atob(a.data!), (c) => c.charCodeAt(0));
    const form = new FormData();
    const mime = String(a.mime_type || 'audio/wav').replace('x-wav', 'wav');
    form.append('file', new Blob([bin], { type: mime }), `ghi-am.${mime.split('/')[1]}`);
    form.append('model', env('GROQ_WHISPER_MODEL') || DEFAULT_GROQ_WHISPER);
    form.append('language', 'vi');
    form.append('response_format', 'json');
    const res = await fetch(`${GROQ_URL}/audio/transcriptions`, { method: 'POST', headers: auth, body: form, signal: AbortSignal.timeout(12_000) });
    if (!res.ok) throw new Error(`Whisper ${res.status} ${(await res.text()).slice(0, 200)}`);
    transcript = [transcript, String(((await res.json()) as { text?: string }).text ?? '').trim()].filter(Boolean).join(' ');
  }
  const userText = [
    input.images.length ? 'Người dùng gửi ảnh chứng từ (kèm dưới đây).' : '',
    transcript ? `Người dùng nói (ghi âm đã chép lời — đưa nguyên văn vào transcript): ${transcript}` : '',
    input.note.trim() ? `Ghi chú / lời nhắn: ${input.note.trim()}` : '',
    input.text.trim() ? `Nội dung chữ (dán / từ tệp Excel):\n${input.text.slice(0, 6_000)}` : '',
  ].filter(Boolean).join('\n') || 'Không có lời nhắn.';

  // ---- Đoán loại khi có nhiều loại (AI tự nhận / Lưu thông tin) ----
  let kind: ScanKind = kinds[0]!;
  if (kinds.length > 1) {
    const said = `${input.note} ${transcript} ${input.text.slice(0, 300)}`;
    const byWord = FIXTURE_KIND[pickFixture('auto', said)] ?? 'invoice';
    const hasHint = byWord !== 'invoice' || /hoa don|phieu giao|bien nhan|mua /.test(foldVi(said));
    if (input.images.length || hasHint || !said.trim()) {
      kind = kinds.includes(byWord) ? byWord : kinds[0]!; // ảnh: không có từ khóa thì coi là hóa đơn
    } else {
      try {
        const sys = `Phân loại yêu cầu của người dùng app quản lý chi phí công trình xây dựng thành ĐÚNG MỘT loại:\n${kinds.map((k) => `- ${k}: ${KIND_HINT[k]}`).join('\n')}\nTrả về JSON {"kind": "<loại>"}.`;
        const r = await chat(GROQ_CLASSIFY_MODEL, sys, userText, 300, 8_000);
        if (kinds.includes(r.kind as ScanKind)) kind = r.kind as ScanKind;
      } catch (e) {
        errs.push(`phân loại: ${e instanceof Error ? e.message : String(e)}`);
        kind = kinds.includes(byWord) ? byWord : kinds[0]!;
      }
    }
  }

  // ---- Câu lệnh gọn vừa giới hạn token (tiếng Việt ~2,3 ký tự / token) ----
  const limit = input.images.length ? GROQ_MAX_CHARS_IMAGE : GROQ_MAX_CHARS_TEXT;
  let system = '';
  for (const n of [60, 40, 25, 15, 8, 0]) {
    system = `${promptFor(kind, n)}\n\nChỉ trả về đúng 1 đối tượng JSON theo mẫu trên.`;
    if (system.length + userText.length <= limit) break;
  }
  const user = input.images.length
    ? [{ type: 'text', text: userText }, ...input.images.map((f) => ({ type: 'image_url', image_url: { url: `data:${f.mime_type};base64,${f.data}` } }))]
    : userText;
  const list = input.images.length ? env('GROQ_VISION_MODELS') || DEFAULT_GROQ_VISION : env('GROQ_MODELS') || DEFAULT_GROQ_MODELS;
  for (const model of list.split(',').map((m) => m.trim()).filter(Boolean)) {
    try {
      // Qwen gói miễn phí chỉ cho 1.000 token trả lời / phút
      const raw = await chat(model, system, user, model.startsWith('qwen/') ? 900 : 2_000, input.images.length ? 25_000 : 15_000);
      return { raw, model: `groq:${model}`, transcript };
    } catch (e) {
      errs.push(`${model} (${system.length + userText.length} ký tự): ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  return null;
}

/** Tên mẫu giả lập (đoán theo từ khóa) → loại */
const FIXTURE_KIND: Record<string, ScanKind> = {
  'hoa-don-ncc-moi': 'invoice', 'hoa-don-chu-mo': 'invoice', cccd: 'id_card', 'hop-dong': 'contract',
  'tien-ung': 'advance', 'thu-tien': 'receipt', 'hd-thau-phu': 'subcontract', 'cham-cong': 'timesheet', 'cua-hang': 'shop',
};
/** Mô tả ngắn từng loại cho lần gọi phân loại */
const KIND_HINT: Record<ScanKind, string> = {
  invoice: 'hóa đơn / mua vật tư, vật liệu (xi măng, sắt, cát, copha…) cho công trình',
  advance: 'chi tiền: ứng tiền cho thầu phụ / tổ thợ, hoặc trả nợ nhà cung cấp',
  receipt: 'thu tiền: khách hàng / chủ nhà chuyển hoặc đưa tiền',
  contract: 'hợp đồng / dự toán với khách hàng (chủ nhà)',
  subcontract: 'hợp đồng giao khoán cho thầu phụ',
  timesheet: 'chấm công thợ theo tuần',
  id_card: 'lưu thông tin một người (CCCD, khách hàng, công nhân, thầu phụ, số điện thoại)',
  shop: 'lưu thông tin cửa hàng / nhà cung cấp (bán gì, giá, địa chỉ)',
};

/** Danh mục rút gọn cho Groq: CT đang thi công trước, NCC / thợ dùng gần đây trước; bỏ lịch sử dài. 0 = không gửi danh mục */
function slimContext(ctx: ScanContext, n: number): ScanContext {
  const firstBy = (order: string[], all: string[]) => [...new Set([...order.filter((x) => all.includes(x)), ...all])].slice(0, n);
  const active = ctx.project_meta.filter((p) => p.status === 'active').map((p) => p.name);
  const projects = firstBy(active, ctx.projects);
  const keep = (h: Record<string, string>, keys: string[]) => Object.fromEntries(keys.filter((k) => h[k]).map((k) => [k, h[k]!.slice(0, 70)]));
  return {
    ...ctx,
    projects, project_hints: keep(ctx.project_hints, projects), project_meta: ctx.project_meta.filter((p) => projects.includes(p.name)),
    suppliers: firstBy(ctx.recent_expenses.map((r) => r.supplier), ctx.suppliers), supplier_hints: {},
    workers: firstBy(ctx.recent_timesheets.map((r) => r.worker), ctx.workers), worker_hints: {}, worker_aliases: {},
    customers: ctx.customers.slice(0, n), employees: ctx.employees.slice(0, n), buyers: ctx.buyers.slice(0, n),
    subcontractors: ctx.subcontractors.slice(0, n), subcontractor_hints: {},
    expense_types: ctx.expense_types.slice(0, Math.max(n, 30)),
    recent_expenses: [], recent_timesheets: [],
  };
}

/** AI tự nhận ra loại mà người này không có quyền → không trả dữ liệu */
function checkKindAllowed(r: ScanResponse, perms: KindPermissions): Response | null {
  if (perms[r.kind]) return null;
  return json(403, { error: `Đây là ${KIND_LABEL[r.kind]} — tài khoản không có quyền nhập loại này.` });
}

/** Danh sách tên cho AI khớp — đọc bằng chính phiên của người gọi (RLS lọc theo quyền) */
async function loadContext(sb: ReturnType<typeof createClient>): Promise<ScanContext> {
  const rows = async (table: string, cols: string, filter?: (q: any) => any) => {
    let q = sb.from(table).select(cols).is('deleted_at', null).limit(2000);
    if (filter) q = filter(q);
    const { data } = await q;
    return (data ?? []) as Record<string, unknown>[];
  };
  const names = async (table: string, col = 'name', filter?: (q: any) => any) =>
    (await rows(table, col, filter)).map((r) => String(r[col] ?? '')).filter(Boolean);
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10); // giờ Việt Nam
  const since = new Date(Date.parse(today) - 90 * 86_400_000).toISOString().slice(0, 10);
  const sinceCrew = new Date(Date.parse(today) - 120 * 86_400_000).toISOString().slice(0, 10);
  const [projectRows, expense_types, buyers, supplierRows, workers, customers, employees, expenseRows, subRows, weekRows, aliasRows] = await Promise.all([
    rows('projects', 'name, status, owner_name, address, aliases, note'), // gửi cả CT đã đóng (dữ liệu trạng thái hay chưa cập nhật) — AI ưu tiên CT đang thi công
    names('catalog_items', 'name', (q) => q.eq('kind', 'expense_type').eq('archived', false)),
    names('catalog_items', 'name', (q) => q.eq('kind', 'person').eq('archived', false)),
    rows('suppliers', 'name, phone, note', (q) => q.eq('archived', false)),
    names('workers', 'name', (q) => q.eq('archived', false)),
    names('customers'),
    names('employees', 'full_name', (q) => q.eq('archived', false)),
    // Hóa đơn chi phí 90 ngày gần nhất có NCC — đoán công trình theo "NCC này hay giao cho đâu" (RLS lọc theo phạm vi công trình)
    rows('expenses', 'date, description, project:projects(name), supplier:suppliers(name)',
      (q) => q.gte('date', since).not('supplier_id', 'is', null).order('date', { ascending: false })),
    rows('subcontractors', 'name, field, contact_person', (q) => q.eq('archived', false)),
    // Chấm công 120 ngày gần nhất — đoán công trình của phiếu theo tổ thợ (RLS: không có quyền Chấm Công thì trả rỗng)
    rows('timesheet_weeks', 'week_start, project:projects(name), lines:timesheet_lines(position, deleted_at, worker:workers(name))',
      (q) => q.gte('week_start', sinceCrew).order('week_start', { ascending: false })),
    rows('worker_aliases', 'alias, worker:workers(name)'),
  ]);
  const recent_timesheets: TimesheetHistoryRow[] = weekRows.flatMap((w) => {
    const project = String((w.project as { name?: string } | null)?.name ?? '');
    const lines = (Array.isArray(w.lines) ? w.lines : []) as { position?: number; deleted_at?: string | null; worker?: { name?: string } | null }[];
    const live = lines.filter((l) => !l.deleted_at && l.worker?.name);
    const top = Math.min(...live.map((l) => Number(l.position ?? 0)));
    return live.map((l) => ({ week_start: String(w.week_start ?? ''), project, worker: String(l.worker!.name), first: Number(l.position ?? 0) === top }));
  }).filter((r) => r.week_start && r.project);
  // Tên cai hay ghi trên phiếu → công nhân (bảng worker_aliases); kèm vào mô tả công nhân cho AI
  const worker_aliases: Record<string, string> = {};
  for (const a of aliasRows) {
    const w = String((a.worker as { name?: string } | null)?.name ?? '');
    if (a.alias && w) worker_aliases[String(a.alias)] = w;
  }
  const worker_hints = workerRecentProjects(recent_timesheets);
  for (const [alias, w] of Object.entries(worker_aliases)) worker_hints[w] = [worker_hints[w], `phiếu hay ghi: ${alias}`].filter(Boolean).join('; ');
  const recent_expenses: ExpenseHistoryRow[] = expenseRows.map((r) => ({
    date: String(r.date ?? ''),
    project: String((r.project as { name?: string } | null)?.name ?? ''),
    supplier: String((r.supplier as { name?: string } | null)?.name ?? ''),
    note: String(r.description ?? '').slice(0, 120),
  })).filter((r) => r.date && r.project && r.supplier);
  const recentBySupplier = supplierRecentProjects(recent_expenses);
  const short = (v: unknown, n = 80) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  const project_hints: Record<string, string> = {};
  const projects = projectRows.map((r) => {
    const name = String(r.name ?? '');
    const bits = [
      r.status === 'active' ? 'ĐANG THI CÔNG' : r.status === 'completed' ? 'đã xong' : r.status === 'closed' ? 'đã đóng' : '',
      short(r.owner_name) && `chủ đầu tư: ${short(r.owner_name)}`,
      short(r.address) && `địa chỉ: ${short(r.address)}`,
      Array.isArray(r.aliases) && r.aliases.length ? `tên gọi khác: ${r.aliases.slice(0, 5).join(', ')}` : '',
      short(r.note, 60),
    ].filter(Boolean);
    if (name && bits.length) project_hints[name] = bits.join('; ');
    return name;
  }).filter(Boolean);
  const supplier_hints: Record<string, string> = {};
  const suppliers = supplierRows.map((r) => {
    const name = String(r.name ?? '');
    const bits = [short(r.phone, 30) && `SĐT ${short(r.phone, 30)}`, short(r.note, 60), recentBySupplier[name] ?? ''].filter(Boolean);
    if (name && bits.length) supplier_hints[name] = bits.join('; ');
    return name;
  }).filter(Boolean);
  const project_meta = projectRows.map((r) => ({
    name: String(r.name ?? ''), status: String(r.status ?? ''), owner_name: short(r.owner_name),
    aliases: Array.isArray(r.aliases) ? r.aliases.map(String) : [], address: short(r.address, 120),
  })).filter((p) => p.name);
  const subcontractor_hints: Record<string, string> = {};
  const subcontractors = subRows.map((r) => {
    const name = String(r.name ?? '');
    const bits = [short(r.field, 40), short(r.contact_person, 40) && `liên hệ: ${short(r.contact_person, 40)}`].filter(Boolean);
    if (name && bits.length) subcontractor_hints[name] = bits.join('; ');
    return name;
  }).filter(Boolean);
  return {
    projects, expense_types, suppliers, buyers, workers, customers, employees, subcontractors, subcontractor_hints,
    project_hints, supplier_hints, project_meta, recent_expenses, today,
    worker_hints, worker_aliases, recent_timesheets,
  };
}
