// Quyết Toán › Bảng quyết toán: lập từ chi phí → sửa → tự lưu → tải Excel → nhân bản → xóa → khôi phục; quyền; 2 máy cùng sửa; điện thoại.
// Dữ liệu tự tạo (giống nhà anh Phượng: 53,5 công thợ, 31,5 công phụ), xong thì xóa.
import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';
import { COMPANY_ID, COMPANY_SLUG, localAdminClient, localSupabaseEnv } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const SHOTS = 'anh-chup/GD99';
mkdirSync(SHOTS, { recursive: true });
const admin = localAdminClient();
const NAME = 'E2E QT Anh Phượng';
let pid = '';

async function cleanup() {
  const { data } = await admin.from('projects').select('id').like('name', 'E2E QT%');
  const ids = (data ?? []).map((p) => p.id);
  if (ids.length) {
    const { data: ws } = await admin.from('timesheet_weeks').select('id').in('project_id', ids);
    await admin.from('settlement_docs').delete().in('project_id', ids);
    await admin.from('timesheet_lines').delete().in('week_id', (ws ?? []).map((w) => w.id));
    for (const t of ['timesheet_weeks', 'expenses', 'settlements', 'receipts']) await admin.from(t).delete().in('project_id', ids);
    await admin.from('projects').delete().in('id', ids);
  }
  await admin.from('workers').delete().like('name', 'E2E QT%');
}
const ins = async (t: string, rows: object | object[]) => { const { data, error } = await admin.from(t).insert(rows).select('id'); expect(error, t).toBeNull(); return data!.map((x: { id: string }) => x.id); };

test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  await cleanup();
  const c = { company_id: COMPANY_ID };
  [pid] = await ins('projects', { ...c, name: NAME, kind: 'renovation', status: 'active', owner_name: 'Anh Phượng', address: '80/8 Phan Đình Phùng', scope_note: 'Cải tạo sân', created_year: new Date().getFullYear() }) as [string];
  const [tho, phu] = await ins('workers', [{ ...c, name: 'E2E QT THỢ', role: 'T' }, { ...c, name: 'E2E QT PHỤ', role: 'P' }]);
  const [w] = await ins('timesheet_weeks', { ...c, project_id: pid, week_start: '2026-11-08' });
  await ins('timesheet_lines', [{ ...c, week_id: w, worker_id: tho, day_units: [53.5, 0, 0, 0, 0, 0, 0], daily_wage: 620_000, retail_purchase: 990_000 }, { ...c, week_id: w, worker_id: phu, day_units: [31.5, 0, 0, 0, 0, 0, 0], daily_wage: 450_000, retail_purchase: 0 }]);
  const { data: types } = await admin.from('catalog_items').select('id,name').eq('kind', 'expense_type').in('name', ['Vật Liệu Xây Dựng', 'Hóa Đơn Lẻ', 'Vận Chuyển']);
  const type = (n: string) => types!.find((x) => x.name === n)!.id;
  const day = `${new Date().getFullYear()}-11-20`;
  await ins('expenses', [['Vật Liệu Xây Dựng', 13_605_000], ['Hóa Đơn Lẻ', 8_630_000], ['Vận Chuyển', 300_000]].map(([n, amount]) => ({ ...c, project_id: pid, date: day, expense_type_id: type(n as string), amount, description: `E2E ${n}` })));
  await ins('receipts', { ...c, project_id: pid, date: day, amount: 40_000_000, kind: 'advance' });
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
const saved = (page: Page) => expect(page.getByTestId('doc-save-state')).toHaveText('Đã lưu', { timeout: 10_000 });
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
const docs = async () => (await admin.from('settlement_docs').select('*').eq('project_id', pid).is('deleted_at', null).order('created_at')).data!;

