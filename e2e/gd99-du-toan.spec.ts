// Dự toán trong hợp đồng chính → bảng quyết toán đối chiếu từng dòng; quyền; thùng rác; điện thoại. Dữ liệu tự tạo, xong thì xóa.
import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { mkdirSync } from 'node:fs';
import { COMPANY_ID, COMPANY_SLUG, localAdminClient, localSupabaseEnv } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const SHOTS = 'anh-chup/GD99';
mkdirSync(SHOTS, { recursive: true });
const admin = localAdminClient();
const NAME = 'E2E DT Cô Sáu';
let pid = '';
async function cleanup() {
  const { data } = await admin.from('projects').select('id').like('name', 'E2E DT%');
  const ids = (data ?? []).map((p) => p.id);
  if (!ids.length) return;
  for (const t of ['settlement_docs', 'estimates', 'main_contracts', 'receipts']) await admin.from(t).delete().in('project_id', ids);
  await admin.from('projects').delete().in('id', ids);
}
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  await cleanup();
  const { data, error } = await admin.from('projects').insert({ company_id: COMPANY_ID, name: NAME, kind: 'new_build', status: 'active', owner_name: 'Cô Sáu', address: '42 Châu Vĩnh Tế', created_year: new Date().getFullYear() }).select('id').single();
  expect(error).toBeNull();
  pid = data!.id;
});
test.afterAll(cleanup);

