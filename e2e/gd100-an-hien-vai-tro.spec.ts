// GĐ100 (26/12/2026): ẩn hiện theo vai trò — Quản lý xem giá trị hợp đồng, KHÔNG xem tiền khách đã thu / lãi lỗ, kể cả hỏi thẳng kho.
// Bảng quyết toán của Quản lý chỉ nhận số "khách đã ứng" gõ tay. Tắt mục cho cả công ty. Xem thử vai trò. Dữ liệu tự tạo, xong thì xóa.
import { expect, test, type Page } from '@playwright/test';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { COMPANY_ID, COMPANY_SLUG, localAdminClient, localSupabaseEnv } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const env = localSupabaseEnv(), admin = localAdminClient();
const signIn = async (u: string): Promise<SupabaseClient> => {
  const c = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await c.auth.signInWithPassword({ email: `${u}@${COMPANY_SLUG}.qlcp`, password: E2E_PASSWORD })).error).toBeNull();
  return c;
};
const NAME = 'E2E AH Nhà thử', year = new Date().getFullYear(), day = `${year}-11-20`;
let pid = '', setl = '', doc = '';
const ins = async (t: string, row: object) => { const { data, error } = await admin.from(t).insert({ company_id: COMPANY_ID, ...row }).select('id').single(); expect(error, t).toBeNull(); return data!.id as string; };
async function cleanup() {
  const ids = ((await admin.from('projects').select('id').like('name', 'E2E AH%')).data ?? []).map((p) => p.id);
  if (ids.length) {
    for (const t of ['settlement_docs', 'receipts', 'settlements', 'main_contracts', 'expenses']) await admin.from(t).delete().in('project_id', ids);
    await admin.from('projects').delete().in('id', ids);
  }
  await admin.from('companies').update({ disabled_modules: ['dashboard'] }).eq('id', COMPANY_ID);
}
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  await cleanup();
  pid = await ins('projects', { name: NAME, kind: 'renovation', status: 'active', owner_name: 'Anh Thử', created_year: year });
  const type = (await admin.from('catalog_items').select('id').eq('kind', 'expense_type').is('deleted_at', null).limit(1).single()).data!.id;
  await ins('expenses', { project_id: pid, expense_type_id: type, date: day, amount: 111_000_000, description: 'E2E AH' });
  await ins('main_contracts', { project_id: pid, date: day, value: 456_000_000 });
  await ins('receipts', { project_id: pid, date: day, amount: 234_567_000, kind: 'advance' });
  setl = await ins('settlements', { project_id: pid, date: day, kind: 'increase', amount: 1_000_000, note: 'E2E AH' });
  await ins('receipts', { project_id: pid, date: day, amount: 222_433_000, kind: 'settlement', is_auto: true, settlement_id: setl });
  doc = await ins('settlement_docs', { project_id: pid, kind: 'contract', doc_no: 'E2E', date: day, contract_value: 456_000_000, advance_amount: 234_567_000, total_amount: 456_000_000, header: { title: 'E2E AH' }, lines: { up: [], down: [] } });
});
test.afterAll(cleanup);

async function open(page: Page, user: string, w = 1440, h = 900) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill(user);
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}
const noMoneyIn = async (page: Page) => {
  const t = await page.locator('main').innerText();
  expect(t).not.toMatch(/234\.567|222\.433|457\.000\.000 − |Lãi \/ lỗ|Lợi nhuận =|Đã thu|Còn phải thu/);
};

test('kho: Quản lý không đọc, không ghi được phiếu thu; vẫn đọc được hợp đồng; Giám đốc đọc đủ', async () => {
  const ql = await signIn('e2e.ql'), gd = await signIn('e2e.gd');
  expect((await ql.from('receipts').select('id')).data).toEqual([]);
  expect((await ql.from('main_contracts').select('value').eq('project_id', pid)).data).toEqual([{ value: 456_000_000 }]);
  expect((await gd.from('receipts').select('id').eq('project_id', pid)).data).toHaveLength(2);
  expect((await ql.from('receipts').insert({ project_id: pid, date: day, amount: 1, kind: 'other' })).error?.code).toBe('42501');
  expect((await ql.from('main_contracts').update({ value: 1 }).eq('project_id', pid).select('id')).data).toEqual([]); // chỉ xem
  const found = (await ql.rpc('search_all', { p_q: NAME })).data as { kind: string }[];
  expect(found.map((x) => x.kind)).not.toContain('receipt');
});

