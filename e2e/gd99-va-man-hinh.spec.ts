// GĐ99 (25/12/2026): test giao diện cho các lỗi dùng hằng ngày đã vá (H-11, H-19, C-12).
import { expect, test, type Page } from '@playwright/test';
import { COMPANY_ID, localAdminClient } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const admin = localAdminClient();
const tag = `E2E MH ${Date.now() % 100_000}`;
let pid = '', w1 = '', w2 = '', sub = '';
const add = async (t: string, row: object) => { const { data, error } = await admin.from(t).insert({ company_id: COMPANY_ID, ...row }).select('id').single(); expect(error, t).toBeNull(); return data!.id as string; };

test.beforeAll(async () => {
  pid = await add('projects', { name: tag, kind: 'renovation', status: 'active', created_year: 2026 });
  w1 = await add('workers', { name: `${tag} A`, role: 'T' });
  w2 = await add('workers', { name: `${tag} B`, role: 'T' });
  sub = await add('subcontractors', { name: `${tag} TP` });
});
test.afterAll(async () => {
  await admin.from('payments').delete().eq('project_id', pid);
  const { data } = await admin.from('timesheet_weeks').select('id').eq('project_id', pid);
  for (const w of data ?? []) { await admin.from('timesheet_lines').delete().eq('week_id', w.id); await admin.from('timesheet_weeks').delete().eq('id', w.id); }
  await admin.from('projects').delete().eq('id', pid);
  await admin.from('workers').delete().in('id', [w1, w2]);
  await admin.from('subcontractors').delete().eq('id', sub);
});

async function login(page: Page, user: string) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill(user);
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('[data-layout]').first().waitFor();
}

test('Đang gõ tuần mới, máy khác lưu cùng tuần: phần đang gõ còn nguyên + có báo', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(([id]) => { localStorage.setItem('qlcp-years', 'all'); localStorage.setItem('qlcp-cc-project', id!); }, [pid]);
  await login(page, 'e2e.admin');
  await page.goto('/cham-cong');
  await page.getByLabel('Chọn ngày trong tuần').fill('2026-12-09');
  await page.getByTestId('cc-add').click();
  const name = page.getByRole('combobox', { name: 'Tên công nhân dòng 1' });
  await name.fill(`${tag} A`);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'T2 dòng 1' }).click();
  // Máy khác lưu tuần này trước, với người khác
  const wk = await add('timesheet_weeks', { project_id: pid, week_start: '2026-12-06' });
  await add('timesheet_lines', { week_id: wk, worker_id: w2, day_units: [0, 1, 0, 0, 0, 0, 0], daily_wage: 1 });
  await expect(page.getByText(/vừa được người khác lưu trên máy khác/)).toBeVisible({ timeout: 15_000 });
  await expect(name).toHaveValue(`${tag} A`);
});

test('Ctrl+Enter 2 lần lúc mạng chậm: chỉ 1 phiếu chi', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem('qlcp-years', 'all'));
  await login(page, 'e2e.admin');
  await page.route('**/rest/v1/payments*', async (r) => { if (r.request().method() === 'POST') await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await page.goto('/thau-phu/phieu-chi');
  await page.getByRole('combobox', { name: 'Đối tác dòng 1' }).fill(`${tag} TP`);
  await page.keyboard.press('Enter');
  await page.getByLabel('Công trình dòng 1').fill(`${tag}`);
  await page.keyboard.press('Enter');
  await page.getByLabel('Số tiền dòng 1').fill('123000');
  await page.getByLabel('Nội dung dòng 1').fill(tag);
  await page.keyboard.press('Control+Enter');
  await page.keyboard.press('Control+Enter');
  await expect(page.getByText(/Đã lưu 1 phiếu chi/)).toBeVisible();
  await page.waitForTimeout(2000);
  expect((await admin.from('payments').select('id').eq('project_id', pid)).data).toHaveLength(1);
});

test('Cùng một trang: hết phiên rồi người khác đăng nhập → không còn dữ liệu, lịch sử tìm của người trước', async ({ page }) => {
  await login(page, 'e2e.admin');
  await page.evaluate(() => localStorage.setItem('qlcp-search-recent', '["lương anh A"]'));
  const asked: string[] = [];
  // Đăng xuất từ menu, đăng nhập bằng tài khoản Chỉ xem, KHÔNG tải lại trang
  await page.getByTestId('account-chip').click();
  await page.getByRole('menuitem', { name: 'Đăng xuất' }).click();
  await page.getByLabel('Tên đăng nhập').waitFor();
  expect(await page.evaluate(() => localStorage.getItem('qlcp-search-recent'))).toBeNull();
  page.on('request', (r) => { if (r.url().includes('/rest/v1/projects')) asked.push(r.url()); });
  await page.getByLabel('Tên đăng nhập').fill('e2e.cx');
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('[data-layout]').first().waitFor();
  await expect.poll(() => asked.length, { message: 'phải đọc lại kho bằng quyền của mình, không dùng số cũ' }).toBeGreaterThan(0);
});

test('Link sâu mở lúc chưa đăng nhập: đăng nhập xong vào đúng trang', async ({ page }) => {
  await page.goto('/cong-trinh?x=1');
  await page.getByLabel('Tên đăng nhập').fill('e2e.admin');
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).toHaveURL(/\/cong-trinh\?x=1$/);
});
