// GĐ99 — Danh Bạ › Cửa hàng: thêm, sửa, xóa vào Thùng Rác, khôi phục (lỗi thiếu cột deleted_by, sửa ở migration 000026).
import { expect, test } from '@playwright/test';
import { localAdminClient } from '../scripts/local-supabase.mjs';
import { E2E_PASSWORD } from './accounts';

const admin = localAdminClient();
const NAME = `E2E GD99 Cửa hàng ${Date.now() % 100_000}`;
const cleanup = async () => { await admin.from('shops').delete().like('name', 'E2E GD99%'); };
test.beforeAll(cleanup);
test.afterAll(cleanup);

test('Cửa hàng: thêm → sửa → xóa → thấy trong Thùng Rác → khôi phục', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill('e2e.admin');
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('[data-layout]').first().waitFor();

  const openShops = async () => { await page.goto('/danh-ba'); await page.getByRole('tab', { name: /cửa hàng/i }).click(); };
  const card = page.getByTestId('shop-card').filter({ hasText: NAME });
  await openShops();
  await page.getByRole('button', { name: 'Thêm cửa hàng' }).click();
  await page.getByLabel('Tên cửa hàng', { exact: true }).fill(NAME);
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByText('Đã thêm cửa hàng')).toBeVisible();

  await card.click();
  await page.getByRole('button', { name: 'Sửa', exact: true }).click();
  await page.getByLabel('SĐT cửa hàng').fill('0900000099');
  await page.getByRole('button', { name: 'Lưu', exact: true }).click();
  await expect(page.getByText('Đã cập nhật cửa hàng')).toBeVisible();
  await expect(card).toContainText('0900000099');

  await card.click();
  await page.getByRole('button', { name: 'Xóa', exact: true }).click();
  await page.getByRole('button', { name: 'Xóa', exact: true }).last().click();
  await expect(page.getByText(`Đã xóa: ${NAME}`)).toBeVisible();
  await expect(card).toHaveCount(0);
  const { data } = await admin.from('shops').select('deleted_at,deleted_by').eq('name', NAME).single();
  expect(data?.deleted_at).toBeTruthy();
  expect(data?.deleted_by).toBeTruthy();

  await page.goto('/thung-rac');
  await page.getByRole('tab', { name: /KHÁC/ }).click();
  await page.getByPlaceholder(/Tìm nội dung/).fill(NAME);
  await page.getByTestId('trash-table').locator('tbody tr', { hasText: NAME }).getByTestId('trash-restore').click();
  await expect(page.getByText(/Đã khôi phục/)).toBeVisible();
  await openShops();
  await expect(card).toBeVisible();
});
