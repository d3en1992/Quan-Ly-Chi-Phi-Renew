// GĐ102: máy tính + máy tính bảng theo khuôn chung. Quét 4 bề rộng: bảng không bị cắt cột, không kéo ngang trang, không cắt số tiền,
// cột tên không bị bóp còn vài chữ, máy tính bảng nút đủ to để bấm; tên trang và nút nằm cùng một hàng ở mọi tab.
import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from './accounts';

const WIDTHS = [1440, 1280, 1024, 820];
const tab = (n: number) => `main [role=tab]:nth-child(${n})`;
/** Bảng thật sự nhiều cột (lưới kiểu Excel, ma trận quyền / tỉ trọng): được cuộn ngang trong khung */
const WIDE_OK = ['quick-grid', 'invoice-lines', 'perm-table', 'tyt-matrix'];
const SCREENS: Record<string, [string, string?][]> = {
  'công trình, chấm công': [['/cong-trinh'], ...[1, 2, 3, 4, 5, 6].map((n): [string, string] => ['/cong-trinh/:id', tab(n)]), ['/cham-cong', '[data-testid=cc-last-week]'], ['/cham-cong', tab(2)], ['/cham-cong', tab(3)]],
  'chi phí, trả tiền, thiết bị': [['/chi-phi/nhap'], ['/chi-phi/tra-cuu'], ['/thau-phu/hop-dong'], ['/thau-phu/hop-dong', '[data-testid=hdtp-add]'], ['/thau-phu/ncc'], ['/thau-phu/ncc', '[data-testid=ncc-table] tbody tr'], ['/thau-phu/phieu-chi'], ['/thiet-bi'], ['/thiet-bi', '[data-testid=tb-add]']],
  'quyết toán, hợp đồng, lãi': [['/quyet-toan/bang'], ['/quyet-toan/so'], ['/quyet-toan/so', '[data-testid=qt-add]'], ['/thu-lai/hop-dong'], ['/thu-lai/hop-dong', '[data-testid=hdc-add]'], ['/thu-lai/thu-tien'], ['/thu-lai/thu-tien', '[data-testid=thu-add]'], ['/thu-lai/ho-so'], ['/loi-nhuan'], ['/tro-ly-ai']],
  'cài đặt, định mức, bản vẽ': [['/cai-dat/danh-ba'], ...['CÔNG NHÂN', 'NHÂN VIÊN', 'NHÀ CUNG CẤP', 'THẦU PHỤ'].map((n): [string, string] => ['/cai-dat/danh-ba', `role=tab[name="${n}"]`]), ['/cai-dat/danh-muc'], ['/cai-dat/tai-khoan'], ['/cai-dat/phan-quyen'], ['/cai-dat/thung-rac'], ['/ke-hoach/ti-trong'], ['/ban-ve/chuc-nang']],
};

const scan = (page: Page) => page.evaluate((wideOk) => {
  const out: string[] = [], root = document.querySelector('[role=dialog]') ?? document.querySelector('main')!;
  const main = document.querySelector('main')!;
  if (document.documentElement.scrollWidth > window.innerWidth) out.push('trang kéo ngang');
  if (main.scrollWidth > main.clientWidth + 1) out.push(`khung kéo ngang ${main.scrollWidth - main.clientWidth}px`);
  for (const t of Array.from(root.querySelectorAll<HTMLElement>('.tbl'))) {
    const id = t.dataset.testid ?? t.querySelector('table')?.dataset.testid ?? t.querySelector('th')?.textContent ?? '';
    if (!wideOk.includes(id) && t.scrollWidth > t.clientWidth + 1) out.push(`bảng ${id} bị cắt ${t.scrollWidth - t.clientWidth}px`);
  }
  for (const td of Array.from(root.querySelectorAll<HTMLElement>('.tbl td.max-w-0'))) { const w = td.getBoundingClientRect().width; if (w > 0 && w < 80) { out.push(`cột bị bóp còn ${Math.round(w)}px: ${td.textContent?.slice(0, 20)}`); break; } }
  for (const e of Array.from(root.querySelectorAll<HTMLElement>('.num'))) if (e.offsetWidth && getComputedStyle(e).overflowX === 'hidden' && e.scrollWidth > e.clientWidth + 1) out.push(`cắt số ${e.textContent?.slice(0, 24)}`);
  if (window.innerWidth < 1024) for (const b of Array.from(root.querySelectorAll<HTMLElement>('button'))) if (b.offsetHeight && b.offsetHeight < 36 && !b.closest('.tbl')) out.push(`nút thấp ${b.offsetHeight}px: ${(b.getAttribute('aria-label') ?? b.textContent ?? '').slice(0, 24)}`);
  return [...new Set(out)].slice(0, 6);
}, WIDE_OK);

async function login(page: Page) {
  await page.goto('/dang-nhap');
  await page.getByLabel('Tên đăng nhập').fill('e2e.admin');
  await page.locator('input[name="password"]').fill(E2E_PASSWORD);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await expect(page.getByTestId('project-card').first()).toBeVisible();
}

for (const [group, screens] of Object.entries(SCREENS)) {
  test(`Máy tính, máy tính bảng không vỡ: ${group}`, async ({ page }) => {
    test.setTimeout(150_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await login(page);
    const id = (await page.getByTestId('project-card').first().getAttribute('data-project-id')) ?? '';
    const bad: string[] = [];
    for (const [path, tap] of screens) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(path.replace(':id', id));
      await expect(page.locator('main')).not.toContainText('Đang tải');
      if (tap) { const el = page.locator(tap).first(); if (await el.isVisible()) { await el.click(); await page.waitForTimeout(300); } }
      for (const w of WIDTHS) {
        await page.setViewportSize({ width: w, height: 900 });
        await page.waitForTimeout(150);
        bad.push(...(await scan(page)).map((x) => `${w}px ${path} ${tap ?? ''} → ${x}`));
      }
    }
    expect(bad).toEqual([]);
  });
}

test('Tên trang và nút chính cùng một hàng, dải tab ngay dưới, ở mọi tab', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const tops: Record<string, number[]> = { name: [], action: [], tabs: [] };
  for (const [path, action] of [['/cham-cong', 'cc-save'], ['/thau-phu/hop-dong', 'hdtp-add'], ['/thau-phu/phieu-chi', 'pay-add-one'], ['/quyet-toan/so', 'qt-add'], ['/thu-lai/hop-dong', 'hdc-add'], ['/thu-lai/thu-tien', 'thu-add'], ['/thu-lai/ho-so', 'hoso-add']] as const) {
    await page.goto(path);
    tops.action!.push(Math.round((await page.getByTestId(action).boundingBox())!.y));
    tops.name!.push(Math.round((await page.locator('main h2').first().boundingBox())!.y));
    tops.tabs!.push(Math.round((await page.locator('main [role=tablist]').first().boundingBox())!.y));
  }
  for (const [k, ys] of Object.entries(tops)) expect(new Set(ys).size, `${k}: ${ys.join(', ')}`).toBe(1);
});
