// GĐ99 (25/12/2026): test vá quyền (migration …029) + hàm máy chủ admin-users. Gọi thẳng Supabase trong máy.
import { expect, test } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { COMPANY_ID, COMPANY_SLUG, localAdminClient, localSupabaseEnv, ROLE_IDS } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const env = localSupabaseEnv();
const admin = localAdminClient();
const anon = () => createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
const signIn = async (username: string): Promise<{ client: SupabaseClient; userId: string }> => {
  const client = anon();
  const { data, error } = await client.auth.signInWithPassword({ email: `${username}@${COMPANY_SLUG}.qlcp`, password: E2E_PASSWORD });
  expect(error, `đăng nhập ${username}`).toBeNull();
  return { client, userId: data.user!.id };
};
const tag = `E2E QUYỀN ${Date.now()}`;
const projects = async () => (await admin.from('projects').select('id').eq('is_company_overhead', false).is('deleted_at', null).order('id').limit(2)).data!.map((p) => p.id as string) as [string, string];
const typeId = async () => (await admin.from('catalog_items').select('id').eq('kind', 'expense_type').is('deleted_at', null).limit(1).single()).data!.id as string;

test('Dòng con: không dời được dòng của mình sang hóa đơn người khác; chủ tuần gỡ được thợ do người khác thêm', async () => {
  const kt = await signIn('e2e.kt'), gd = await signIn('e2e.gd');
  const [p] = await projects(), type = await typeId();
  const mk = async (c: SupabaseClient) => (await c.from('expenses').insert({ project_id: p, expense_type_id: type, date: '2026-12-25', amount: 1, description: tag }).select('id').single()).data!.id as string;
  const mine = await mk(kt.client), theirs = await mk(gd.client);
  const workers = (await admin.from('workers').select('id').is('deleted_at', null).limit(2)).data!.map((w) => w.id as string);
  const week = '2019-01-06';
  const line = (w: string) => ({ worker_id: w, day_units: [0, 1, 0, 0, 0, 0, 0], daily_wage: 100, allowance: 0, retail_purchase: 0 });
  let weekId = '';
  try {
    const l = (await kt.client.from('expense_lines').insert({ expense_id: mine, name: tag, amount: 1 }).select('id').single()).data!;
    const moved = await kt.client.from('expense_lines').update({ expense_id: theirs }).eq('id', l.id).select('id');
    expect(moved.error?.code).toBe('42501');

    const saved = await kt.client.rpc('save_timesheet_week', { p_project_id: p, p_week_start: week, p_lines: [line(workers[0]!)] });
    expect(saved.error).toBeNull();
    weekId = saved.data as string;
    expect((await gd.client.rpc('save_timesheet_week', { p_project_id: p, p_week_start: week, p_lines: [line(workers[0]!), line(workers[1]!)] })).error).toBeNull();
    expect((await kt.client.rpc('save_timesheet_week', { p_project_id: p, p_week_start: week, p_lines: [line(workers[0]!)] })).error).toBeNull();
    const live = (await admin.from('timesheet_lines').select('worker_id').eq('week_id', weekId).is('deleted_at', null)).data!;
    expect(live.map((x) => x.worker_id)).toEqual([workers[0]]); // trước khi vá: thợ thứ 2 vẫn còn, vẫn tính lương
  } finally {
    await admin.from('expenses').delete().in('id', [mine, theirs]);
    if (weekId) await admin.from('timesheet_weeks').delete().eq('id', weekId);
  }
});

