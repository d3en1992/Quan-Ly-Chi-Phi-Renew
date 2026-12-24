// GĐ99 (25/12/2026): test cho các lỗi mất / sai dữ liệu đã vá (migration …028). Gọi thẳng Supabase trong máy, không mở trình duyệt.
import { expect, test } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { COMPANY_ID, COMPANY_SLUG, localAdminClient, localSupabaseEnv } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const env = localSupabaseEnv();
const admin = localAdminClient();
const signIn = async (username: string): Promise<{ client: SupabaseClient; userId: string }> => {
  const client = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data, error } = await client.auth.signInWithPassword({ email: `${username}@${COMPANY_SLUG}.qlcp`, password: E2E_PASSWORD });
  expect(error, `đăng nhập ${username}`).toBeNull();
  return { client, userId: data.user!.id };
};
const one = async (table: string, row: Record<string, unknown>) => {
  const { data, error } = await admin.from(table).insert({ company_id: COMPANY_ID, ...row }).select('*').single();
  expect(error, `tạo ${table}`).toBeNull();
  return data as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
};
const tag = `E2E VÁ ${Date.now()}`;
const typeId = async () => (await admin.from('catalog_items').select('id').eq('kind', 'expense_type').is('deleted_at', null).limit(1).single()).data!.id as string;

test('Đọc theo id: bảng chấm công trên 1.000 dòng không lặp, không sót', async () => {
  const { client } = await signIn('e2e.admin');
  const { count } = await client.from('timesheet_lines').select('id', { count: 'exact', head: true }).is('deleted_at', null);
  const pages = await Promise.all(Array.from({ length: Math.ceil(count! / 1000) }, (_, i) =>
    client.from('timesheet_lines').select('id,week_id').is('deleted_at', null).order('id').range(i * 1000, i * 1000 + 999)));
  const ids = pages.flatMap((p) => p.data!.map((r) => r.id));
  expect(ids).toHaveLength(count!);
  expect(new Set(ids).size).toBe(count);
});

test('Khôi phục sao lưu khi có cửa hàng nối NCC, việc bản vẽ gắn công trình, tên gọi thợ', async () => {
  test.setTimeout(120_000);
  const { client } = await signIn('e2e.admin');
  const project = (await admin.from('projects').select('id').is('deleted_at', null).limit(1).single()).data!;
  const worker = (await admin.from('workers').select('id').is('deleted_at', null).limit(1).single()).data!;
  const sup = await one('suppliers', { name: `${tag} NCC` });
  const shop = await one('shops', { name: tag, supplier_id: sup.id });
  const job = await one('drawing_jobs', { feature: '01', title: tag, project_id: project.id });
  const alias = await one('worker_aliases', { alias: tag.toLowerCase(), worker_id: worker.id });
  try {
    const { data: snap, error: se } = await client.rpc('export_company_snapshot');
    expect(se).toBeNull();
    const full = snap as { tables: Record<string, { id: string; company_id: string }[]> };
    const { error } = await client.rpc('restore_backup', { p_data: full });
    expect(error).toBeNull();
    for (const [t, id] of [['shops', shop.id], ['drawing_jobs', job.id], ['worker_aliases', alias.id]] as const)
      expect((await admin.from(t).select('id').eq('id', id)).data, `${t} còn sau khôi phục`).toHaveLength(1);
    expect((await admin.from('shops').select('supplier_id').eq('id', shop.id).single()).data!.supplier_id).toBe(sup.id);

    // Bản sao lưu CŨ (chưa có 4 bảng mới): không được làm mất cửa hàng đang có
    const old = { ...full, tables: { ...full.tables } };
    for (const t of ['shops', 'drawing_jobs', 'worker_aliases', 'image_fingerprints']) delete old.tables[t];
    old.tables.suppliers = old.tables.suppliers!.filter((s) => s.id !== sup.id);
    expect((await client.rpc('restore_backup', { p_data: old })).error).toBeNull();
    const kept = (await admin.from('shops').select('id,supplier_id').eq('id', shop.id)).data!;
    expect(kept).toHaveLength(1);
    expect(kept[0]!.supplier_id).toBeNull(); // NCC không có trong bản cũ → bỏ phần nối

    // Dòng của công ty khác → từ chối cả bản, dữ liệu giữ nguyên
    const bad = { ...full, tables: { ...full.tables, suppliers: [{ ...full.tables.suppliers![0]!, company_id: crypto.randomUUID() }] } };
    expect((await client.rpc('restore_backup', { p_data: bad })).error?.message).toContain('công ty khác');
    expect((await admin.from('shops').select('id').eq('id', shop.id)).data).toHaveLength(1);
  } finally {
    await admin.from('shops').delete().eq('id', shop.id);
    await admin.from('drawing_jobs').delete().eq('id', job.id);
    await admin.from('worker_aliases').delete().eq('id', alias.id);
    await admin.from('suppliers').delete().eq('id', sup.id);
    await admin.from('backups').delete().eq('kind', 'before_restore').gte('created_at', new Date(Date.now() - 120_000).toISOString());
  }
});

