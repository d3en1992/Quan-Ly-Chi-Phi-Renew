import { describe, expect, it } from 'vitest';
import {
  applyCompare, compareDiff, compareTotals, docGroup, docItem, docLinesTotal, docTotals, estimateTotal, EST_GROUP, scopeOf, setActual, setSkipped, snapshotEstimate, type EstimateLine,
} from '..';

let n = 0;
const g = (name: string, scope: 'fixed' | 'actual' = 'actual'): EstimateLine => ({ id: `g${n++}`, type: 'group', name, unit: '', qty: 0, price: 0, note: '', scope });
const i = (name: string, unit: string, qty: number, price: number): EstimateLine => ({ id: `i${n++}`, type: 'item', name, unit, qty, price, note: '' });

// Quyết toán thật Cô Sáu (42 CVT): giá gạch, đá theo thực tế + phần chủ nhà tự mua
const BOUGHT: [string, number, number, number][] = [
  ['Đá cầu thang', 40.527, 1_000_000, 1_100_000], ['Đá tam cấp', 9.745, 1_150_000, 1_100_000], ['Đá mặt tiền trệt', 13.3, 1_550_000, 1_500_000], ['Đá thang máy', 19.59, 1_500_000, 1_500_000],
  ['Gạch nền trệt', 82.305, 350_000, 334_907.1], ['Gạch nền lầu 1&2', 152.34, 300_000, 305_269.2], ['Gạch nền lầu 3', 49, 300_000, 305_269.2], ['Gạch sân thượng', 130, 250_000, 150_000],
  ['Gạch nền WC', 28.74, 290_000, 225_327.6], ['Gạch tường WC', 147.75, 290_000, 260_672.4], ['Tường phòng khách', 33.84, 300_000, 185_000], ['Tường bếp', 40.14, 300_000, 185_000],
  ['Tường cầu thang', 41.85, 300_000, 185_000], ['Sân trước', 23.28, 185_000, 185_000], ['Sân sau', 34.325, 185_000, 185_000], ['Tường sân thượng', 9.6, 185_000, 185_000], ['Mặt tiền lầu', 35, 300_000, 185_000],
];
const SKIPPED: [string, string, number, number][] = [
  ['Cửa nhôm', 'TB', 1, 223_916_000], ['Kệ bếp', 'TB', 1, 30_100_000], ['Thiết bị vệ sinh', 'TB', 1, 41_250_000], ['Bảo vệ cửa sổ', 'TB', 1, 20_475_000],
  ['Tấm poli', 'M2', 13.2, 2_100_000], ['Gạch lót', 'M2', 130, 80_000], ['Bóng đèn', 'Cái', 5, 600_000], ['Sơn dầu', 'TB', 1, 2_941_723],
];
function coSau() {
  const lines = [g('PHẦN THÔ', 'fixed'), i('Sàn', 'm2', 474.955, 4_000_000), g('GẠCH, ĐÁ'), ...BOUGHT.map(([a, q, p]) => i(a, 'm2', q, p)), g('NỘI THẤT'), ...SKIPPED.map(([a, u, q, p]) => i(a, u, q, p))];
  const snap = snapshotEstimate('e1', lines);
  snap.lines = snap.lines.map((l) => {
    const b = BOUGHT.find((x) => x[0] === l.name);
    if (b) return setActual(l, { price: b[3] });
    return SKIPPED.some((x) => x[0] === l.name) ? setSkipped(l, true) : l;
  });
  return { lines, snap };
}

