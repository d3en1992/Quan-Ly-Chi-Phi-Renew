// Quyết Toán › Thầu phụ: danh sách → tờ của 1 người → bỏ tích hợp đồng đang làm → Excel, PDF; in nhiều người; điện thoại; quyền.
import { expect, test, type Page } from '@playwright/test';
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';
import { COMPANY_ID, localAdminClient } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const SHOTS = 'anh-chup/GD99';
mkdirSync(SHOTS, { recursive: true });
const admin = localAdminClient();
const Y = new Date().getFullYear();
const TP1 = 'E2E QTTP SƠN', TP2 = 'E2E QTTP ĐIỆN';

async function cleanup() {
  const { data: subs } = await admin.from('subcontractors').select('id').like('name', 'E2E QTTP%');
  const ids = (subs ?? []).map((s) => s.id);
  if (ids.length) for (const t of ['payments', 'subcontracts']) await admin.from(t).delete().in('subcontractor_id', ids);
  await admin.from('subcontractors').delete().like('name', 'E2E QTTP%');
  await admin.from('projects').delete().like('name', 'E2E QTTP%');
}
const ins = async (t: string, rows: object[]) => { const { data, error } = await admin.from(t).insert(rows.map((r) => ({ company_id: COMPANY_ID, ...r }))).select('id'); expect(error, t).toBeNull(); return data!.map((x: { id: string }) => x.id); };

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  await cleanup();
  const [a, b, c] = await ins('projects', [['E2E QTTP Nhà A', 'closed'], ['E2E QTTP Nhà B', 'completed'], ['E2E QTTP Nhà C đang làm', 'active']].map(([name, status]) => ({ name, status, kind: 'renovation', created_year: Y })));
  const [s1, s2] = await ins('subcontractors', [{ name: TP1 }, { name: TP2 }]);
  const m2 = (name: string, sl: number, donGia: number) => ({ name, donVi: 'm2', sl, donGia });
  await ins('subcontracts', [
    { project_id: a, subcontractor_id: s1, date: `${Y}-04-10`, value: 54_900_000, description: 'Nhân công sơn nước', items: [m2('Trệt: 4x16 m', 64, 180_000), m2('Lửng: 4x14 m', 56, 180_000), m2('Lầu 1,2,3: 4x14 m x3 sàn', 168, 180_000), m2('Lầu 4: 4x4.25', 17, 180_000)] },
    { project_id: b, subcontractor_id: s1, date: `${Y}-05-03`, value: 21_148_000, description: 'Nhân công sơn nước', items: [] },
    { project_id: c, subcontractor_id: s1, date: `${Y}-06-01`, value: 50_000_000, description: 'Sơn nước cả nhà', items: [] },
    { project_id: a, subcontractor_id: s2, date: `${Y}-04-12`, value: 30_000_000, description: 'Nhân công điện nước', items: [] },
  ]);
  const pay = (project_id: string, subcontractor_id: string, i: number, amount: number) => ({ kind: 'advance', project_id, subcontractor_id, amount, date: `${Y}-0${5 + Math.floor(i / 25)}-${String((i % 25) + 1).padStart(2, '0')}`, note: `Ứng L${i + 1} - CK` });
  await ins('payments', [...Array.from({ length: 44 }, (_, i) => pay(a!, s1!, i, 1_000_000)), pay(b!, s1!, 44, 25_000_000), pay(c!, s1!, 45, 5_000_000), pay(a!, s2!, 3, 10_000_000)]);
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
const pageCount = (pdf: Buffer) => pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)?.length ?? 0;

test('máy tính: số đúng, tích / bỏ tích, Excel, PDF', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, 1440, 900);
  await page.goto('/quyet-toan/thau-phu');
  await page.getByPlaceholder('Tìm thầu phụ…').fill('E2E QTTP');
  await expect(page.getByTestId('tp-table').locator('tbody tr')).toHaveCount(2);
  await page.screenshot({ path: `${SHOTS}/qt-thau-phu-ds-1440.png` });

  // In 2 người: mỗi người bắt đầu ở tờ mới
  await expect(page.getByTestId('tp-print')).toContainText('2 người');
  const sheets = await page.locator('.qt-print [data-testid="qt-page"]').count();
  expect(pageCount(await page.pdf({ path: `${SHOTS}/qt-thau-phu-2-nguoi.pdf`, preferCSSPageSize: true, printBackground: true }))).toBe(sheets);

  await page.getByTestId('tp-table').getByText(TP1).click();
  const paper = page.locator('main').getByTestId('qt-paper');
  // Nhà C đang làm: tách riêng. 54.900.000 + 21.148.000 − 44.000.000 − 25.000.000
  await expect(paper.locator('[data-sum="work"]').last()).toContainText('76.048.000');
  await expect(paper.locator('[data-sum="paid"]').last()).toContainText('69.000.000');
  await expect(paper.locator('[data-sum="remaining"]').last()).toContainText('7.048.000');
  await expect(paper.locator('[data-sum="openPaid"]').last()).toContainText('5.000.000');
  await expect(paper).toContainText('Bảy triệu không trăm bốn mươi tám nghìn đồng');
  await expect(page.getByTestId('tp-warnings')).toContainText('3.852.000');
  const pages = page.locator('main').getByTestId('qt-page');
  expect(await pages.evaluateAll((els) => els.every((e) => e.scrollHeight <= e.clientHeight && Array.from(e.querySelectorAll('td.r')).every((t) => t.scrollWidth <= t.clientWidth + 1)))).toBe(true);
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/qt-thau-phu-to-1440.png`, fullPage: true });

  const box = page.getByTestId('tp-contracts').getByRole('checkbox', { name: /Nhà C đang làm/ });
  await expect(box).not.toBeChecked();
  await box.check();
  await expect(paper.locator('[data-sum="remaining"]').last()).toContainText('52.048.000');
  await page.reload();
  await expect(box).toBeChecked(); // nhớ trên máy
  await box.uncheck();

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('tp-excel').click()]);
  expect(file.suggestedFilename()).toBe(`QUYET TOAN THAU PHU ${Y} - E2E QTTP SON.xlsx`);
  await file.saveAs(`${SHOTS}/qt-thau-phu.xlsx`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(`${SHOTS}/qt-thau-phu.xlsx`);
  expect(wb.worksheets.map((s) => s.name)).toEqual([TP1]);
  expect(pageCount(await page.pdf({ path: `${SHOTS}/qt-thau-phu.pdf`, preferCSSPageSize: true, printBackground: true }))).toBe(await pages.count());
  expect(errors).toEqual([]);
});

test('điện thoại: danh sách thẻ, mở tờ, không kéo ngang trang', async ({ page }) => {
  await open(page, 390, 844);
  await page.goto('/quyet-toan/thau-phu');
  await page.getByPlaceholder('Tìm thầu phụ…').fill('E2E QTTP');
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/qt-thau-phu-ds-390.png` });
  await page.getByText(TP1).first().click();
  await expect(page.getByTestId('tp-contracts')).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/qt-thau-phu-to-390.png` });
});

test('quyền: kế toán xem được, chỉ xem thì bị chặn', async ({ page }) => {
  await open(page, 1440, 900, 'e2e.kt');
  await page.goto('/quyet-toan/thau-phu');
  await expect(page.getByTestId('tp-table')).toContainText(TP1);
  await page.context().clearCookies();
  await page.evaluate(() => localStorage.clear());
  await open(page, 1440, 900, 'e2e.cx');
  await page.goto('/quyet-toan/thau-phu');
  await expect(page.getByTestId('tp-table')).toHaveCount(0);
});