test('Thiết bị chuyển hết: dòng cũ không khôi phục được, tổng số lượng không đổi', async () => {
  const { client } = await signIn('e2e.admin');
  const name = await one('catalog_items', { kind: 'equipment_name', name: tag });
  const project = (await admin.from('projects').select('id').is('deleted_at', null).limit(1).single()).data!;
  try {
    await client.rpc('save_equipment', { p_location: 'warehouse', p_project_id: null, p_date: '2026-12-25', p_rows: [{ name_id: name.id, quantity: 5, condition: 'working', note: '' }] });
    const src = (await admin.from('equipment').select('id').eq('name_id', name.id).single()).data!;
    const { data: to, error } = await client.rpc('transfer_equipment', { p_id: src.id, p_location: 'project', p_project_id: project.id, p_qty: 5, p_condition: 'working', p_date: '2026-12-25', p_note: '' });
    expect(error).toBeNull();
    expect((await admin.from('equipment').select('merged_into').eq('id', src.id).single()).data!.merged_into).toBe(to);
    expect((await client.rpc('trash_restore', { p_table: 'equipment', p_id: src.id })).error?.message).toContain('chuyển đi');
    const live = (await admin.from('equipment').select('quantity').eq('name_id', name.id).is('deleted_at', null)).data!;
    expect(live.map((r) => Number(r.quantity))).toEqual([5]);
    // Xóa tay thì vẫn khôi phục được
    await client.from('equipment').update({ deleted_at: new Date().toISOString() }).eq('id', to as string);
    expect((await client.rpc('trash_restore', { p_table: 'equipment', p_id: to })).error).toBeNull();
  } finally {
    await admin.from('equipment').delete().eq('name_id', name.id);
    await admin.from('catalog_items').delete().eq('id', name.id);
  }
});

test('Lưu hóa đơn: dòng vật tư lỗi thì hóa đơn và dòng cũ giữ nguyên', async () => {
  const { client } = await signIn('e2e.kt');
  const project = (await admin.from('projects').select('id').eq('is_company_overhead', false).is('deleted_at', null).limit(1).single()).data!;
  const id = crypto.randomUUID();
  const row = { project_id: project.id, date: '2026-12-25', expense_type_id: await typeId(), supplier_id: null, buyer_id: null, paid_at_purchase: true, description: tag, amount: 300, source: 'detail' };
  const line = (name: string, amount: number) => ({ position: 0, name, unit: 'bao', quantity: 1.5, unit_price: 200, discount: null, amount });
  const lines = async () => (await admin.from('expense_lines').select('name,quantity').eq('expense_id', id).is('deleted_at', null)).data!;
  try {
    expect((await client.rpc('save_expenses', { p_items: [{ id, is_new: true, row, lines: [line('A', 300)] }] })).error).toBeNull();
    expect(await lines()).toEqual([{ name: 'A', quantity: 1.5 }]);
    const bad = await client.rpc('save_expenses', { p_items: [{ id, is_new: false, row: { ...row, amount: 999 }, lines: [{ ...line('B', 1), amount: null }] }] });
    expect(bad.error).not.toBeNull();
    expect(await lines()).toEqual([{ name: 'A', quantity: 1.5 }]);
    expect((await admin.from('expenses').select('amount').eq('id', id).single()).data!.amount).toBe(300);
    expect((await client.rpc('save_expenses', { p_items: [{ id, is_new: false, row, lines: [line('C', 300)] }] })).error).toBeNull();
    expect(await lines()).toEqual([{ name: 'C', quantity: 1.5 }]);
    // Hóa đơn người khác: Kế toán không sửa được qua hàm này
    const other = (await admin.from('expenses').select('id').is('created_by', null).is('deleted_at', null).limit(1).maybeSingle()).data;
    if (other) expect((await client.rpc('save_expenses', { p_items: [{ id: other.id, is_new: false, row, lines: null }] })).error?.code).toBe('42501');
  } finally { await admin.from('expenses').delete().eq('id', id); }
});