async function open(page: Page, w: number, h: number, user = 'e2e.admin') {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill(user);
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const doc = async () => (await admin.from('settlement_docs').select('*').eq('project_id', pid).is('deleted_at', null)).data![0]!;

const EXCEL = [
  'I- GIÁ TRỊ PHẦN THÔ', 'TT\tDIỆN TÍCH\tĐV\tKL\tĐƠN GIÁ\tTHÀNH TIỀN', '1\tTRỆT + SÂN\tm2\t105.30', '2\tLẦU 1\tm2\t94.70', '\tGIÁ TRỊ PHẦN THÔ\t\t200.00\t4,000,000\t800,000,000',
  'II\tGẠCH, ĐÁ\t\t\t\t56,000,000', '1\tGạch nền trệt\tm2\t80\t350,000\t28,000,000', '2\tGạch tường bếp\tm2\t40\t300,000\t12,000,000', '3\tĐá cầu thang\tm2\t16\t1,000,000\t16,000,000',
  'III\tNỘI THẤT\t\t\t\t30,000,000', '1\tKệ bếp\tTB\t1\t30,000,000\t30,000,000',
].join('\n');

test('hợp đồng: số HĐ, bảo hành, đợt thanh toán; dán dự toán từ Excel', async ({ page }) => {
  await open(page, 1440, 900);
  await page.goto('/thu-lai/hop-dong');
  const form = page.locator('main');
  await form.getByLabel('Công trình', { exact: true }).selectOption({ label: NAME });
  await form.getByLabel('Số hợp đồng').fill('03 - XDHT');
  await form.getByLabel('Ngày hợp đồng').fill('2026-03-08');
  await form.getByLabel('Giá trị HĐ chính').fill('886000000');
  await form.getByLabel('Giữ bảo hành').fill('40000000');
  await form.getByRole('button', { name: 'Thêm đợt' }).click();
  await form.getByLabel('Đợt 1', { exact: true }).fill('Ký hợp đồng');
  await form.getByLabel('Số tiền đợt 1').fill('300000000');
  await page.getByTestId('hdc-save').click();
  await expect.poll(async () => (await admin.from('main_contracts').select('contract_no,warranty_amount,payment_stages').eq('project_id', pid)).data?.[0]).toEqual({ contract_no: '03 - XDHT', warranty_amount: 40_000_000, payment_stages: [{ name: 'Ký hợp đồng', amount: 300_000_000 }] });

  await expect(form.getByLabel('Số hợp đồng')).toHaveValue(''); // lưu xong form tự trống
  await form.getByLabel('Công trình', { exact: true }).selectOption(pid);
  await expect(form.getByLabel('Số hợp đồng')).toHaveValue('03 - XDHT');
  await page.getByTestId('est-open').click();
  await page.getByTestId('est-paste').click();
  await page.getByLabel('Dán dự toán').fill(EXCEL);
  await expect(page.getByText(/Đọc được 6 dòng/)).toBeVisible();
  await page.getByRole('button', { name: 'Đưa vào bảng' }).click();
  await expect(page.getByTestId('est-total')).toHaveText('886.000.000');
  await expect(page.getByText(/hơn hợp đồng/)).toHaveCount(0);
  await page.screenshot({ path: `${SHOTS}/du-toan-1440.png` });
  await page.getByTestId('est-save').click();
  await expect(page.getByTestId('est-save')).toHaveCount(0);
  const { data } = await admin.from('estimates').select('total_amount,lines').eq('project_id', pid);
  expect(data![0]!.total_amount).toBe(886_000_000);
  expect(data![0]!.lines.filter((l: { type: string }) => l.type === 'group').map((l: { scope: string }) => l.scope)).toEqual(['fixed', 'actual', 'actual']);
});

test('quyết toán: điền sẵn đúng dự toán, sửa dòng khác → tự ra tăng / giảm; dòng gõ tay còn nguyên', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, 1440, 900);
  await page.goto(`/quyet-toan/bang?moi=${pid}`);
  await expect(page.getByText(/điền sẵn là làm đúng dự toán/)).toBeVisible();
  await page.getByTestId('doc-create').click();
  await expect(page.getByLabel('Căn cứ hợp đồng')).toHaveValue('Hợp đồng số 03 - XDHT ngày 08/03/2026');
  await expect(page.getByTestId('doc-total')).toHaveText('886.000.000');
  await expect(page.getByTestId('doc-remaining')).toHaveText('846.000.000');
  await page.getByLabel('Nội dung 1', { exact: true }).fill('Chống sét');
  await page.getByLabel('Khối lượng 1', { exact: true }).fill('1');
  await page.getByLabel('Đơn giá 1', { exact: true }).fill('39000000');

  await expect(page.getByLabel('Giá thật: LẦU 1')).toBeDisabled(); // khoán gọn
  await page.getByLabel('Giá thật: Gạch tường bếp').fill('185000');
  await page.getByLabel('Giá thật: Đá cầu thang').fill('1100000');
  await page.getByLabel('Không làm: Kệ bếp').check();
  await expect(page.getByTestId('est-up')).toHaveText('1.600.000');
  await expect(page.getByTestId('est-down')).toHaveText('34.600.000');
  await expect(page.getByTestId('doc-total')).toHaveText('892.000.000'); // 886 + 39 + 1,6 − 34,6
  await expect(page.getByLabel('Nội dung 1', { exact: true }).first()).toHaveValue('Chống sét');
  await expect(page.getByTestId('doc-down-total')).toHaveText('34.600.000');
  await page.getByLabel('Chỉ dòng khác').check();
  await expect(page.locator('tr[data-est]')).toHaveCount(3);
  await page.getByLabel('Chỉ dòng khác').uncheck();
  await expect(page.getByTestId('doc-save-state')).toHaveText('Đã lưu', { timeout: 10_000 });
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/doi-chieu-1440.png`, fullPage: true });
  // Sửa dự toán gốc: tờ đã lập không đổi
  await admin.from('estimates').update({ total_amount: 1 }).eq('project_id', pid);
  expect((await doc()).total_amount).toBe(892_000_000);

  await page.getByRole('button', { name: 'Xem tờ gửi khách' }).click();
  const paper = page.locator('main').getByTestId('qt-paper');
  await expect(paper).toContainText('KHÔNG LÀM / CHỦ NHÀ TỰ MUA');
  await expect(paper).toContainText('Đơn giá dự toán 300.000, thực tế 185.000');
  await page.screenshot({ path: `${SHOTS}/doi-chieu-to-khach.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test('điện thoại 390: mở dòng đối chiếu bằng thẻ, xem dự toán', async ({ page }) => {
  await open(page, 390, 844);
  await page.goto(`/quyet-toan/bang?doc=${(await doc()).id}`);
  await page.getByTestId('est-compare').getByText('Gạch nền trệt').click();
  await page.getByRole('dialog').getByLabel('Khối lượng thật').fill('70');
  await page.getByRole('dialog').getByRole('button', { name: 'Xong' }).click();
  await expect(page.getByTestId('est-down')).toHaveText('38.100.000');
  await expect(page.getByTestId('doc-save-state')).toHaveText('Đã lưu', { timeout: 10_000 });
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/doi-chieu-390.png`, fullPage: true });
  await page.goto('/thu-lai/hop-dong');
  await page.locator('main').getByText(NAME).first().click();
  await page.getByTestId('est-open').click();
  await expect(page.getByTestId('est-grid')).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/du-toan-390.png` });
});

test('xóa dự toán → Thùng rác → khôi phục; kế toán không đọc / thêm được', async ({ page }) => {
  await open(page, 1440, 900);
  await page.goto('/thu-lai/hop-dong');
  await page.locator('main').getByLabel('Công trình', { exact: true }).selectOption(pid);
  await page.getByTestId('est-open').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa', exact: true }).click();
  await page.getByRole('dialog').last().getByRole('button', { name: 'Xóa', exact: true }).click();
  const live = async () => (await admin.from('estimates').select('id').eq('project_id', pid).is('deleted_at', null)).data!.length;
  await expect.poll(live).toBe(0);
  await page.goto('/cai-dat/thung-rac');
  await page.getByRole('row', { name: new RegExp(NAME) }).filter({ hasText: 'Dự toán' }).getByRole('button', { name: /Khôi phục/ }).click();
  await expect.poll(live).toBe(1);
  const env = localSupabaseEnv();
  const kt = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await kt.auth.signInWithPassword({ email: `e2e.kt@${COMPANY_SLUG}.qlcp`, password: E2E_PASSWORD })).error).toBeNull();
  expect((await kt.from('estimates').select('id')).data).toEqual([]);
  expect((await kt.from('estimates').insert({ project_id: pid, lines: [] })).error?.code).toBe('42501');
});
