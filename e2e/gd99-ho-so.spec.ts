// Hồ sơ công trình: thêm / xem / tải / xóa / khôi phục tệp; quyền; số HĐ + bảo hành vào bảng quyết toán. Dữ liệu tự tạo, xong thì xóa.
import { expect, test, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import ExcelJS from 'exceljs';
import { mkdirSync } from 'node:fs';
import { COMPANY_ID, COMPANY_SLUG, localAdminClient, localSupabaseEnv } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const SHOTS = 'anh-chup/GD99';
mkdirSync(SHOTS, { recursive: true });
const admin = localAdminClient();
const NAME = 'E2E HS A Nhựt';
let pid = '';
async function cleanup() {
  const { data } = await admin.from('projects').select('id').like('name', 'E2E HS%');
  const ids = (data ?? []).map((p) => p.id);
  if (!ids.length) return;
  const { data: files } = await admin.from('project_files').select('storage_path').in('project_id', ids);
  if (files?.length) await admin.storage.from('documents').remove(files.map((f) => f.storage_path));
  for (const t of ['project_files', 'settlement_docs', 'main_contracts']) await admin.from(t).delete().in('project_id', ids);
  await admin.from('projects').delete().in('id', ids);
}
test.describe.configure({ mode: 'serial' });
test.beforeAll(async () => {
  await cleanup();
  const { data, error } = await admin.from('projects').insert({ company_id: COMPANY_ID, name: NAME, kind: 'new_build', status: 'active', owner_name: 'A Nhựt', created_year: new Date().getFullYear() }).select('id').single();
  expect(error).toBeNull();
  pid = data!.id;
});
test.afterAll(cleanup);
async function open(page: Page, w: number, h: number) {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill('e2e.admin');
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page).not.toHaveURL(/dang-nhap/);
}
const live = async () => (await admin.from('project_files').select('*').eq('project_id', pid).is('deleted_at', null)).data!;

test('thêm dự toán ở chi tiết công trình, xem Excel, tìm ở trang Hồ sơ, tải về', async ({ page }) => {
  const wb = new ExcelJS.Workbook(); wb.addWorksheet('BAN KL').addRow(['LẦU 1', 'm2', 36.4, 4_200_000]);
  await open(page, 1440, 900);
  await page.goto(`/cong-trinh/${pid}`);
  await page.getByTestId('open-files').click();
  await page.getByRole('button', { name: 'Thêm dự toán' }).click();
  await page.getByTestId('project-file-input').setInputFiles({ name: 'DU TOAN NHA A NHUT.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from(await wb.xlsx.writeBuffer() as ArrayBuffer) });
  await expect(page.getByTestId('project-file')).toHaveCount(1);
  expect((await live())[0]).toMatchObject({ kind: 'estimate', name: 'DU TOAN NHA A NHUT.xlsx' });
  await page.goto('/thu-lai/ho-so');
  await page.getByPlaceholder('Tìm công trình, tên tệp').fill('nha a nhut');
  await expect(page.getByTestId('hoso-list').getByText(NAME)).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/ho-so-1440.png` });
  await page.getByText('DU TOAN NHA A NHUT.xlsx').click();
  await expect(page.getByText('LẦU 1')).toBeVisible();
  await page.keyboard.press('Escape');
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /^Tải về DU TOAN/ }).click()]);
  expect(file.suggestedFilename()).toBe('DU TOAN NHA A NHUT.xlsx');
});

test('số hợp đồng, bảo hành tự vào bảng quyết toán; mở hồ sơ từ bảng', async ({ page }) => {
  await open(page, 1440, 900);
  await page.goto('/thu-lai/hop-dong');
  await page.getByTestId('hdc-add').click();
  const m = page.getByRole('dialog');
  await m.getByLabel('Công trình', { exact: true }).selectOption(pid);
  await m.getByLabel('Số hợp đồng').fill('03 - XDHT');
  await m.getByLabel('Ngày hợp đồng').fill('2026-07-25');
  await m.getByLabel('Giá trị HĐ chính').fill('728400000');
  await m.getByLabel('Giữ bảo hành').fill('20000000');
  await page.getByTestId('hdc-save').click();
  await expect(m).toHaveCount(0);
  await page.goto(`/quyet-toan/bang?moi=${pid}`);
  await page.getByTestId('doc-create').click();
  await expect(page.getByLabel('Căn cứ hợp đồng')).toHaveValue('Hợp đồng số 03 - XDHT ngày 25/07/2026');
  await expect(page.getByTestId('doc-total')).toHaveText('728.400.000');
  await expect(page.getByLabel('Giữ bảo hành')).toHaveValue('20.000.000');
  await page.getByTestId('doc-more').click();
  await page.getByRole('menuitem', { name: 'Xem hợp đồng, dự toán' }).click();
  await expect(page.getByTestId('project-file')).toHaveCount(1);
});

test('điện thoại; xóa → Thùng rác → khôi phục; kế toán không đọc được', async ({ page }) => {
  await open(page, 390, 844);
  await page.goto('/thu-lai/ho-so');
  await page.getByPlaceholder('Tìm công trình, tệp').fill('E2E HS');
  await expect(page.getByTestId('project-file')).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ path: `${SHOTS}/ho-so-390.png` });
  await page.getByRole('button', { name: /^Thao tác DU TOAN/ }).click();
  await page.getByRole('menuitem', { name: 'Xóa' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Xóa', exact: true }).click();
  await expect.poll(async () => (await live()).length).toBe(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/cai-dat/thung-rac');
  await page.getByRole('row', { name: new RegExp(NAME) }).filter({ hasText: 'Hồ sơ công trình' }).getByRole('button', { name: /Khôi phục/ }).click();
  await expect.poll(async () => (await live()).length).toBe(1);
  const env = localSupabaseEnv();
  const kt = createClient(env.url, env.anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  expect((await kt.auth.signInWithPassword({ email: `e2e.kt@${COMPANY_SLUG}.qlcp`, password: E2E_PASSWORD })).error).toBeNull();
  expect((await kt.from('project_files').select('id')).data).toEqual([]);
  expect((await kt.storage.from('documents').createSignedUrl((await live())[0]!.storage_path, 60)).error).not.toBeNull();
  expect((await kt.from('project_files').insert({ project_id: pid, kind: 'estimate', name: 'x', storage_path: 'x' })).error?.code).toBe('42501');
});