test('Xóa công trình: còn hồ sơ thì chặn, CÔNG TY không xóa được, công trình trống thì xóa được', async () => {
  const { client } = await signIn('e2e.admin');
  const p = await one('projects', { name: tag, kind: 'renovation' });
  const f = await one('project_files', { project_id: p.id, kind: 'estimate', name: 'x.pdf', storage_path: `e2e/${p.id}` });
  try {
    expect((await client.rpc('delete_project', { p_id: p.id })).error?.message).toContain('hồ sơ');
    const co = (await admin.from('projects').select('id').eq('is_company_overhead', true).is('deleted_at', null).limit(1).single()).data!;
    expect((await client.rpc('delete_project', { p_id: co.id })).error?.message).toContain('CÔNG TY');
    const { client: kt } = await signIn('e2e.kt');
    expect((await kt.rpc('delete_project', { p_id: p.id })).error?.code).toBe('42501');
    await admin.from('project_files').delete().eq('id', f.id);
    expect((await client.rpc('delete_project', { p_id: p.id })).error).toBeNull();
    expect((await admin.from('projects').select('deleted_at').eq('id', p.id).single()).data!.deleted_at).not.toBeNull();
  } finally {
    await admin.from('project_files').delete().eq('id', f.id);
    await admin.from('projects').delete().eq('id', p.id);
  }
});

test('Chia tiền NCC: tài khoản "công trình được giao" không ghi đè; không chia quá hóa đơn', async () => {
  const { client: kt, userId } = await signIn('e2e.kt');
  const project = (await admin.from('projects').select('id').eq('is_company_overhead', false).is('deleted_at', null).limit(1).single()).data!;
  const sup = await one('suppliers', { name: `${tag} NCC2` });
  const inv = await one('expenses', { project_id: project.id, expense_type_id: await typeId(), date: '2026-12-25', amount: 100, supplier_id: sup.id, paid_at_purchase: false, description: tag });
  const pay = await one('payments', { kind: 'supplier_payment', date: '2026-12-25', amount: 500, supplier_id: sup.id, allocation_mode: 'fifo' });
  const call = (amount: number) => kt.rpc('replace_payment_allocations', { p_payment_ids: [pay.id], p_allocs: [{ payment_id: pay.id, expense_id: inv.id, project_id: project.id, amount }] });
  try {
    expect((await call(100)).error).toBeNull();
    expect((await call(101)).error?.message).toContain('hóa đơn');
    expect((await call(-1)).error).not.toBeNull();
    await admin.from('profiles').update({ project_scope: 'assigned' }).eq('id', userId);
    expect((await kt.rpc('replace_payment_allocations', { p_payment_ids: [pay.id], p_allocs: [] })).error?.code).toBe('42501');
    expect((await admin.from('payment_allocations').select('amount').eq('payment_id', pay.id)).data).toEqual([{ amount: 100 }]);
  } finally {
    await admin.from('profiles').update({ project_scope: 'all' }).eq('id', userId);
    await admin.from('payments').delete().eq('id', pay.id);
    await admin.from('expenses').delete().eq('id', inv.id);
    await admin.from('suppliers').delete().eq('id', sup.id);
  }
});
