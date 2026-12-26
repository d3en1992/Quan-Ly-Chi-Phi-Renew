// GĐ105: chọn năm cũ / nhiều năm → ô Trạng thái tự về "Tất cả"; tab Thiết bị mờ đi khi không có năm hiện tại; Thiết bị chia 2 bảng trên máy tính.
import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from './accounts';

const YEAR = new Date().getFullYear();
const SHOTS = 'anh-chup/GD105';
async function login(page: Page) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill('e2e.admin');
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.locator('main')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Chọn năm' })).toBeVisible();
}
/** Bật / tắt từng năm trên ô chọn năm */
async function toggleYears(page: Page, ...years: number[]) {
  await page.getByRole('button', { name: 'Chọn năm' }).click();
  for (const y of years) await page.getByRole('menuitemcheckbox', { name: String(y), exact: true }).click();
  await page.keyboard.press('Escape');
}

test('Ô Trạng thái tự về "Tất cả" khi chọn nhiều năm hoặc năm cũ', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  for (const [path, base, other] of [['/cong-trinh', 'live', 'closed'], ['/thau-phu/hop-dong', 'debt', 'done'], ['/thau-phu/ncc', 'debt', 'done']] as const) {
    await page.goto(path);
    const status = page.getByLabel('Trạng thái');
    await expect(status, path).toHaveValue(base);
    await toggleYears(page, YEAR - 1); // hai năm
    await expect(status, path).toHaveValue('');
    await status.selectOption(other); // tự chọn thì giữ
    await expect(status, path).toHaveValue(other);
    await toggleYears(page, YEAR); // chỉ còn năm cũ
    await expect(status, path).toHaveValue('');
    await toggleYears(page, YEAR, YEAR - 1); // về lại năm nay
    await expect(status, path).toHaveValue(base);
  }
});

test('Thiết bị: năm cũ thì mờ và không hiện danh sách; năm nay chia 2 bảng', async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/thiet-bi');
  const table = page.getByTestId('tb-table'), link = page.locator('[data-nav="thietbi"]');
  await expect(table.locator('table')).toHaveCount(2);
  await expect(table.locator('tr.gr').first()).toContainText(/\d+ loại thiết bị \([\d.,]+ món\)/);
  const total = await table.locator('tbody tr:not(.gr)').count();
  for (const w of [1920, 1440, 1280, 1024, 812, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    if (w >= 640) {
      await expect(table.locator('table')).toHaveCount(w >= 1280 ? 2 : 1);
      await expect(table.locator('tbody tr:not(.gr)')).toHaveCount(total);
    }
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}/thiet-bi-${w}.png` });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await toggleYears(page, YEAR - 1);
  await expect(table).toBeVisible(); // còn năm nay thì vẫn hiện
  await expect(link).not.toHaveAttribute('data-dimmed', /.*/);
  await toggleYears(page, YEAR);
  await expect(table).toHaveCount(0);
  await expect(page.getByTestId('tb-old-year')).toBeVisible();
  await expect(link).toHaveAttribute('data-dimmed', 'true');
  for (const w of [1440, 812, 390]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: `${SHOTS}/nam-cu-${w}.png` });
  }
  await page.getByRole('button', { name: `Xem năm ${YEAR}` }).click();
  await expect(page.getByTestId('tb-phone-sub')).toBeVisible();
});