test('máy tính: lập từ chi tiết công trình, sửa 2 xe → 79.000.000, tải Excel, in', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page, 1440, 900);
  await page.goto(`/cong-trinh/${pid}`);
  await page.getByRole('button', { name: 'Lập quyết toán' }).click();
  await expect(page.getByTestId('new-total')).toHaveText('78.500.000');
  await expect(page.getByText(/chưa được chia chi phí chung/)).toBeVisible(); // CT thử không có ngày bắt đầu
  await page.getByTestId('doc-create').click();
  await expect(page.getByTestId('doc-total')).toHaveText('78.500.000');
  await expect(page.getByLabel('Số', { exact: true })).toHaveValue(/^\d\d\/\d{4}-QTSC\/NH$/);
  await expect(page.getByTestId('doc-up').getByText('Hệ số')).toHaveCount(0);
  await expect(page.getByTestId('amt-labor:tho')).toHaveText('37.450.000');
  await page.getByLabel('Nội dung 2', { exact: true }).fill('Nhân công thợ hồ, thợ sơn');
  // Nội dung dài: tự xuống hàng, dòng cao lên, thấy hết chữ; xóa bớt thì thấp lại
  const cell = page.getByLabel('Nội dung 3', { exact: true });
  const high = async () => (await cell.boundingBox())!.height;
  const low = await high();
  await cell.fill('Nhân công phụ hồ, dọn dẹp, vận chuyển vật tư lên lầu, che chắn bụi, đục và sửa lại gờ trang trí, trám trét hoàn thiện các vị trí đục phá, bàn giao mặt bằng sạch sẽ cho chủ nhà mỗi ngày');
  await expect.poll(high).toBeGreaterThan(low + 15);
  expect(await cell.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${SHOTS}/bang-qt-xuong-hang.png`, fullPage: true });
  await cell.press('Enter');
  await expect(page.getByLabel('Nội dung 4', { exact: true })).toBeFocused();
  await cell.fill('Nhân công phụ hồ');
  await expect.poll(high).toBe(low);
  const trip = page.locator('tr[data-line^="type:"]', { hasText: 'Vận chuyển coppha, máy thi công' });
  await trip.locator('input[data-c="2"]').fill('2');
  await expect(page.getByTestId('doc-total')).toHaveText('79.000.000');
  await expect(page.getByTestId('doc-remaining')).toHaveText('39.000.000');
  await saved(page);
  expect((await docs())[0]).toMatchObject({ kind: 'repair', total_amount: 79_000_000, advance_amount: 40_000_000 });
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/bang-qt-1440.png`, fullPage: true });

  const [file] = await Promise.all([page.waitForEvent('download'), page.getByTestId('doc-excel').click()]);
  expect(file.suggestedFilename()).toMatch(/^QUYET TOAN - ANH PHUONG - .*\.xlsx$/);
  await file.saveAs(`${SHOTS}/bang-qt.xlsx`);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(`${SHOTS}/bang-qt.xlsx`);
  expect(wb.worksheets.map((s) => s.state)).toEqual(['visible']);

  await page.getByRole('button', { name: 'Xem tờ gửi khách' }).click();
  const paper = page.locator('main').getByTestId('qt-paper');
  await expect(paper).toContainText('Ba mươi chín triệu đồng chẵn');
  await expect(paper).not.toContainText(/giá gốc|hệ số|nội bộ/i);
  await page.screenshot({ path: `${SHOTS}/bang-qt-to.png` });
  await page.pdf({ path: `${SHOTS}/bang-qt.pdf`, preferCSSPageSize: true, printBackground: true });
  expect(errors).toEqual([]);
});

