// GĐ101: giao diện điện thoại theo khuôn chung (components/ui/phone.tsx). Quét mọi màn + phiếu nhập ở khổ 360 (nhỏ nhất đang dùng):
// không kéo ngang trang, không cắt số tiền, không chữ lọt ra ngoài màn, nút / ô đủ to để bấm, ô nhập chữ 16px (iPhone không tự phóng to).
import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from './accounts';
import { scanText } from './scan-text';

test.use({ viewport: { width: 360, height: 800 } });

const tab = (n: number) => `main [role=tab]:nth-child(${n})`;
const ACTION = '[data-testid=phone-action] button:last-child';
const FILTER = '[aria-label="Bộ lọc"]';
/** đường dẫn (:id = công trình đầu danh sách) + các chỗ bấm lần lượt */
const SCREENS: Record<string, [string, ...string[]][]> = {
  'công trình': [['/cong-trinh'], ['/cong-trinh', FILTER], ['/cong-trinh', ACTION], ...[1, 2, 3, 4, 5, 6].map((n): [string, string] => ['/cong-trinh/:id', tab(n)]), ['/cong-trinh/:id', '[data-testid=project-menu]']],
  'chấm công': [['/cham-cong'], ['/cham-cong', '[data-testid=cc-last-week]'], ['/cham-cong', tab(2)], ['/cham-cong', tab(2), FILTER], ['/cham-cong', tab(3)], ['/cham-cong', tab(3), ACTION]],
  'chi phí, trả tiền': [['/chi-phi/nhap'], ['/chi-phi/tra-cuu'], ['/chi-phi/tra-cuu', FILTER], ['/thau-phu/hop-dong'], ['/thau-phu/hop-dong', ACTION], ['/thau-phu/ncc'], ['/thau-phu/ncc', ACTION], ['/thau-phu/phieu-chi'], ['/thau-phu/phieu-chi', ACTION]],
  'các trang trong Thêm': [['/them'], ['/thiet-bi'], ['/thiet-bi', ACTION], ['/quyet-toan/bang'], ['/quyet-toan/so'], ['/thu-lai/hop-dong'], ['/thu-lai/thu-tien'], ['/thu-lai/thu-tien', ACTION], ['/thu-lai/ho-so'], ['/thu-lai/ho-so', ACTION], ['/loi-nhuan'], ['/tro-ly-ai'],
    ...[1, 2, 3, 4, 5, 6].map((n): [string, string] => ['/cai-dat/danh-ba', tab(n)]), ['/cai-dat/danh-ba', ACTION]],
};

const scan = (page: Page) => page.evaluate(() => {
  const out: string[] = [], vw = window.innerWidth;
  const root = document.querySelector('[role=dialog]') ?? document.body;
  if (document.documentElement.scrollWidth > vw) out.push(`trang kéo ngang ${document.documentElement.scrollWidth}`);
  const inScroller = (e: Element) => { for (let p = e.parentElement; p && p.tagName !== 'MAIN'; p = p.parentElement) { if (/auto|scroll/.test(getComputedStyle(p).overflowX) && p.scrollWidth > p.clientWidth + 1) return true; } return false; };
  for (const e of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || !r.height || s.visibility === 'hidden' || s.opacity === '0' || e.closest('.sr-only')) continue;
    const name = e.getAttribute('aria-label') ?? (e.textContent ?? '').trim().slice(0, 40);
    if (e.tagName === 'MAIN' && e.scrollWidth > e.clientWidth + 1) out.push(`khung kéo ngang ${e.scrollWidth}`);
    if (!e.children.length && (r.right > vw + 1 || r.left < -1) && !inScroller(e)) out.push(`lọt ra ngoài: ${name}`);
    if (e.classList.contains('num') && s.overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) out.push(`cắt số: ${name}`);
    const type = (e as HTMLInputElement).type;
    if (/^(BUTTON|SELECT|INPUT|TEXTAREA)$/.test(e.tagName) && !/^(checkbox|radio|file)$/.test(type)) {
      if (r.height < 36) out.push(`nút thấp ${Math.round(r.height)}px: ${name}`);
      if (e.tagName !== 'BUTTON' && parseFloat(s.fontSize) < 16) out.push(`ô nhập chữ ${s.fontSize}: ${name}`);
    }
  }
  return [...new Set(out)];
});

for (const [group, screens] of Object.entries(SCREENS)) {
  test(`Điện thoại 360px không vỡ: ${group}`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/dang-nhap');
    await page.getByLabel('Tên đăng nhập').fill('e2e.admin');
    await page.locator('input[name="password"]').fill(E2E_PASSWORD);
    await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
    const first = page.getByTestId('project-card').first();
    await expect(first).toBeVisible();
    const id = (await first.getAttribute('data-project-id')) ?? '';
    const bad: string[] = [];
    for (const [path, ...taps] of screens) {
      await page.goto(path.replace(':id', id));
      await expect(page.locator('main')).not.toContainText('Đang tải');
      for (const t of taps) { const el = page.locator(t).first(); if (await el.isVisible()) { await el.click(); await page.waitForTimeout(350); } }
      await page.waitForTimeout(150);
      bad.push(...[...(await scan(page)), ...(await scanText(page))].map((x) => `${path} ${taps.join(' › ')} → ${x}`));
    }
    expect(bad).toEqual([]);
  });
}
