// GĐ106: xóa hóa đơn ngay ở Chi tiết khoản chi; ô Tuần và Công trình lọc theo nhau; phiếu lương nhiều người gộp 1 tin; tin Zalo thầu phụ.
import { expect, test, type Page } from '@playwright/test';
import { COMPANY_ID, localAdminClient } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const admin = localAdminClient();

const SHOTS = 'anh-chup/GD106', NOTE = 'E2E GD106 xóa thử', YEAR = new Date().getFullYear();
async function login(page: Page) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill('e2e.admin');
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Chọn năm' })).toBeVisible();
}
const clean = () => admin.from('expenses').delete().eq('description', NOTE);
test.beforeAll(async () => {
  await clean();
  const { data: p } = await admin.from('projects').select('id').is('deleted_at', null).eq('is_company_overhead', false).eq('status', 'active').limit(1).single();
  const { data: t } = await admin.from('catalog_items').select('id').eq('kind', 'expense_type').is('deleted_at', null).limit(1).single();
  const { data: e, error } = await admin.from('expenses').insert({ company_id: COMPANY_ID, project_id: p!.id, expense_type_id: t!.id, date: `${YEAR}-12-01`, amount: 57_464_000, description: NOTE, source: 'detail', paid_at_purchase: true }).select('id').single();
  expect(error).toBeNull();
  const { error: le } = await admin.from('expense_lines').insert([
    { company_id: COMPANY_ID, expense_id: e!.id, position: 0, name: 'Nhân công đi điện Dũng', unit: 'công', quantity: 1.5, unit_price: 700_000, amount: 1_050_000 },
    { company_id: COMPANY_ID, expense_id: e!.id, position: 1, name: 'Máy bơm tăng áp loại lớn cho nhà nhiều tầng', unit: 'bộ', quantity: 1, unit_price: 56_414_000, amount: 56_414_000 }]);
  expect(le).toBeNull();
});
test.afterAll(async () => { await clean(); });

test('Chi tiết khoản chi: số tiền không bị cắt, có nút Xóa, xóa xong mất khỏi danh sách', async ({ page }) => {
  await page.setViewportSize({ width: 812, height: 975 });
  await login(page);
  await page.goto('/chi-phi/tra-cuu');
  await page.getByPlaceholder('Tìm nội dung').fill(NOTE);
  const row = page.getByTestId('expense-table').locator('tbody tr');
  await expect(row).toHaveCount(1);
  await row.click();
  const lines = page.getByTestId('expense-lines');
  await expect(lines).toBeVisible();
  expect(await lines.evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth)).toBeLessThanOrEqual(1);
  await page.screenshot({ path: `${SHOTS}/chi-tiet-812.png` });
  await page.getByTestId('stats-delete').click();
  await expect(page.getByText('Xóa hóa đơn này?')).toBeVisible();
  await page.getByRole('button', { name: 'Hủy' }).last().click(); // hủy thì vẫn còn bảng chi tiết
  await expect(page.getByTestId('stats-delete')).toBeVisible();
  // Điện thoại: đổi cỡ thì khung app dựng lại, mở lại dòng đó
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByPlaceholder('Tìm nội dung, NCC').fill(NOTE);
  await page.getByText(NOTE).first().click();
  await expect(page.getByTestId('stats-delete')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/chi-tiet-390.png` });
  await page.getByTestId('stats-delete').click();
  await expect(page.getByText('Xóa hóa đơn này?')).toBeVisible();
  await page.getByRole('button', { name: 'Xóa', exact: true }).last().click();
  await expect(page.getByText('Đã xóa hóa đơn')).toBeVisible();
  await expect(page.getByText(NOTE)).toHaveCount(0);
  const { data } = await admin.from('expenses').select('deleted_at').eq('description', NOTE).single();
  expect(data!.deleted_at).not.toBeNull();
});

test('Tổng lương: hai ô lọc theo nhau, phiếu lương nhiều người gộp 1 tin', async ({ page }) => {
  await page.setViewportSize({ width: 812, height: 975 });
  await login(page);
  await page.goto('/cham-cong');
  await page.getByRole('tab', { name: /tổng lương/i }).click();
  const week = page.getByLabel('Tuần', { exact: true }), project = page.getByLabel('Công trình', { exact: true });
  const values = (l: typeof week) => l.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  await expect.poll(async () => (await values(week)).length).toBeGreaterThan(1);
  const allWeeks = await values(week), allProjects = await values(project);
  await week.selectOption(allWeeks[0]!);
  const inWeek = await values(project);
  expect(inWeek.length).toBeGreaterThan(0);
  expect(inWeek.length).toBeLessThan(allProjects.length);
  for (const p of inWeek) { await project.selectOption(p); await expect(page.getByTestId('tlt-table').locator('tbody tr').first()).toBeVisible(); }
  await week.selectOption('');
  const ofProject = await values(week);
  expect(ofProject).toContain(allWeeks[0]);
  expect(ofProject.length).toBeLessThan(allWeeks.length);
  await project.selectOption('');
  expect(await values(week)).toEqual(allWeeks);

  await week.selectOption(allWeeks[0]!);
  const rows = page.getByTestId('tlt-table').locator('tbody tr');
  for (const i of [0, 1, 2]) await rows.nth(i).click();
  const net = (await page.getByTestId('tlt-selected').innerText()).trim();
  await page.getByRole('button', { name: 'Phiếu lương Zalo' }).click();
  const text = await page.getByTestId('payslip-text').inputValue();
  expect(text.match(/PHIẾU LƯƠNG TUẦN/g)).toHaveLength(1);
  expect(text.match(/CTY NGUYỄN HỮU/g)).toHaveLength(1);
  expect(text).toContain(`TỔNG CỘNG 3 NGƯỜI: ${net} đ`);
  const box = page.getByTestId('payslip-text');
  expect(await box.evaluate((t) => t.scrollWidth - t.clientWidth)).toBeLessThanOrEqual(1); // dòng dài tự xuống dòng
  await page.screenshot({ path: `${SHOTS}/phieu-luong-812.png` });
});

test('Zalo phiếu ứng thầu phụ ghi lần ứng, tổng đã ứng', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/thau-phu/phieu-chi');
  await page.getByLabel('Loại', { exact: true }).last().selectOption('tp');
  await page.getByTestId('pay-history').getByRole('button', { name: 'Copy Zalo phiếu chi' }).first().click();
  await expect(page.getByText('Đã chép — dán vào Zalo')).toBeVisible();
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip).toMatch(/Ứng thầu phụ lần \d+/);
  expect(clip).toMatch(/Ứng lần \d+: [\d.]+ đ/);
});

test('Điện thoại: mỗi phiếu chi có nút copy Zalo, bấm không mở phiếu', async ({ page }) => {
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.setViewportSize({ width: 360, height: 800 });
  await login(page);
  await page.goto('/thau-phu/phieu-chi');
  const btn = page.locator('[data-mobile-card]', { hasText: 'Trả thầu phụ' }).first().getByRole('button', { name: 'Copy Zalo phiếu chi' });
  await btn.click();
  await expect(page.getByText('Đã chép — dán vào Zalo')).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/Ứng lần \d+: [\d.]+ đ/);
  expect((await btn.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await page.screenshot({ path: `${SHOTS}/phieu-chi-360.png` });
});