describe('đối chiếu dự toán', () => {
  it('Cô Sáu: giảm ròng 393.620.881, cộng phát sinh tay 186.740.000 → tổng 2.858.119.119', () => {
    const { snap } = coSau();
    const t = compareTotals(snap.lines);
    expect(Math.abs(-t.net - 393_620_881)).toBeLessThanOrEqual(5);
    const doc = applyCompare({ up: [docGroup('PHÁT SINH'), docItem({ name: 'Phát sinh tăng', unit: 'TB', qty: 1, price: 186_740_000 })], down: [] }, snap.lines);
    const total = docTotals({ kind: 'contract', lines: doc, rounding: { mode: 'none', value: 0 }, contractValue: 3_065_000_000, advance: 2_500_000_000, warranty: 20_000_000 });
    expect(Math.abs(total.total - 2_858_119_119)).toBeLessThanOrEqual(5);
    expect(Math.abs(total.remaining - 338_119_119)).toBeLessThanOrEqual(5);
    // Tổng trên tờ = tổng đối chiếu, không lệch đồng nào
    expect(docLinesTotal(doc.up) - 186_740_000).toBe(t.up);
    expect(docLinesTotal(doc.down)).toBe(t.down);
  });

  it('làm đúng dự toán → không phát sinh gì', () => {
    const lines = [g('PHẦN THÔ', 'fixed'), i('Trệt', 'm2', 83.125, 4_100_000), i('Lầu 1', 'm2', 167.975, 4_100_000)];
    expect(estimateTotal(lines)).toBe(1_029_510_000);
    const snap = snapshotEstimate('e', lines);
    expect(compareTotals(snap.lines)).toEqual({ up: 0, down: 0, net: 0, changed: 0 });
    expect(applyCompare({ up: [], down: [] }, snap.lines)).toEqual({ up: [], down: [] });
  });

  it('sửa lại thì cập nhật đúng dòng, dòng gõ tay và tên đã sửa còn nguyên; về đúng dự toán thì dòng + nhóm biến mất', () => {
    const lines = [g('GẠCH'), i('Gạch nền', 'm2', 100, 300_000)];
    let snap = snapshotEstimate('e', lines).lines;
    const edit = (f: { qty?: number; price?: number }) => { snap = snap.map((l) => (l.type === 'item' ? setActual(l, f) : l)); };
    const manual = docItem({ name: 'Chống sét', unit: 'TB', qty: 1, price: 39_000_000 });
    edit({ price: 350_000 });
    let doc = applyCompare({ up: [manual], down: [] }, snap);
    expect(doc.up.map((l) => l.name)).toEqual(['Chống sét', EST_GROUP.up, 'Gạch nền']);
    expect(doc.up[2]).toMatchObject({ qty: 100, price: 50_000, note: 'Đơn giá dự toán 300.000, thực tế 350.000' });
    doc = { ...doc, up: doc.up.map((l) => (l.name === 'Gạch nền' ? { ...l, name: 'Gạch nền trệt' } : l)) };
    edit({ price: 360_000, qty: 110 });
    doc = applyCompare(doc, snap);
    expect(doc.up[2]).toMatchObject({ name: 'Gạch nền trệt', unit: 'TB', qty: 1, price: 9_600_000 });
    // Tăng → giảm: dời sang phần giảm
    edit({ price: 300_000, qty: 90 });
    doc = applyCompare(doc, snap);
    expect(doc.up).toEqual([manual]);
    expect(doc.down[1]).toMatchObject({ qty: 10, price: 300_000, note: 'Khối lượng dự toán 100, thực tế 90' });
    snap = snap.map((l) => (l.type === 'item' ? setSkipped(l, true) : l));
    doc = applyCompare(doc, snap);
    expect(doc.down.map((l) => l.name)).toEqual([EST_GROUP.skipped, 'Gạch nền']);
    // Bỏ chọn "không làm" → số thực tế đã gõ còn nguyên; gõ đúng số dự toán → hết chênh
    snap = snap.map((l) => (l.type === 'item' ? setSkipped(l, false) : l));
    expect(compareDiff(snap[1]!)).toBe(-3_000_000);
    edit({ qty: 100 });
    expect(snap[1]!.status).toBe('same');
    expect(applyCompare(doc, snap)).toEqual({ up: [manual], down: [] });
  });

  it('nạp lại dự toán giữ số thực tế đã nhập; phạm vi theo nhóm', () => {
    const { lines, snap } = coSau();
    const again = snapshotEstimate('e1', [...lines, i('Dòng mới', 'TB', 1, 5_000_000)], snap);
    expect(compareTotals(again.lines).net).toBe(compareTotals(snap.lines).net);
    const s = scopeOf(lines);
    expect(s.get(lines[1]!.id)).toBe('fixed');
    expect(s.get(lines[3]!.id)).toBe('actual');
  });
});