test('kho: Quản lý không lấy được số đã ứng do giám đốc lập, kể cả đổi cờ; gõ đúng bằng số thật thì vẫn lưu được', async () => {
  const ql = await signIn('e2e.ql'), gd = await signIn('e2e.gd');
  const amount = async (c: SupabaseClient) => (await c.rpc('settlement_doc_advances', { p_id: doc })).data?.[0]?.amount;
  const real = async () => (await admin.from('settlement_docs').select('advance_amount,header').eq('id', doc).single()).data!;
  expect((await ql.from('settlement_docs').select('advance_amount').eq('id', doc)).error?.code).toBe('42501');
  expect((await ql.from('settlement_docs').select('id').eq('advance_amount', 234_567_000)).error?.code).toBe('42501');
  expect(await amount(ql)).toBeNull();
  expect(await amount(gd)).toBe(234_567_000);
  // Sửa thứ khác: số của giám đốc còn nguyên
  expect((await ql.from('settlement_docs').update({ advance_amount: 0, header: { title: 'E2E AH', scope: 'x' } }).eq('id', doc)).error).toBeNull();
  expect((await real()).advance_amount).toBe(234_567_000);
  // Đổi cờ suông thì ra 0, không ra số thật
  await ql.from('settlement_docs').update({ header: { title: 'E2E AH', advanceFrom: 'hand' } }).eq('id', doc);
  expect(await amount(ql)).toBe(0);
  await ql.from('settlement_docs').update({ header: { title: 'E2E AH', advanceFrom: 'hand', advanceHand: 234_567_000 } }).eq('id', doc);
  expect(await amount(ql)).toBe(234_567_000);
  expect((await real()).header).not.toHaveProperty('advanceHand');
  // Trả về như giám đốc lập, cho các bài sau
  await admin.from('settlement_docs').update({ advance_amount: 234_567_000, header: { title: 'E2E AH' } }).eq('id', doc);
});

test('kho: tệp quyết toán trong Hồ sơ ẩn với Quản lý (cả dòng lẫn tệp), hợp đồng và dự toán vẫn xem được', async ({ page }) => {
  const ql = await signIn('e2e.ql'), gd = await signIn('e2e.gd'), files: Record<string, string> = {};
  try {
    for (const kind of ['contract', 'estimate', 'settlement']) {
      files[kind] = `${COMPANY_ID}/2026/e2e-ah-${kind}-${Date.now()}.pdf`;
      expect((await admin.storage.from('documents').upload(files[kind]!, Buffer.from('%PDF-1.4 e2e'), { contentType: 'application/pdf' })).error).toBeNull();
      await ins('project_files', { project_id: pid, kind, name: `E2E AH ${kind}.pdf`, storage_path: files[kind], size_bytes: 12 });
    }
    const kinds = async (c: SupabaseClient) => ((await c.from('project_files').select('kind').eq('project_id', pid)).data ?? []).map((x) => x.kind).sort();
    expect(await kinds(ql)).toEqual(['contract', 'estimate']);
    expect(await kinds(gd)).toEqual(['contract', 'estimate', 'settlement']);
    expect((await ql.storage.from('documents').download(files.settlement!)).error).not.toBeNull();
    expect((await ql.storage.from('documents').createSignedUrl(files.settlement!, 60)).error).not.toBeNull();
    expect((await ql.storage.from('documents').download(files.contract!)).error).toBeNull();
    expect((await gd.storage.from('documents').download(files.settlement!)).error).toBeNull();
    await open(page, 'e2e.ql');
    await page.goto(`/cong-trinh/${pid}`);
    await page.getByTestId('open-files').click();
    await expect(page.getByRole('dialog')).toContainText('E2E AH contract.pdf');
    await expect(page.getByTestId('hoso-locked')).toBeVisible();
    await expect(page.getByRole('dialog')).not.toContainText('settlement.pdf');
  } finally {
    await admin.from('project_files').delete().eq('project_id', pid);
    await admin.storage.from('documents').remove(Object.values(files));
  }
});

