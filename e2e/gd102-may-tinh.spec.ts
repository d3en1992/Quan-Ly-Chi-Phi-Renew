// GĐ102: máy tính + máy tính bảng theo khuôn chung. Quét 5 bề rộng (1180 = iPad ngang): bảng không bị cắt cột, không kéo ngang trang, không cắt số tiền,
// cột tên không bị bóp còn vài chữ, máy tính bảng nút đủ to để bấm; tên trang và nút nằm cùng một hàng ở mọi tab.
import { expect, test, type Page } from '@playwright/test';
import { E2E_PASSWORD } from './accounts';
import { scanText } from './scan-text';

const WIDTHS = [1440, 1280, 1180, 1024, 820];
const tab = (n: number) => `main [role=tab]:nth-child(${n})`;
/** Bảng thật sự nhiều cột (lưới kiểu Excel, ma trận quyền / tỉ trọng): được cuộn ngang trong khung */
const WIDE_OK = ['quick-grid', 'invoice-lines', 'perm-table', 'tyt-matrix', 'pay-grid'];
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
        bad.push(...[...(await scan(page)), ...(w === 1024 ? [] : await scanText(page))].map((x) => `${w}px ${path} ${tap ?? ''} → ${x}`));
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

// 26/12/2026: ô Lương ngày, HĐ mua lẻ cắt mất số trên Z Fold. Ô nhập tiền phải hiện đủ hàng chục triệu ở mọi khổ (không lưu).
test('Chấm công: ô tiền hiện đủ 99.999.999, không có ô tìm công nhân', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  await page.goto('/cham-cong');
  await page.getByTestId('cc-last-week').or(page.getByTestId('cc-table')).first().waitFor();
  if (await page.getByTestId('cc-last-week').isVisible()) await page.getByTestId('cc-last-week').click();
  await page.getByTestId('cc-extras').check();
  const bad: string[] = [];
  for (const label of ['Lương/ngày dòng 1', 'Phụ cấp dòng 1', 'HĐ mua lẻ dòng 1']) {
    const box = page.getByLabel(label, { exact: true });
    await box.fill('99999999');
    for (const w of [1440, 1280, 1100, 1024, 820, 700]) {
      await page.setViewportSize({ width: w, height: 900 });
      const over = await box.evaluate((e: HTMLInputElement) => {
        const s = getComputedStyle(e), c = document.createElement('canvas').getContext('2d')!;
        c.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
        return Math.max(e.scrollWidth - e.clientWidth, c.measureText(e.value).width - (e.offsetWidth - 2 * parseFloat(s.borderLeftWidth) - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)));
      });
      if (over > 0.5) bad.push(`${w}px ${label}: thiếu ${over.toFixed(1)}px`);
      if (label.startsWith('HĐ')) await page.screenshot({ path: `anh-chup/GD104/cham-cong-${w}.png` });
    }
  }
  // Tắt phụ cấp: tiền hàng chục triệu + chấm khoản ẩn vẫn vừa khung (812 = Z Fold mở của anh)
  await page.getByLabel('Lương/ngày dòng 1', { exact: true }).fill('10000000');
  await page.getByLabel('Phụ cấp dòng 1', { exact: true }).fill('20000');
  await page.getByLabel('HĐ mua lẻ dòng 1', { exact: true }).fill('6060000');
  await page.getByTestId('cc-extras').uncheck();
  for (const w of [1440, 1280, 1100, 1024, 820, 812]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(150);
    const cut = await page.getByTestId('cc-table').evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth);
    if (cut > 1) bad.push(`${w}px bảng bị cắt ${cut}px`);
  }
  await page.screenshot({ path: 'anh-chup/GD104/cham-cong-gon-812.png' });
  expect(bad).toEqual([]);
  await page.setViewportSize({ width: 820, height: 900 });
  for (const n of [2, 3]) {
    await page.locator(tab(n)).click();
    if (n === 2) await page.getByRole('button', { name: 'Bỏ thay đổi', exact: true }).click();
    await expect(page.getByLabel('Công trình', { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder('Tìm công nhân')).toHaveCount(0);
    await page.screenshot({ path: `anh-chup/GD104/cham-cong-tab${n}-820.png` });
  }
});

