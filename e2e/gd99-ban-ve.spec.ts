// Tab Tối Ưu Bản Vẽ: gửi file thật → máy chủ bản vẽ làm → tải DWG, xem ảnh; hủy việc chờ; file sai; chặn quyền.
// Cần máy chủ bản vẽ chạy trên máy (Docker, xem cad-automation\...\dong-goi\README.md) + `npx supabase functions serve --env-file <DRAWING_API_URL, DRAWING_API_KEY>`
// và biến BAN_VE_MAU = thư mục có phac.dwg, bo.dwg, anh.webp, nuoc.dwg (bộ có cả mặt bằng kiến trúc, tờ thoát nước, tờ điện). Không có thì bỏ qua. Phần mặt tiền gọi Gemini thật (khoảng 4.000đ / lần).
import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { localAdminClient, localSupabaseEnv } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const DIR = process.env.BAN_VE_MAU ?? '';
const SHOTS = 'anh-chup/GD99';
mkdirSync(SHOTS, { recursive: true });
const admin = localAdminClient();
const cleanup = async () => { await admin.from('drawing_jobs').delete().like('title', 'E2E BV%'); };

test.skip(!DIR, 'Chưa đặt BAN_VE_MAU');
test.describe.configure({ mode: 'serial', timeout: 400_000 });
test.beforeAll(cleanup);
test.afterAll(cleanup);

async function open(page: Page, w: number, h: number, user = 'e2e.admin') {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill(user);
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}
const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
async function form(page: Page, step: string, title: string, files: Record<string, string>, feature = '01') {
  await page.goto('/ban-ve/chuc-nang');
  await page.locator(`[data-feature="${feature}"]`).click();
  await page.locator(`[data-step="${step}"]`).click();
  for (const [role, f] of Object.entries(files)) await page.getByTestId(`file-${role}`).locator('input').setInputFiles(f);
  await page.getByPlaceholder('VD: Nhà anh Sơn, Âu Cơ').fill(title);
}
const job = async (title: string) => (await admin.from('drawing_jobs').select('*').eq('title', title).single()).data!;

test('điện thoại: vẽ mặt tiền từ bản phác + ảnh 3D, xem ảnh, tải DWG', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await open(page, 390, 844);
  const title = 'E2E BV Nhà anh Nguyễn Ngọc Sơn';
  await form(page, 'mat-tien', title, { 'ban-ve': join(DIR, 'phac.dwg') });
  await expect(page.getByRole('button', { name: 'Chưa chọn Ảnh 3D mặt tiền' })).toBeDisabled();
  await page.getByTestId('file-anh').locator('input').setInputFiles(join(DIR, 'anh.webp'));
  await page.getByText('Phần nhô ra trước chỉ cao tầng trệt').click();
  await page.screenshot({ path: `${SHOTS}/ban-ve-gui-390.png` });
  await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
  await expect(page).toHaveURL(/ban-ve\/viec/, { timeout: 30_000 });
  const card = page.locator('[data-mobile-card]', { hasText: title });
  await expect(card).toContainText('Đang làm', { timeout: 60_000 });
  await page.screenshot({ path: `${SHOTS}/ban-ve-dang-lam-390.png` });
  await expect(card).toContainText('Xong', { timeout: 300_000 });
  await card.click();
  const dl = page.getByTestId('download-dwg');
  await expect(dl).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('img', { name: 'Tờ KT-08' })).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/ban-ve-xong-390.png` });
  const [d] = await Promise.all([page.waitForEvent('download'), dl.click()]);
  const b = readFileSync((await d.path())!);
  expect(b.subarray(0, 6).toString()).toBe('AC1021'); // DWG 2007
  await page.getByRole('img', { name: 'Tờ KT-08' }).click();
  await expect(page.getByTestId('image-zoom')).toBeVisible();
  const j = await job(title);
  expect(Number(j.gemini_usd)).toBeGreaterThan(0);
  expect(j.output_files.length).toBe(9);
  expect(errors).toEqual([]);
});

test('máy tính: chuẩn hóa, hủy việc đang chờ', async ({ page }) => {
  await open(page, 1440, 900);
  await form(page, 'chuan-hoa', 'E2E BV bộ kết cấu', { 'ban-ve': join(DIR, 'bo.dwg') });
  await page.getByText('Dùng AI soát số tờ').click();
  await page.screenshot({ path: `${SHOTS}/ban-ve-gui-1440.png` });
  await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
  await expect(page).toHaveURL(/ban-ve\/viec/, { timeout: 30_000 });
  await form(page, 'chuan-hoa', 'E2E BV hủy', { 'ban-ve': join(DIR, 'bo.dwg') });
  await page.getByText('Dùng AI soát số tờ').click();
  await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
  const second = page.locator('tr', { hasText: 'E2E BV hủy' });
  await second.getByRole('button', { name: 'Hủy', exact: true }).click();
  await page.getByRole('button', { name: 'Hủy việc', exact: true }).click();
  await expect(second).toContainText('Đã hủy', { timeout: 20_000 });
  const first = page.locator('tr', { hasText: 'E2E BV bộ kết cấu' });
  await expect(first).toContainText('Xong', { timeout: 240_000 });
  await first.click();
  await expect(page.getByTestId('download-dwg')).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Máy ghi chú, cần người xem')).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/ban-ve-xong-1440.png` });
  expect((await job('E2E BV hủy')).status).toBe('canceled');
});