test('lấy lại số từ chi phí: dòng sửa tay không tích sẵn; nhân bản, khóa, ghi sổ, xóa, khôi phục', async ({ page }) => {
  await open(page, 1440, 900);
  await page.goto('/quyet-toan/bang');
  await page.getByTestId('doc-list').getByText(NAME).click();
  await page.getByTestId('doc-more').click();
  await page.getByRole('menuitem', { name: 'Lấy lại số từ chi phí' }).click();
  const box = page.getByRole('dialog');
  await expect(box.getByRole('checkbox', { name: /Vận chuyển/ })).not.toBeChecked();
  await box.getByRole('button', { name: 'Hủy' }).click();

  await page.getByTestId('doc-more').click();
  await page.getByRole('menuitem', { name: 'Nhân bản' }).click();
  await expect.poll(async () => (await docs()).length).toBe(2);
  await expect(page.getByLabel('Số', { exact: true })).toHaveValue(/-QTSC\/NH$/);
  await page.getByLabel('Ngày', { exact: true }).fill('2027-03-09');
  await expect(page.getByLabel('Số', { exact: true })).toHaveValue('03/2027-QTSC/NH');
  await page.getByTestId('doc-more').click();
  await page.getByRole('menuitem', { name: /Đánh dấu đã gửi/ }).click();
  await saved(page);
  await expect(page.getByLabel('Khách đã ứng')).toBeDisabled();

  await page.getByTestId('doc-more').click();
  await page.getByRole('menuitem', { name: /Ghi vào sổ/ }).click();
  await expect(page).toHaveURL(/quyet-toan\/so$/);
  await expect(page.getByLabel('Số tiền quyết toán')).toHaveValue('79.000.000');
  await expect(page.getByTestId('qt-after')).toHaveText('79.000.000');
  expect((await admin.from('settlements').select('id').eq('project_id', pid)).data).toEqual([]); // chưa tự ghi

  await page.goBack();
  await page.getByTestId('doc-more').click();
  await page.getByRole('menuitem', { name: 'Xóa' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa' }).click();
  await expect.poll(async () => (await docs()).length).toBe(1);
  await page.goto('/cai-dat/thung-rac');
  const row = page.getByRole('row', { name: new RegExp(NAME) }).filter({ hasText: 'Bảng quyết toán gửi khách' });
  await row.getByRole('button', { name: /Khôi phục/ }).click();
  await expect.poll(async () => (await docs()).length).toBe(2);

  // Cột "Sổ quyết toán": chưa ghi → khớp → lệch
  const ledger = page.getByTestId('doc-list').getByRole('row', { name: new RegExp(NAME) }).first().getByTestId('doc-ledger');
  const total = Number((await docs())[0]!.total_amount);
  await page.goto('/quyet-toan/bang');
  await expect(ledger).toHaveText('Chưa ghi sổ');
  const { data: st, error } = await admin.from('settlements').insert({ company_id: COMPANY_ID, project_id: pid, date: '2027-03-10', kind: 'replace', amount: total, note: 'E2E' }).select('id').single();
  expect(error).toBeNull();
  await page.reload();
  await expect(page.getByTestId('doc-ledger').filter({ hasText: 'Khớp sổ' }).first()).toBeVisible();
  await admin.from('settlements').update({ amount: total - 1_000_000 }).eq('id', st!.id);
  await page.reload();
  await expect(page.getByTestId('doc-ledger').filter({ hasText: 'Lệch +1.000.000' }).first()).toBeVisible();
  await admin.from('settlements').delete().eq('id', st!.id);
});

test('in / PDF: chia tờ A4, ô ký đi cùng 2 nhóm cuối, không chữ đầu / chân trang của trình duyệt', async ({ page }) => {
  const g = (name: string) => ({ id: name, type: 'group', name, unit: '', qty: 0, price: 0, note: '', base: null, key: '', edited: false });
  const i = (name: string, unit: string, qty: number, price: number, note = '') => ({ ...g(name), type: 'item', unit, qty, price, note });
  const up = [
    g('PHẦN THÔ'), i('Thay đổi WC lầu 2', 'tb', 1, 5e6), i('Thay đổi đổ thêm gờ bê tông lầu 2, đụt và sửa lại gờ trang trí mặt tiền, đụt và tô lại cạnh gờ cửa chính hông', 'tb', 1, 4e6), i('Nhân công khoan rút lõi bê tông thi công ống cầu lại WC', 'tb', 1, 3e6), i('Nhân công phát sinh lắp đặt thiết bị điện, máy rửa chén, các thiết bị điện phát sinh khác', 'tb', 1, 5e6), i('1 xe ba gát dọn rác bên hông do người dân bỏ nhờ', 'tb', 1, 9e5, 'HĐ đính kèm'),
    g('CHI PHÍ VẬT TƯ MUA GIÚP'), i('Bồn nằm 700L inox, Máy NLMT 130L', 'tb', 1, 10.4e6, 'HĐ đính kèm'), g('ỐP LÁT GẠCH'), i('Nhân công ốp lát gạch bậc và len cầu thang', 'Công', 18, 7e5), i('Vật tư keo + vữa làm cầu thang', 'tb', 1, 2e6)];
  const [id] = await ins('settlement_docs', { company_id: COMPANY_ID, project_id: pid, kind: 'contract', doc_no: '12/2026-QTCT/NH', date: '2026-12-23', contract_value: 728_400_000, advance_amount: 700_000_000, warranty_amount: 10_000_000, total_amount: 771_300_000, lines: { up, down: [] },
    header: { company: 'CTY TNHH XD - TM - DV NGUYỄN HỮU', title: 'BẢNG QUYẾT TOÁN CÔNG TRÌNH', owner: 'A NHỰT', address: '205/15A Thoại Ngọc Hầu, P Phú Thạnh, HCM', scope: '', basis: 'Hợp đồng số …… ngày 25/07/2026', place: 'TP HCM', rounding: { mode: 'none', value: 0 } } });
  await open(page, 1440, 900);
  await page.goto(`/quyet-toan/bang?doc=${id}`);
  await page.getByRole('button', { name: 'Xem tờ gửi khách' }).click();
  const sheets = page.locator('main').getByTestId('qt-page');
  await expect(sheets).toHaveCount(2);
  await expect(sheets.nth(0)).toContainText('PHẦN THÔ');
  await expect(sheets.nth(0)).not.toContainText('CHI PHÍ VẬT TƯ MUA GIÚP');
  for (const t of ['CHI PHÍ VẬT TƯ MUA GIÚP', 'ỐP LÁT GẠCH', 'TỔNG CỘNG', 'ĐẠI DIỆN CHỦ ĐẦU TƯ']) await expect(sheets.nth(1)).toContainText(t);
  // Nội dung nằm gọn trong tờ, viền phải không bị cắt
  expect(await sheets.evaluateAll((els) => els.every((e) => e.scrollHeight <= e.clientHeight && Array.from(e.querySelectorAll('table')).every((t) => t.getBoundingClientRect().right < e.getBoundingClientRect().right - 20)))).toBe(true);
  const pdf = await page.pdf({ path: `${SHOTS}/bang-qt-a-nhut.pdf`, preferCSSPageSize: true, displayHeaderFooter: true });
  expect(pdf.toString('latin1').match(/\/Type\s*\/Page\b/g)).toHaveLength(2);
  await page.emulateMedia({ media: 'print' });
  await page.setViewportSize({ width: 794, height: 2240 });
  await page.screenshot({ path: `${SHOTS}/bang-qt-a-nhut-in.png` });
  await admin.from('settlement_docs').delete().eq('id', id);
});

test('2 máy cùng sửa: máy sau được báo, không ghi đè', async ({ page }) => {
  await open(page, 1440, 900);
  const [d] = await docs();
  await page.goto(`/quyet-toan/bang?doc=${d.id}`);
  await page.getByLabel('Địa chỉ').fill('Đang gõ dở');
  await admin.from('settlement_docs').update({ header: { ...d.header, address: 'Máy khác sửa' } }).eq('id', d.id);
  await expect(page.getByTestId('doc-save-state')).toHaveText('Bản này đã đổi ở máy khác', { timeout: 10_000 });
  expect((await docs()).find((x) => x.id === d.id).header.address).toBe('Máy khác sửa');
  await page.getByRole('button', { name: /Tải bản mới/ }).click();
  await expect(page.getByLabel('Địa chỉ')).toHaveValue('Máy khác sửa');
});

test('có hợp đồng + phát sinh lập ở máy bảng; điện thoại 390 chỉ xem, không sửa được', async ({ page }) => {
  await open(page, 820, 1180);
  await page.goto(`/quyet-toan/bang?moi=${pid}`);
  await page.getByRole('button', { name: 'Hợp đồng + phát sinh' }).click();
  await page.getByTestId('doc-create').click();
  await page.getByLabel('Giá trị hợp đồng').fill('100000000');
  await page.getByRole('button', { name: 'Vật tư mua giúp' }).click();
  await page.getByRole('dialog').getByRole('checkbox', { name: /E2E Hóa Đơn Lẻ/ }).check();
  await page.getByTestId('pick-add').click();
  await expect(page.getByTestId('doc-total')).toHaveText('108.630.000');
  await saved(page);
  const count = (await docs()).length;

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('doc-save-state')).toHaveText('Chỉ xem');
  await expect(page.getByLabel('Giá trị hợp đồng')).toBeDisabled();
  await expect(page.getByRole('button', { name: 'Thêm dòng' })).toHaveCount(0);
  await page.getByTestId('doc-up').getByText('E2E Hóa Đơn Lẻ').click();
  await expect(page.getByRole('dialog').getByLabel('Khối lượng')).toBeDisabled();
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await page.getByTestId('doc-more').click();
  await expect(page.getByRole('menuitem', { name: 'Xem hợp đồng, dự toán' })).toBeVisible();
  for (const name of [/Nhân bản/, /Ghi vào sổ/, /Xóa/, /Đánh dấu/]) await expect(page.getByRole('menuitem', { name })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/bang-qt-390.png`, fullPage: true });
  // Link "Lập quyết toán" mở trên điện thoại: không ra ô lập mới
  await page.goto(`/quyet-toan/bang?moi=${pid}`);
  await expect(page.getByTestId('phone-view-only')).toBeVisible();
  await expect(page.getByTestId('doc-create')).toHaveCount(0);
  expect((await docs()).length).toBe(count);
});

test('quyền: Kế toán không thấy tab, không đọc / không thêm được', async ({ page }) => {
  const env = localSupabaseEnv();
  const kt = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await kt.auth.signInWithPassword({ email: `e2e.kt@${COMPANY_SLUG}.qlcp`, password: E2E_PASSWORD })).error).toBeNull();
  expect((await kt.from('settlement_docs').select('id')).data).toEqual([]);
  expect((await kt.from('settlement_docs').insert({ project_id: pid, kind: 'repair', date: '2026-12-23' })).error?.code).toBe('42501');
  await open(page, 1440, 900, 'e2e.kt');
  await page.goto('/quyet-toan/bang');
  await expect(page.getByTestId('doc-new')).toHaveCount(0);
  await expect(page.getByText(/không có quyền/i).first()).toBeVisible();
});