// Kết quả AI giả, không lưu: bảng đọc phiếu chấm công cùng khuôn với Sổ chấm công
test('AI đọc phiếu chấm công: thấy đủ tên, 7 ngày, lương ngày, thực lãnh', async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' };
  const row = (name: string, role: string) => ({ name, worker_match: '', role, days: [1, 1, 1, 1, 0.5, 1, 1], low_confidence: [] });
  await page.route('**/functions/v1/scan-document', (r) => r.request().method() === 'OPTIONS' ? r.fulfill({ status: 200, headers: cors })
    : r.fulfill({ status: 200, contentType: 'application/json', headers: cors, body: JSON.stringify({ kind: 'timesheet', mode: 'gemini', timesheet: { week_start: '2026-12-20', project_match: '', rows: [row('LONG', 'C'), row('CHÚ BÌNH', 'T'), row('HOÀNG PM', 'P')], purchases: [{ name: 'Mua đồ lẻ', amount: 6060000 }], purchase_total: 6060000, note: '', project_by: '', low_confidence: [] } }) }));
  await page.goto('/tro-ly-ai');
  await expect(page.getByTestId('capture-form')).toBeVisible();
  await page.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = 600; c.height = 800;
    const x = c.getContext('2d')!; x.fillStyle = '#eee'; x.fillRect(0, 0, 600, 800); x.fillStyle = '#333'; x.fillText('phiếu thử', 40, 40);
    const blob: Blob = await new Promise((ok) => c.toBlob((b) => ok(b!), 'image/png'));
    const dt = new DataTransfer(); dt.items.add(new File([blob], 'phieu.png', { type: 'image/png' }));
    document.body.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  });
  await page.getByTestId('scan-read').click();
  const table = page.getByTestId('ts-table');
  await expect(table).toBeVisible();
  const wage = page.getByLabel('Lương/ngày dòng 1', { exact: true });
  await wage.fill('10000000');
  const bad: string[] = [];
  // 1024–1279: ảnh phiếu nằm cạnh bảng nên bảng còn cuộn ngang trong khung
  for (const w of [1440, 1280, 820, 812]) {
    await page.setViewportSize({ width: w, height: 900 });
    await page.waitForTimeout(100);
    const [cut, over] = [await table.evaluate((t) => t.parentElement!.scrollWidth - t.parentElement!.clientWidth), await wage.evaluate((e) => e.scrollWidth - e.clientWidth)];
    if (cut > 1) bad.push(`${w}px bảng bị cắt ${cut}px`);
    if (over > 0) bad.push(`${w}px lương ngày thiếu ${over}px`);
    await table.scrollIntoViewIfNeeded();
    if (w === 812 || w === 1440 || w === 1280) await page.screenshot({ path: `anh-chup/GD104/ai-phieu-${w}.png` });
  }
  expect(bad).toEqual([]);
});

test('Nền tối: chữ vẫn đủ rõ ở các màn chính', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => localStorage.setItem('qlcp-theme', 'dark'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const bad: string[] = [];
  for (const path of ['/cong-trinh', '/cham-cong', '/chi-phi/nhap', '/chi-phi/tra-cuu', '/thau-phu/hop-dong', '/thau-phu/ncc', '/thau-phu/phieu-chi', '/thiet-bi', '/quyet-toan/so', '/thu-lai/thu-tien', '/thu-lai/ho-so', '/loi-nhuan', '/tro-ly-ai', '/cai-dat/danh-ba']) {
    await page.goto(path);
    await expect(page.locator('main')).not.toContainText('Đang tải');
    await page.waitForTimeout(150);
    bad.push(...(await scanText(page)).map((x) => `${path} → ${x}`));
  }
  expect(bad).toEqual([]);
});

