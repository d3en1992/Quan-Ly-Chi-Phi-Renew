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

// ─────────── 3c. Điện thoại ───────────
test('Điện thoại, trang Thêm: thẻ tài khoản, Danh bạ + Thiết bị mở thẳng, mục khóa báo mở trên máy tính', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto('/them');
  await expect(page.getByTestId('phone-account')).toBeVisible();
  const keys = await page.locator('[data-more]').evaluateAll((els) => els.map((e) => e.getAttribute('data-more')));
  expect(keys).toEqual(['chiphi', 'thauphu', 'thulai', 'quyettoan_tab', 'danhba', 'thietbi']);
  for (const t of ['Đổi tên hiển thị', 'Đổi mật khẩu', 'Đổi sáng / tối', 'Đăng xuất']) await expect(page.getByTestId('phone-account').getByRole('button', { name: t })).toBeVisible();
  await expect(page.getByTestId('phone-locked')).toContainText('Tối Ưu Bản Vẽ');
  await page.locator('[data-more="thietbi"]').click();
  await expect(page).toHaveURL(/\/cai-dat\/thiet-bi$/);
  await expect(page.getByTestId('tb-phone-sub')).toBeVisible();
  await expect(page.getByTestId('tab-subs').getByRole('tab')).toHaveCount(2);
  for (const p of ['/ban-ve/chuc-nang', '/ke-hoach/ti-trong', '/ke-hoach/dinh-muc', '/cai-dat/danh-muc', '/cai-dat/tai-khoan', '/cai-dat/phan-quyen', '/cai-dat/xuat', '/cai-dat/thung-rac', '/ban-ve']) {
    await page.goto(p);
    await expect(page.locator('main').getByText(/: mở trên máy tính$/), p).toBeVisible();
    await noSideScroll(page);
  }
  // Mở rộng ra (máy gập, máy bảng) thì dùng được ngay
  await page.goto('/cai-dat/danh-muc');
  await page.setViewportSize({ width: 820, height: 1180 });
  await expect(page.getByText(/: mở trên máy tính$/)).toHaveCount(0);
});

test('Điện thoại: hợp đồng chính và sổ quyết toán chỉ xem', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto('/thu-lai/hop-dong');
  await expect(page.getByTestId('phone-view-only')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hợp đồng mới' })).toHaveCount(0);
  await page.locator('[data-mobile-card]').first().click();
  await expect(page.getByRole('dialog').getByLabel('Giá trị HĐ chính')).toBeDisabled();
  await expect(page.getByTestId('hdc-save')).toHaveCount(0);
  await page.goto('/quyet-toan/so');
  await expect(page.getByTestId('phone-view-only')).toBeVisible();
  await expect(page.getByTestId('qt-add')).toHaveCount(0);
  await page.locator('[data-mobile-card]').first().click();
  await expect(page.getByRole('dialog').getByLabel('Số tiền quyết toán')).toBeDisabled();
  await expect(page.getByTestId('qt-save')).toHaveCount(0);
  // Thu tiền vẫn nhập được
  await page.goto('/thu-lai/thu-tien');
  await expect(page.getByTestId('thu-add')).toBeVisible();
});

test('Điện thoại: tra cứu có 1 ô tìm + nút Lọc; lối tắt đầu trang, Quay lại về đúng Tổng quan', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page);
  await page.goto('/chi-phi/tra-cuu');
  await expect(page.getByLabel('Công trình', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Bộ lọc' }).click();
  await page.getByLabel('Thanh toán').selectOption('credit');
  await expect(page.getByRole('button', { name: 'Bộ lọc' })).toContainText('Lọc (1)');
  await noSideScroll(page);
  await page.goto('/tong-quan');
  await expect(page.getByTestId('home-shortcuts').getByRole('button')).toHaveCount(4);
  const names = await page.getByTestId('home-shortcuts').getByRole('button').allInnerTexts();
  expect(names.map((n) => n.split('\n').pop())).toEqual(['Nhập chi phí', 'Phiếu chi', 'Công nợ', 'Thu tiền']);
  await page.getByTestId('home-shortcuts').getByRole('button', { name: 'Nhập chi phí' }).click();
  await expect(page).toHaveURL(/\/chi-phi\/nhap$/);
  await page.getByRole('button', { name: 'Quay lại' }).click();
  await expect(page).toHaveURL(/\/tong-quan$/);
});

test('Điện thoại, tài khoản Chỉ xem: không thấy Chấm công, Trợ lý AI ở thanh dưới; lối tắt là Tra cứu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, 'e2e.cx');
  await expect(page.locator('[data-bottom="more"]')).toBeVisible();
  await expect(page.locator('[data-bottom="cc"]')).toHaveCount(0);
  await expect(page.locator('[data-bottom="ai"]')).toHaveCount(0);
  await page.goto('/tong-quan');
  await expect(page.getByTestId('home-shortcuts').getByRole('button')).toHaveText([/Tra cứu chi/]);
});