for (const [step, label, w, h] of [['nuoc-tu-dong', 'Tự tạo bản vẽ nước', 390, 844], ['nuoc-chi-tiet', 'Vẽ chi tiết theo ống đã bố trí', 1440, 900]] as const) {
  test(`cấp thoát nước: ${label} (${w}px)`, async ({ page }) => {
    await open(page, w, h);
    const title = `E2E BV ${step}`;
    await form(page, step, title, { 'ban-ve': join(DIR, 'nuoc.dwg') }, '05');
    await page.screenshot({ path: `${SHOTS}/nuoc-gui-${w}.png` });
    await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
    await expect(page).toHaveURL(/ban-ve\/viec/, { timeout: 30_000 });
    const row = page.locator(w < 640 ? '[data-mobile-card]' : 'tr', { hasText: title });
    await expect(row).toContainText('Xong', { timeout: 300_000 });
    await row.click();
    const dl = page.getByTestId('download-dwg');
    await expect(dl).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Máy ghi chú, cần người xem')).toBeVisible();
    await expect(page.getByRole('img', { name: 'Tờ N-01' })).toBeVisible();
    await noSideScroll(page);
    await page.screenshot({ path: `${SHOTS}/nuoc-xong-${w}.png` });
    const [d] = await Promise.all([page.waitForEvent('download'), dl.click()]);
    expect(readFileSync((await d.path())!).subarray(0, 6).toString()).toBe('AC1021');
    expect(await job(title)).toMatchObject({ feature: '05', step, status: 'done' });
  });
}

for (const [step, feature, label, w, h] of [['dien-tu-dong', '04', 'Tự tạo bản vẽ điện', 390, 844], ['dien-chi-tiet', '03', 'Vẽ chi tiết theo điện đã bố trí', 1440, 900]] as const) {
  test(`điện: ${label} (${w}px)`, async ({ page }) => {
    await open(page, w, h);
    const title = `E2E BV ${step}`;
    await form(page, step, title, { 'ban-ve': join(DIR, 'nuoc.dwg') }, feature);
    await page.getByRole('button', { name: 'Có', exact: true }).click();
    await noSideScroll(page);
    await page.screenshot({ path: `${SHOTS}/dien-gui-${w}.png` });
    await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
    await expect(page).toHaveURL(/ban-ve\/viec/, { timeout: 30_000 });
    const row = page.locator(w < 640 ? '[data-mobile-card]' : 'tr', { hasText: title });
    await expect(row).toContainText('Xong', { timeout: 380_000 });
    await row.click();
    const dl = page.getByTestId('download-dwg');
    await expect(dl).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('img', { name: 'Tờ D-01' })).toBeVisible();
    await noSideScroll(page);
    await page.screenshot({ path: `${SHOTS}/dien-xong-${w}.png` });
    const [d] = await Promise.all([page.waitForEvent('download'), dl.click()]);
    expect(readFileSync((await d.path())!).subarray(0, 6).toString()).toBe('AC1021');
    expect(await job(title)).toMatchObject({ feature, step, status: 'done', gemini_vnd: 0 });
  });
}