// 26/12/2026: Danh bạ online vỡ cột vì có tên 36 chữ, ô điện thoại ghi 2 số — dữ liệu trên máy ngắn nên không thấy.
// Ở đây kéo dài dữ liệu trả về bằng độ dài lớn nhất đang có ở kho thật rồi quét lại mọi bảng.
const LONG: Record<string, string> = {
  name: 'CÔNG TY TNHH VẬT LIỆU XÂY DỰNG MỘT HAI', full_name: 'NGUYỄN HOÀNG THANH PHƯƠNG', owner_name: 'CÔNG TY NGUYỄN HỮU CHI NHÁNH', phone: '0901 234 567 (Anh Ba) - 0912 345 678', contact_person: 'NGUYỄN VĂN THANH',
  address: '149/53/9 Trịnh Đình Trọng, Phường Phú Trung, Quận Tân Phú, Thành phố Hồ Chí Minh', note: 'Thanh toán đợt cuối sau khi nghiệm thu phần chống thấm sân thượng, còn giữ lại tiền bảo hành theo hợp đồng đã ký',
  description: 'Thi công nhân công điện nước âm tường, đi ống thoát, lắp thiết bị vệ sinh, vận chuyển xà bần và dọn dẹp mặt bằng sau thi công',
};
const stretch = (v: unknown): unknown => {
  if (Array.isArray(v)) return v.map((x, i) => (i % 3 === 0 ? stretch(x) : x));
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, k in LONG && (typeof x === 'string' || (k === 'phone' && x === null)) ? LONG[k]!.slice(0, 60) + (k === 'name' ? ` ${String(x).slice(0, 4)}` : '') : x]));
  return v;
};
test('Dữ liệu dài như kho thật: không bảng nào vỡ cột', async ({ page }) => {
  test.setTimeout(150_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await login(page);
  const id = (await page.getByTestId('project-card').first().getAttribute('data-project-id')) ?? '';
  await page.route(/\/rest\/v1\/(?!rpc\/(my_access|get_my))/, async (r) => {
    const res = await r.fetch();
    const body = await res.json().catch(() => null);
    if (!Array.isArray(body)) return r.fulfill({ response: res });
    return r.fulfill({ response: res, json: stretch(body) });
  });
  const bad: string[] = [];
  const paths: [string, string?][] = [...['KHÁCH HÀNG', 'CÔNG NHÂN', 'NHÂN VIÊN', 'NHÀ CUNG CẤP', 'THẦU PHỤ'].map((n): [string, string] => ['/cai-dat/danh-ba', `role=tab[name="${n}"]`]), [`/cong-trinh`], [`/cong-trinh/${id}`], [`/cong-trinh/${id}`, tab(2)], [`/cong-trinh/${id}`, tab(4)], ['/cham-cong', tab(2)], ['/cham-cong', tab(3)], ['/chi-phi/tra-cuu'],
    ['/thau-phu/hop-dong'], ['/thau-phu/ncc'], ['/thau-phu/phieu-chi'], ['/thiet-bi'], ['/quyet-toan/so'], ['/thu-lai/hop-dong'], ['/thu-lai/thu-tien'], ['/thu-lai/ho-so'], ['/loi-nhuan'], ['/cai-dat/danh-muc'], ['/cai-dat/thung-rac']];
  for (const [path, tap] of paths) {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(path);
    await expect(page.locator('main')).not.toContainText('Đang tải');
    if (tap) await page.locator(tap).first().click();
    for (const w of [1440, 1180, 820, 700]) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(150);
      bad.push(...(await scan(page)).map((x) => `${w}px ${path} ${tap ?? ''} → ${x}`));
      if (path.includes('danh-ba') && (w === 820 || w === 1440)) await page.screenshot({ path: `anh-chup/GD99/danh-ba-dai-${w}-${tap!.slice(15, -2)}.png` });
    }
  }
  expect(bad).toEqual([]);
});