test('kho: quyết toán đang kèm phiếu thu tự động thì Quản lý không đổi số, không xóa được; Giám đốc thì được', async () => {
  const ql = await signIn('e2e.ql'), gd = await signIn('e2e.gd');
  const args = { p_id: setl, p_project_id: pid, p_date: day, p_kind: 'increase', p_note: 'E2E AH', p_is_final: false, p_receipt_mode: 'keep', p_receipt_amount: 0 };
  expect((await ql.rpc('save_settlement', { ...args, p_amount: 5_000_000 })).error?.message).toMatch(/phiếu thu tự động/);
  expect((await ql.rpc('delete_settlement', { p_id: setl })).error?.message).toMatch(/phiếu thu tự động/);
  expect((await ql.rpc('save_settlement', { ...args, p_amount: 1_000_000, p_note: 'E2E AH đổi ghi chú' })).error).toBeNull();
  expect((await admin.from('receipts').select('id').eq('settlement_id', setl).is('deleted_at', null)).data).toHaveLength(1);
  expect((await gd.rpc('save_settlement', { ...args, p_amount: 1_000_000 })).error).toBeNull();
});

for (const [w, h] of [[1440, 900], [820, 1100], [390, 844]] as const) {
  test(`Quản lý ${w}: thấy giá trị hợp đồng và Thiết bị, không thấy tiền thu, lãi lỗ`, async ({ page }) => {
    await open(page, 'e2e.ql', w, h);
    await page.goto('/cong-trinh');
    const card = page.locator(`[data-project-id="${pid}"]`);
    await expect(card.getByTestId('card-contract')).toHaveText('457 tr'); // hợp đồng + quyết toán tăng
    await expect(card.locator('[data-card-cell]')).toHaveCount(4);
    await noMoneyIn(page);
    await card.click();
    await expect(page.getByTestId('kpi-contract')).toHaveText('457.000.000');
    await noMoneyIn(page);
    await expect(page.getByRole('tab', { name: 'THU TIỀN' })).toHaveCount(0);
    await page.getByRole('tab', { name: 'THIẾT BỊ' }).click();
    await expect(page.getByText('Chưa có thiết bị ở công trình này')).toBeVisible();
    await expect(page.getByTestId('kpi-total-cost')).toHaveCount(0); // dải số chỉ ở tab Tổng hợp
    for (const path of ['/loi-nhuan', '/thu-lai/thu-tien', '/dashboard']) { await page.goto(path); await expect(page.getByText('Không có quyền xem mục này')).toBeVisible(); }
    await page.goto('/quyet-toan/so');
    await expect(page.locator('main')).toContainText(NAME);
    await noMoneyIn(page);
  });
}