test('Tài khoản chỉ được giao công trình A: không chuyển hóa đơn sang công trình B', async () => {
  const kt = await signIn('e2e.kt');
  const [a, b] = await projects();
  const id = (await kt.client.from('expenses').insert({ project_id: a, expense_type_id: await typeId(), date: '2026-12-25', amount: 1, description: tag }).select('id').single()).data!.id as string;
  try {
    await admin.from('profile_projects').insert({ profile_id: kt.userId, project_id: a, company_id: COMPANY_ID });
    await admin.from('profiles').update({ project_scope: 'assigned' }).eq('id', kt.userId);
    const r = await kt.client.from('expenses').update({ project_id: b }).eq('id', id);
    expect(r.error?.code, 'kho phải chặn').toBe('42501');
    expect((await admin.from('expenses').select('project_id').eq('id', id).single()).data!.project_id).toBe(a);
  } finally {
    await admin.from('profiles').update({ project_scope: 'all' }).eq('id', kt.userId);
    await admin.from('profile_projects').delete().eq('profile_id', kt.userId);
    await admin.from('expenses').delete().eq('id', id);
  }
});

test('Quyền Tài khoản = Toàn quyền nhưng không phải Admin: không tạo / đặt lại / khóa / nâng thành Admin, không tự nới quyền', async () => {
  const gd = await signIn('e2e.gd');
  const adminId = (await admin.from('profiles').select('id').eq('username', 'e2e.admin').single()).data!.id as string;
  const ktId = (await admin.from('profiles').select('id').eq('username', 'e2e.kt').single()).data!.id as string;
  const old = (await admin.from('role_permissions').select('level').eq('role_id', ROLE_IDS.director).eq('module', 'accounts').maybeSingle()).data;
  const setLevel = (level: string) => admin.from('role_permissions').upsert({ role_id: ROLE_IDS.director, module: 'accounts', level, company_id: COMPANY_ID }, { onConflict: 'role_id,module' });
  await setLevel('full');
  const call = async (body: Record<string, unknown>) => {
    const { data } = await gd.client.auth.getSession();
    const r = await fetch(`${env.url}/functions/v1/admin-users`, { method: 'POST', headers: { apikey: env.anonKey, Authorization: `Bearer ${data.session!.access_token}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return { status: r.status, body: (await r.json()) as { error?: string } };
  };
  try {
    expect((await gd.client.from('profiles').update({ role_id: ROLE_IDS.admin }).eq('id', ktId)).error).not.toBeNull();
    expect((await gd.client.from('profiles').update({ role_id: ROLE_IDS.viewer }).eq('id', adminId)).error).not.toBeNull();
    expect((await gd.client.from('role_permissions').update({ level: 'full' }).eq('role_id', ROLE_IDS.director).eq('module', 'catalog')).error).not.toBeNull();
    expect((await call({ action: 'create', username: 'e2e.hack', display_name: 'HACK', role_id: ROLE_IDS.admin })).status).toBe(403);
    expect((await call({ action: 'reset_password', user_id: adminId })).status).toBe(403);
    expect((await call({ action: 'set_locked', user_id: adminId, locked: true })).status).toBe(403);
    expect((await call({ action: 'create', username: 'e2e.hack', display_name: 'HACK', role_id: ROLE_IDS.viewer, password: '        ' })).status).toBe(400);
    // Việc bình thường vẫn làm được
    expect((await call({ action: 'set_locked', user_id: ktId, locked: true })).status).toBe(200);
    expect((await admin.from('profiles').select('is_locked').eq('id', ktId).single()).data!.is_locked).toBe(true);
    expect((await call({ action: 'set_locked', user_id: ktId, locked: false })).status).toBe(200);
  } finally {
    await setLevel(old?.level ?? 'none');
  }
});

test('Kho tệp: tệp đang gắn hợp đồng không xóa được dù người tải đã mất quyền xem; tệp đã gỡ thì Toàn quyền dọn được', async () => {
  const gd = await signIn('e2e.gd');
  const kt = await signIn('e2e.kt');
  const [p] = await projects();
  const path = `${COMPANY_ID}/e2e/${crypto.randomUUID()}.pdf`;
  // Kế toán (quyền Phiếu chi) tải lên, tệp được gắn vào hợp đồng mà Kế toán không được xem
  expect((await kt.client.storage.from('documents').upload(path, new Blob(['x'], { type: 'application/pdf' }), { contentType: 'application/pdf' })).error).toBeNull();
  const c = (await admin.from('main_contracts').insert({ company_id: COMPANY_ID, project_id: p, value: 1, attachment_paths: [path], deleted_at: new Date().toISOString() }).select('id').single()).data!;
  const there = async () => !(await admin.storage.from('documents').download(path)).error;
  try {
    await kt.client.storage.from('documents').remove([path]);
    expect(await there()).toBe(true);
    expect((await kt.client.storage.from('documents').download(path)).error).not.toBeNull();
    await admin.from('main_contracts').delete().eq('id', c.id);
    await gd.client.storage.from('documents').remove([path]);
    expect(await there()).toBe(false);
  } finally {
    await admin.from('main_contracts').delete().eq('id', c.id);
    await admin.storage.from('documents').remove([path]);
  }
});

test('Xóa kế hoạch tiến độ của người khác: báo lỗi, không mất việc bên trong', async () => {
  const kt = await signIn('e2e.kt'), gd = await signIn('e2e.gd');
  const p = (await admin.from('projects').insert({ company_id: COMPANY_ID, name: tag, kind: 'renovation' }).select('id').single()).data!.id as string;
  const old = (await admin.from('role_permissions').select('level').eq('role_id', ROLE_IDS.accountant).eq('module', 'schedule').single()).data!.level as string;
  try {
    await admin.from('role_permissions').update({ level: 'add' }).eq('role_id', ROLE_IDS.accountant).eq('module', 'schedule');
    const made = await gd.client.rpc('create_schedule', { p_project: p, p_plan: { start_date: '2026-12-25' }, p_phases: [{ id: crypto.randomUUID(), name: 'A', tasks: [{ name: 'V1' }] }] });
    expect(made.error).toBeNull();
    await kt.client.from('schedule_tasks').insert({ project_id: p, name: 'việc của kế toán' });
    expect((await kt.client.rpc('delete_schedule', { p_kind: 'plan', p_id: made.data })).error?.code).toBe('42501');
    const live = async () => (await admin.from('schedule_tasks').select('id').eq('project_id', p).is('deleted_at', null)).data!.length;
    expect(await live()).toBe(2);
    expect((await gd.client.rpc('delete_schedule', { p_kind: 'plan', p_id: made.data })).error).toBeNull();
    expect(await live()).toBe(0);
    expect((await gd.client.rpc('trash_restore', { p_table: 'schedule_plans', p_id: made.data })).error).toBeNull();
    expect(await live()).toBe(2);
  } finally {
    await admin.from('role_permissions').update({ level: old }).eq('role_id', ROLE_IDS.accountant).eq('module', 'schedule');
    await admin.from('schedule_tasks').delete().eq('project_id', p);
    await admin.from('schedule_phases').delete().eq('project_id', p);
    await admin.from('projects').delete().eq('id', p);
  }
});

test('Việc bản vẽ: người dùng không tự sửa được mã việc, trạng thái, tiền AI', async () => {
  const { client } = await signIn('e2e.gd');
  const { data, error } = await client.from('drawing_jobs').insert({ feature: '01', step: 'chuan-hoa', title: tag, status: 'done', external_id: '../x', gemini_usd: 9 }).select('*').single();
  expect(error).toBeNull();
  try {
    expect(data).toMatchObject({ status: 'queued', external_id: null, gemini_usd: 0 });
    await admin.from('drawing_jobs').update({ status: 'done', external_id: 'abc', gemini_usd: 1.5 }).eq('id', data!.id);
    expect((await client.from('drawing_jobs').update({ gemini_usd: 0, external_id: 'cua-nguoi-khac', title: `${tag} 2` }).eq('id', data!.id)).error).toBeNull();
    expect((await admin.from('drawing_jobs').select('title,external_id,gemini_usd').eq('id', data!.id).single()).data).toEqual({ title: `${tag} 2`, external_id: 'abc', gemini_usd: 1.5 });
  } finally { await admin.from('drawing_jobs').delete().eq('id', data!.id); }
});

test('Chưa đăng nhập: không đọc được bảng nào', async () => {
  expect((await anon().from('projects').select('id').limit(1)).error).not.toBeNull();
});