test('bản vẽ cửa: tự tạo từ bản kiến trúc (390px)', async ({ page }) => {
  await open(page, 390, 844);
  const title = 'E2E BV cua-tu-dong';
  await form(page, 'cua-tu-dong', title, { 'ban-ve': join(DIR, 'nuoc.dwg') }, '02');
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/cua-gui-390.png` });
  await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
  await expect(page).toHaveURL(/ban-ve\/viec/, { timeout: 30_000 });
  const row = page.locator('[data-mobile-card]', { hasText: title });
  await expect(row).toContainText('Xong', { timeout: 300_000 });
  await row.click();
  const dl = page.getByTestId('download-dwg');
  await expect(dl).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('img', { name: 'Tờ KT-09' })).toBeVisible();
  await noSideScroll(page);
  await page.screenshot({ path: `${SHOTS}/cua-xong-390.png` });
  const [d] = await Promise.all([page.waitForEvent('download'), dl.click()]);
  expect(readFileSync((await d.path())!).subarray(0, 6).toString()).toBe('AC1021');
  expect(await job(title)).toMatchObject({ feature: '02', step: 'cua-tu-dong', status: 'done', gemini_vnd: 0 });
});

test('file sai đuôi, file giả: báo rõ, không để việc treo', async ({ page }) => {
  await open(page, 768, 1024);
  const fake = (name: string) => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from('khong phai ban ve') });
  await page.goto('/ban-ve/chuc-nang');
  await page.locator('[data-feature="01"]').click();
  const pick = page.getByTestId('file-ban-ve');
  await pick.locator('input').setInputFiles(fake('nha.pdf'));
  await expect(pick).toContainText('Cần file .dwg');
  await expect(page.getByRole('button', { name: 'Gửi cho máy làm' })).toBeDisabled();
  await pick.locator('input').setInputFiles(fake('nha.dwg'));
  await page.getByPlaceholder('VD: Nhà anh Sơn, Âu Cơ').fill('E2E BV giả');
  await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
  await expect(page.getByText('File này không phải DWG thật')).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await job('E2E BV giả')).status).toBe('canceled');
});

test('người không có quyền không gọi được máy chủ, khách lạ cũng không', async () => {
  const { url, anonKey } = localSupabaseEnv();
  const c = createClient(url, anonKey, { auth: { persistSession: false } });
  const call = async () => {
    const { error } = await c.functions.invoke('drawing-jobs', { body: { action: 'create', feature: '01', step: 'chuan-hoa', files: { 'ban-ve': 'a.dwg' } } });
    return (error as unknown as { context: Response }).context.status;
  };
  expect(await call()).toBe(401);
  expect((await c.auth.signInWithPassword({ email: 'e2e.cx@nguyenhuu.qlcp', password: E2E_PASSWORD })).error).toBeNull();
  expect(await call()).toBe(403);
});

// cần thêm trong BAN_VE_MAU: ket-cau.dwg (bản kết cấu cùng nhà với nuoc.dwg), kien-truc.dwg (bộ kiến trúc CHƯA có mặt bằng chiếu sáng)
for (const [step, w, h, kc] of [['tran-theo-den', 390, 844, true], ['tran-tu-dong', 1440, 900, false]] as const) {
  test(`trần la phông: ${step} (${w}px)`, async ({ page }) => {
    await open(page, w, h);
    const title = `E2E BV ${step}`;
    await form(page, step, title, { 'ban-ve': join(DIR, kc ? 'nuoc.dwg' : 'kien-truc.dwg'), ...(kc ? { 'ket-cau': join(DIR, 'ket-cau.dwg') } : {}) }, '06');
    await noSideScroll(page);
    await page.screenshot({ path: `${SHOTS}/tran-gui-${w}.png` });
    await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
    await expect(page).toHaveURL(/ban-ve\/viec/, { timeout: 30_000 });
    const row = page.locator(w < 640 ? '[data-mobile-card]' : 'tr', { hasText: title });
    await expect(row).toContainText('Xong', { timeout: 390_000 });
    await row.click();
    await expect(page.getByTestId('download-dwg')).toHaveCount(kc ? 1 : 2, { timeout: 20_000 }); // tự tạo đèn: kèm bộ điện
    await expect(page.getByRole('img', { name: 'Tờ TR-01' })).toBeVisible();
    await noSideScroll(page);
    await page.screenshot({ path: `${SHOTS}/tran-xong-${w}.png` });
    expect(await job(title)).toMatchObject({ feature: '06', step, status: 'done', gemini_vnd: 0 });
  });
}

for (const [w, h, kc] of [[820, 1180, true], [1440, 900, false]] as const) {
  test(`ốp lát gạch: gach-tu-dong ${kc ? 'kèm kết cấu' : 'chỉ kiến trúc'} (${w}px)`, async ({ page }) => {
    await open(page, w, h);
    const title = `E2E BV gạch ${w}`;
    await form(page, 'gach-tu-dong', title, { 'ban-ve': join(DIR, kc ? 'nuoc.dwg' : 'kien-truc.dwg'), ...(kc ? { 'ket-cau': join(DIR, 'ket-cau.dwg') } : {}) }, '07');
    await noSideScroll(page);
    await page.screenshot({ path: `${SHOTS}/gach-gui-${w}.png` });
    await page.getByRole('button', { name: 'Gửi cho máy làm' }).click();
    await expect(page).toHaveURL(/ban-ve\/viec/, { timeout: 30_000 });
    const row = page.locator('tr', { hasText: title });
    await expect(row).toContainText('Xong', { timeout: 390_000 });
    await row.click();
    await expect(page.getByTestId('download-dwg')).toHaveCount(1, { timeout: 20_000 });
    await expect(page.getByRole('img', { name: 'Tờ LG-01' })).toBeVisible();
    await noSideScroll(page);
    await page.screenshot({ path: `${SHOTS}/gach-xong-${w}.png` });
    expect(await job(title)).toMatchObject({ feature: '07', step: 'gach-tu-dong', status: 'done', gemini_vnd: 0 });
  });
}
