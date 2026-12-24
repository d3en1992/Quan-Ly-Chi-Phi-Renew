// DỰ TOÁN đã chốt với khách và ĐỐI CHIẾU lúc quyết toán (24/12/2026).
// Quy luật rút từ quyết toán Cô Sáu (42 CVT): phần khoán gọn giữ nguyên; phần theo thực tế thì chênh lệch = làm thật − dự toán,
// không làm = trừ cả dòng. Không vào công thức doanh thu / lợi nhuận.
import { docItem, docLineAmount, insertIntoGroup, type DocLine, type DocLines, type DocSection } from './settlement-doc';

export type EstimateScope = 'fixed' | 'actual';
/** scope chỉ có nghĩa ở dòng nhóm; dòng con theo nhóm đứng trên */
export type EstimateLine = { id: string; type: 'group' | 'item'; name: string; unit: string; qty: number; price: number; note: string; scope?: EstimateScope };
export type CompareStatus = 'same' | 'changed' | 'skipped';
export type CompareLine = EstimateLine & { status: CompareStatus; actualQty: number; actualPrice: number };
/** Bản chụp nằm trong bảng quyết toán */
export type EstimateSnapshot = { estimate_id: string; lines: CompareLine[] };

export const estimateTotal = (lines: readonly EstimateLine[]): number => lines.reduce((s, l) => s + docLineAmount(l), 0);

/** Lấy dự toán vào bảng quyết toán: mặc định mọi dòng làm đúng dự toán; có bản cũ thì giữ số thực tế đã nhập (theo mã dòng) */
export function snapshotEstimate(estimateId: string, lines: readonly EstimateLine[], prev?: EstimateSnapshot | null): EstimateSnapshot {
  const old = new Map((prev?.lines ?? []).map((l) => [l.id, l]));
  return {
    estimate_id: estimateId,
    lines: lines.map((l) => {
      const o = old.get(l.id);
      const keep = o && o.status !== 'same' && l.type === 'item';
      return { ...l, status: keep ? o.status : 'same', actualQty: keep ? o.actualQty : l.qty, actualPrice: keep ? o.actualPrice : l.price };
    }),
  };
}

export const actualAmount = (l: CompareLine): number =>
  l.type === 'group' || l.status === 'skipped' ? 0 : l.status === 'same' ? docLineAmount(l) : docLineAmount({ type: 'item', qty: l.actualQty, price: l.actualPrice });
/** Chênh lệch 1 dòng = làm thật − dự toán (dương = khách trả thêm) */
export const compareDiff = (l: CompareLine): number => actualAmount(l) - docLineAmount(l);

/** Sửa khối lượng / đơn giá thật; gõ lại đúng số dự toán thì về "đúng dự toán" */
export function setActual(l: CompareLine, patch: { qty?: number; price?: number }): CompareLine {
  const actualQty = patch.qty ?? l.actualQty, actualPrice = patch.price ?? l.actualPrice;
  return { ...l, actualQty, actualPrice, status: actualQty === l.qty && actualPrice === l.price ? 'same' : 'changed' };
}
export const setSkipped = (l: CompareLine, skipped: boolean): CompareLine =>
  skipped ? { ...l, status: 'skipped' } : setActual({ ...l, status: 'same' }, {});

/** Phạm vi của từng dòng theo nhóm đứng trên (dòng trước nhóm đầu tiên = theo thực tế) */
export function scopeOf(lines: readonly EstimateLine[]): Map<string, EstimateScope> {
  const m = new Map<string, EstimateScope>();
  let cur: EstimateScope = 'actual';
  for (const l of lines) { if (l.type === 'group') cur = l.scope ?? 'actual'; m.set(l.id, cur); }
  return m;
}

export type CompareTotals = { up: number; down: number; net: number; changed: number };
export function compareTotals(lines: readonly CompareLine[]): CompareTotals {
  let up = 0, down = 0, changed = 0;
  for (const l of lines) {
    const d = compareDiff(l);
    if (d > 0) up += d; else down -= d;
    if (l.type === 'item' && l.status !== 'same') changed++;
  }
  return { up, down, net: up - down, changed };
}

export const EST_GROUP = { up: 'TĂNG SO VỚI DỰ TOÁN', down: 'GIẢM SO VỚI DỰ TOÁN', skipped: 'KHÔNG LÀM / CHỦ NHÀ TỰ MUA' } as const;
const money = (n: number) => n.toLocaleString('vi-VN');
const qtyOf = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

/** 1 dòng khác dự toán → 1 dòng phát sinh tăng / giảm trên tờ gửi khách */
function diffLine(l: CompareLine): { section: DocSection; group: string; line: DocLine } | null {
  const d = compareDiff(l);
  if (!d) return null;
  const amount = Math.abs(d);
  const key = `est:${l.id}`;
  const section: DocSection = d > 0 ? 'up' : 'down';
  if (l.status === 'skipped') return { section, group: EST_GROUP.skipped, line: docItem({ name: l.name, unit: l.unit, qty: l.qty, price: l.price, note: 'Không làm', key }) };
  const dq = Math.abs(Math.round((l.actualQty - l.qty) * 1000) / 1000), dp = Math.abs(l.actualPrice - l.price);
  const [qty, price, note] = dq === 0 ? [l.qty, dp, `Đơn giá dự toán ${money(l.price)}, thực tế ${money(l.actualPrice)}`]
    : dp === 0 ? [dq, l.price, `Khối lượng dự toán ${qtyOf(l.qty)}, thực tế ${qtyOf(l.actualQty)}`]
    : [1, amount, `Dự toán ${qtyOf(l.qty)} × ${money(l.price)}, thực tế ${qtyOf(l.actualQty)} × ${money(l.actualPrice)}`];
  // Nhân lại phải ra đúng số chênh (làm tròn có thể lệch 1đ) — lệch thì ghi trọn gói
  const exact = docLineAmount({ type: 'item', qty, price }) === amount;
  return { section, group: EST_GROUP[section], line: docItem({ name: l.name, unit: exact && !(dq && dp) ? l.unit : 'TB', qty: exact ? qty : 1, price: exact ? price : amount, note, key }) };
}

/** Ghi các dòng chênh lệch vào phát sinh tăng / giảm. Dòng gõ tay và dòng lấy từ chi phí giữ nguyên. */
export function applyCompare(lines: DocLines, compare: readonly CompareLine[]): DocLines {
  const fresh = new Map(compare.flatMap((l) => { const x = diffLine(l); return x ? [[x.line.key, x] as const] : []; }));
  const ours = new Set<string>(Object.values(EST_GROUP));
  const one = (section: DocSection): DocLine[] => {
    const seen = new Set<string>();
    let group = '';
    let out = lines[section].flatMap((l) => {
      if (l.type === 'group') group = l.name;
      if (!l.key.startsWith('est:')) return [l];
      const f = fresh.get(l.key);
      // Đổi nhóm (giảm ↔ không làm) thì chèn lại đúng nhóm
      if (!f || f.section !== section || (ours.has(group) && group !== f.group)) return [];
      seen.add(l.key);
      return [{ ...l, unit: f.line.unit, qty: f.line.qty, price: f.line.price, note: f.line.note }];
    });
    for (const f of fresh.values()) if (f.section === section && !seen.has(f.line.key)) out = insertIntoGroup(out, f.group, [f.line]);
    // Nhóm do đối chiếu tạo mà hết dòng thì bỏ
    return out.filter((l, i) => l.type !== 'group' || !ours.has(l.name) || (out[i + 1] !== undefined && out[i + 1]!.type === 'item'));
  };
  return { up: one('up'), down: one('down') };
}
