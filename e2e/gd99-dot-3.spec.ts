// GĐ99 Đợt 3 (25/12/2026) — giao diện: form HĐ thầu phụ trong bảng trượt, công nợ NCC theo công trình, báo mạng thật, hướng dẫn AI cất sau nút.
import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from './accounts';

async function login(page: Page, username = 'e2e.admin') {
  await page.goto('/dang-nhap');
  await page.evaluate(() => localStorage.clear());
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill(username);
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('[data-layout]').first().waitFor();
}
const noSideScroll = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
const money = async (page: Page, id: string) => Number((await page.getByTestId(id).innerText()).replace(/[^\d-]/g, ''));

test('Thầu phụ: mở trang thấy nợ ngay, form trong bảng trượt, lỡ đóng không mất chữ đang gõ', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/thau-phu/hop-dong');
  await expect(page.getByTestId('hdtp-table')).toBeVisible();
  await expect(page.getByLabel('Giá trị hợp đồng')).toHaveCount(0);
  // Nút Trả tiền ở dòng đầu nằm trọn trong màn, không phải kéo ngang
  const box = (await page.getByTestId('hdtp-row-pay').first().boundingBox())!;
  expect(box.x + box.width).toBeLessThanOrEqual(1440);
  await page.getByTestId('hdtp-add').click();
  await page.getByLabel('Nội dung hợp đồng').fill('đang gõ dở');
  await page.getByRole('dialog').getByRole('button', { name: 'Đóng' }).click();
  await page.getByTestId('hdtp-add').click();
  await expect(page.getByLabel('Nội dung hợp đồng')).toHaveValue('đang gõ dở');
});

test('NCC: lọc 1 công trình thì số chỉ tính công trình đó', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/thau-phu/ncc');
  await page.getByLabel('Trạng thái').selectOption('');
  const all = await money(page, 'ncc-debt-total');
  const select = page.getByLabel('Công trình', { exact: true });
  const ids = await select.locator('option').evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value).filter(Boolean));
  let smaller = 0;
  for (const id of ids.slice(0, 6)) {
    await select.selectOption(id);
    await expect(page.getByTestId('ncc-project-note')).toBeVisible();
    if ((await money(page, 'ncc-debt-total')) < all) smaller++;
  }
  expect(smaller).toBeGreaterThan(0);
});

test('Mất mạng thì báo đỏ ở cả máy tính và điện thoại, có mạng lại thì hết', async ({ page, context }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await expect(page.getByTestId('conn-state')).toHaveAttribute('data-state', 'online', { timeout: 15_000 });
  await context.setOffline(true);
  await expect(page.getByTestId('conn-state')).toHaveText('Mất mạng');
  await expect(page.getByTestId('offline-banner')).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByTestId('offline-banner')).toBeVisible();
  await noSideScroll(page);
  await context.setOffline(false);
  await expect(page.getByTestId('offline-banner')).toHaveCount(0);
});

for (const width of [1440, 820, 390]) {
  test(`Trợ lý AI ${width}px: hướng dẫn cất sau nút, bấm mẫu thì điền lời nhắn`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await login(page);
    await page.goto('/tro-ly-ai');
    await expect(page.getByTestId('capture-form')).toBeVisible();
    await expect(page.getByTestId('ai-guide')).toHaveCount(0);
    await page.getByTestId('ai-help').click();
    await expect(page.getByTestId('ai-guide')).toBeInViewport();
    await page.getByTestId('ai-guide').getByRole('button').first().click();
    await expect(page.getByLabel('Ghi chú cho AI')).not.toHaveValue('');
    await noSideScroll(page);
  });
}