test('bảng quyết toán: Quản lý không thấy số giám đốc lấy từ phiếu thu, tờ in dừng ở tổng; gõ tay thì mới có dòng đã ứng', async ({ page }) => {
  await open(page, 'e2e.ql');
  await page.goto('/quyet-toan/bang');
  await expect(page.locator('tr', { hasText: NAME })).toContainText('đang ẩn');
  await page.goto(`/quyet-toan/bang?doc=${doc}`);
  await expect(page.getByTestId('doc-advance-hidden')).toBeVisible();
  await expect(page.getByLabel('Khách đã ứng')).toHaveValue('');
  await noMoneyIn(page);
  await page.getByRole('button', { name: 'Xem tờ gửi khách' }).click();
  const paper = page.locator('main .qt-page').first();
  await expect(paper.locator('[data-sum=total]')).toContainText('456.000.000');
  await expect(paper.locator('[data-sum=advance], [data-sum=remaining]')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sửa', exact: true }).click();
  // Mở xem, chưa gõ gì mà sửa chỗ khác: số giám đốc lập không bị ghi đè
  await page.getByLabel('Hạng mục').fill('E2E sửa hạng mục');
  await expect(page.getByTestId('doc-save-state')).toHaveText('Đã lưu', { timeout: 10_000 });
  expect((await admin.from('settlement_docs').select('advance_amount').eq('id', doc).single()).data!.advance_amount).toBe(234_567_000);
  await page.getByLabel('Khách đã ứng').fill('200000000');
  await expect(page.getByTestId('doc-remaining')).toHaveText('256.000.000');
  await expect(page.getByTestId('doc-save-state')).toHaveText('Đã lưu', { timeout: 10_000 });
  const row = (await admin.from('settlement_docs').select('advance_amount,header').eq('id', doc).single()).data!;
  expect(row.advance_amount).toBe(200_000_000);
  expect(row.header.advanceFrom).toBe('hand');
  await page.getByRole('button', { name: 'Xem tờ gửi khách' }).click();
  await expect(paper.locator('[data-sum=advance]')).toContainText('200.000.000');
  // "Lấy lại số từ chi phí" của Quản lý không được lòi số thật
  await page.getByRole('button', { name: 'Sửa', exact: true }).click();
  await page.getByTestId('doc-more').click();
  await page.getByRole('menuitem', { name: 'Lấy lại số từ chi phí' }).click();
  await expect(page.getByText('Tiền đã ứng (theo phiếu thu)')).toHaveCount(0);
});

test('bảng quyết toán Quản lý lập mới: tiền đã ứng để trống', async ({ page }) => {
  await open(page, 'e2e.ql');
  await page.goto(`/quyet-toan/bang?moi=${pid}`);
  await expect(page.getByTestId('doc-create')).toBeVisible();
  await expect(page.getByRole('dialog')).not.toContainText('234.567');
  await page.getByTestId('doc-create').click();
  await expect(page.getByTestId('doc-advance-hidden')).toBeVisible();
  const rows = (await admin.from('settlement_docs').select('advance_amount,header').eq('project_id', pid).neq('id', doc)).data!;
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({ advance_amount: 0, header: { advanceFrom: 'hand' } });
});

test('Phân quyền: tắt Thiết bị cho cả công ty, bật lại; cảnh báo lộ lãi; xem thử vai trò Quản lý', async ({ page }) => {
  await open(page, 'e2e.admin');
  await expect(page.locator('aside [data-nav="dashboard"]')).toHaveCount(0);
  await page.goto('/cai-dat/phan-quyen');
  await expect(page.getByTestId('perm-leak')).toHaveCount(0);
  await page.locator('[data-switch="equipment"]').click();
  await expect(page.locator('aside [data-nav="thietbi"]')).toHaveCount(0);
  const gd = await signIn('e2e.gd');
  expect((await gd.from('equipment').select('id').limit(1)).data).toEqual([]);
  await page.locator('[data-switch="equipment"]').click();
  await expect(page.locator('aside [data-nav="thietbi"]')).toHaveCount(1);
  await page.getByRole('button', { name: 'Tùy chọn vai trò Quản lý' }).click();
  await page.getByRole('menuitem', { name: 'Xem thử vai trò này' }).click();
  await expect(page.getByTestId('preview-banner')).toContainText('Quản lý');
  await expect(page.locator('aside [data-nav="loinhuan"]')).toHaveCount(0);
  await expect(page.locator(`[data-project-id="${pid}"]`).getByTestId('card-contract')).toHaveText('457 tr');
  await noMoneyIn(page);
  await page.getByRole('button', { name: 'Thoát xem thử' }).click();
  await expect(page).toHaveURL(/phan-quyen/);
  await expect(page.locator('aside [data-nav="loinhuan"]')).toHaveCount(1);
});
