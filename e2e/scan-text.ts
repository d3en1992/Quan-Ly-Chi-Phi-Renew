// Phép quét chữ dùng chung cho gd101 (điện thoại) và gd102 (máy tính, máy tính bảng)
import type { Page } from '@playwright/test';

/** Chữ tối thiểu 12px và đủ đậm so với nền (tỉ lệ ≥ 4,4) — chữ phụ mờ quá thì ngoài nắng không đọc được */
export const scanText = (page: Page) => page.evaluate(() => {
  const out = new Set<string>(), root = document.querySelector('[role=dialog]') ?? document.querySelector('main')!;
  const lum = (c: string) => { const m = (c.match(/[\d.]+/g) ?? []).map(Number); const v = m.slice(0, 3).map((x) => (c.startsWith('color') ? x : x / 255)).map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4)); return { l: 0.2126 * v[0]! + 0.7152 * v[1]! + 0.0722 * v[2]!, a: m[3] ?? 1 }; };
  const back = (e: Element | null) => { for (; e; e = e.parentElement) { const c = getComputedStyle(e).backgroundColor; if (/^(rgb|color\(srgb)/.test(c)) { const x = lum(c); if (x.a > 0.9) return x.l; } } return 1; };
  for (const e of Array.from(root.querySelectorAll<HTMLElement>('*'))) {
    const text = Array.from(e.childNodes).filter((n) => n.nodeType === 3).map((n) => n.textContent?.trim()).join('');
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (text.length < 2 || r.width < 1 || r.height < 1 || s.visibility === 'hidden' || Number(s.opacity) < 0.6 || e.closest('.sr-only,[aria-hidden=true],.qt-paper,kbd,:disabled')) continue;
    if (parseFloat(s.fontSize) < 12) out.add(`chữ nhỏ ${s.fontSize}: ${text.slice(0, 24)}`);
    const c = lum(s.color), b = back(e), k = (Math.max(c.l, b) + 0.05) / (Math.min(c.l, b) + 0.05);
    if (c.a > 0.9 && k < 4.4) out.add(`chữ mờ ${k.toFixed(1)}: ${text.slice(0, 24)}`);
  }
  return [...out].slice(0, 6);
});
