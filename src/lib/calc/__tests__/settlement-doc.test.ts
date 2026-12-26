// Bảng quyết toán gửi khách: số thật của nhà anh Phượng, Cô Sáu, Chú Thái (file quyết toán công ty đã gửi).
import { describe, expect, it } from 'vitest';
import { moneyWords } from '../../money-words';
import {
  applyChanges, buildRepairLines, classifyExpense, customerTable, diffFromCosts, docAdvance, docItem, docLineAmount, docProfit, docTotals, expenseGroup, expenseLine, DOC_GROUP,
  insertIntoGroup, overheadFees, projectOverheadLifetime, suggestFees, type DocLine, type DocNames, type CalcData, type DocSource,
} from '../index';

const ROLE: Record<string, string> = { toan: 'C', son: 'C', thanh: 'T', duong: 'T', tam: 'P', nhu: 'P' };
const TYPE: Record<string, string> = { vl: 'Vật Liệu Xây Dựng', vach: 'Vật Tư Hoàn Thiện Vách', le: 'Hóa Đơn Lẻ', vc: 'Vận Chuyển', vp: 'Văn Phòng', tc: 'Thi Công Nhôm Kính' };
const names: DocNames = { expenseType: (id) => TYPE[id ?? ''] ?? '', subcontractor: (id) => `TP ${id}`, workerRole: (id) => ROLE[id ?? ''] ?? '', worker: (id) => (id ?? '').toUpperCase() };
const prices = { tho: 700_000, phu: 550_000 };
const wl = (week_id: string, worker_id: string, units: number, daily_wage: number, allowance = 0, retail_purchase = 0) => ({ week_id, worker_id, day_units: [units, 0, 0, 0, 0, 0, 0], daily_wage, allowance, retail_purchase });
const ex = (id: string, expense_type_id: string, amount: number, o = {}) => ({ id, project_id: 'p', date: '2026-11-14', amount, paid_at_purchase: true, expense_type_id, ...o });

/** SC A Phượng, đúng dữ liệu app ngày 23/12/2026 */
const phuong = (): DocSource => ({
  timesheetWeeks: ['w1', 'w2', 'w3', 'w4'].map((id, i) => ({ id, project_id: 'p', week_start: `2026-11-${8 + i * 7}` })).concat({ id: 'x', project_id: 'khac', week_start: '2026-11-08' }),
  timesheetLines: [
    wl('w1', 'tam', 4, 450_000), wl('w1', 'thanh', 4.5, 560_000, 20_000), wl('w1', 'toan', 6, 680_000, 50_000, 495_000), wl('w1', 'nhu', 4, 450_000, 30_000),
    wl('w2', 'thanh', 6, 560_000), wl('w2', 'tam', 2, 450_000), wl('w2', 'nhu', 6, 450_000), wl('w2', 'toan', 6, 680_000, 0, 265_000),
    wl('w3', 'son', 3, 680_000), wl('w3', 'thanh', 6.5, 560_000), wl('w3', 'duong', 3, 560_000), wl('w3', 'nhu', 6.5, 450_000), wl('w3', 'toan', 6.5, 680_000, 0, 230_000), wl('w3', 'tam', 6.5, 450_000),
    wl('w4', 'nhu', 1.5, 450_000), wl('w4', 'duong', 5, 560_000), wl('w4', 'thanh', 1, 560_000), wl('w4', 'son', 5, 680_000), wl('w4', 'toan', 1, 680_000), wl('w4', 'tam', 1, 450_000),
    wl('x', 'toan', 7, 680_000),
  ],
  expenses: [ex('1', 'vl', 2_540_000), ex('2', 'vl', 8_719_000, { paid_at_purchase: false }), ex('3', 'vl', 2_346_000), ex('4', 'vach', 3_100_000), ex('5', 'le', 2_550_000), ex('6', 'vach', 2_980_000), ex('7', 'vc', 300_000),
    ex('8', 'vl', 9_999_999, { project_id: 'khac' })],
  payments: [], subcontracts: [],
});
const line = (ls: readonly DocLine[], key: string) => ls.find((l) => l.key === key)!;
const none = { mode: 'none' as const, value: 0 };

describe('tự lập bảng sửa chữa — nhà anh Phượng', () => {
  const { lines, noRole, skipped } = buildRepairLines('p', phuong(), prices, names);
  const money = (up: DocLine[]) => ({ kind: 'repair' as const, lines: { up, down: [] }, rounding: { mode: 'auto' as const, value: 0 }, contractValue: 0, advance: 40_000_000, warranty: 0 });

  it('số công, vật tư, phí đúng như bảng công ty đã làm', () => {
    expect([line(lines, 'labor:tho').qty, docLineAmount(line(lines, 'labor:tho'))]).toEqual([53.5, 37_450_000]);
    expect([line(lines, 'labor:phu').qty, docLineAmount(line(lines, 'labor:phu'))]).toEqual([31.5, 17_325_000]);
    expect(['type:vl', 'type:vach', 'type:le', 'retail'].map((k) => docLineAmount(line(lines, k)))).toEqual([13_605_000, 6_080_000, 2_550_000, 990_000]);
    expect(['fee:machine', 'fee:manage'].map((k) => line(lines, k).price)).toEqual([3_000_000, 6_000_000]);
    expect(noRole).toEqual([]);
    expect(skipped).toEqual([]);
  });
  it('tự ra 87.500.000; sửa thành 2 xe → 88.000.000, còn lại 48.000.000, lời 16.940.000', () => {
    expect(docTotals(money(lines)).total).toBe(87_500_000);
    const two = lines.map((l) => (l.key === 'type:vc' ? { ...l, qty: 2 } : l));
    expect(docTotals(money(two))).toMatchObject({ total: 88_000_000, remaining: 48_000_000 });
    expect(docProfit(money(two))).toEqual({ cost: 71_060_000, profit: 16_940_000, unknown: 0, overhead: 0 });
  });
  it('bản gửi khách không có giá gốc, hệ số, nguồn', () => {
    const t = customerTable(lines);
    expect(t.groups.map((g) => [g.no, g.items.length])).toEqual([['I', 3], ['II', 4], ['III', 2]]);
    expect(t.total).toBe(87_500_000);
    expect(Object.keys(t.groups[0]!.items[0]!).sort()).toEqual(['amount', 'name', 'no', 'note', 'price', 'qty', 'unit']);
  });
});

describe('có hợp đồng + phát sinh', () => {
  const one = (price: number) => [docItem({ name: 'x', qty: 1, price })];
  it('Cô Sáu: 3.065 + 188,645 − 353,861 − 2.500 − 10 = 389.784.000', () => {
    const t = docTotals({ kind: 'contract', lines: { up: one(188_645_000), down: one(353_861_000) }, rounding: none, contractValue: 3_065_000_000, advance: 2_500_000_000, warranty: 10_000_000 });
    expect([t.total, t.remaining]).toEqual([2_899_784_000, 389_784_000]);
  });
  it('Chú Thái: phát sinh 12.265.050 làm tròn tay 12.000.000 → còn 169.000.000', () => {
    const up = [[25, 210_000], [10.77, 210_000], [3.82, 210_000], [18.815, 210_000]].map(([qty, price]) => docItem({ name: 'Ốp gạch', qty, price }));
    const t = docTotals({ kind: 'contract', lines: { up, down: [] }, rounding: { mode: 'manual', value: 12_000_000 }, contractValue: 1_767_000_000, advance: 1_600_000_000, warranty: 10_000_000 });
    expect([t.up, t.total, t.remaining]).toEqual([12_265_050, 1_779_000_000, 169_000_000]);
  });
});

describe('quy tắc lẻ', () => {
  it('thầu phụ × 1,15; khoản nội bộ để riêng; người chưa có vai trò được báo', () => {
    const s = phuong();
    s.expenses = [ex('a', 'vp', 500_000), ex('b', 'tc', 1_000_000)];
    s.timesheetLines = [wl('w1', 'la', 1, 500_000)];
    s.subcontracts = [{ id: 'h', project_id: 'p', subcontractor_id: 'dien', date: '2026-11-01', value: 10_000_000, legacy_variation: 0 }];
    s.payments = [{ id: 'u', kind: 'advance', date: '2026-11-02', amount: 4_000_000, project_id: 'p', subcontractor_id: 'dien' }, { id: 'v', kind: 'advance', date: '2026-11-02', amount: 2_000_000, project_id: 'p', subcontractor_id: 'sat' }];
    const r = buildRepairLines('p', s, prices, names);
    expect(['sub:dien', 'sub:sat', 'type:tc'].map((k) => line(r.lines, k).price)).toEqual([11_500_000, 2_300_000, 1_150_000]);
    expect(r.skipped).toEqual([{ name: 'Văn Phòng', amount: 500_000 }]);
    expect(r.noRole).toEqual(['LA']);
  });
  it('tiền xe không thấp hơn tiền trả thật', () => {
    const s = phuong();
    s.expenses = [ex('a', 'vc', 1_500_000), ex('b', 'vc', 900_000)];
    expect(line(buildRepairLines('p', s, prices, names).lines, 'type:vc')).toMatchObject({ qty: 2, price: 1_200_000 });
  });
  it('phân loại chi phí', () => {
    expect(['Xà Bần - Đổ Rác', 'Vận Chuyển', 'Nhân Công', 'Ốp Lát Gạch', 'Gạch Ốp Lát', 'Đô Thị', 'Bảo Hiểm Xã Hội'].map(classifyExpense)).toEqual(['rubbish', 'transport', 'labor', 'sub', 'material', 'internal', 'internal']);
  });
  it('phí gợi ý giảm dần theo quy mô, công trình trống thì không có phí', () => {
    expect(suggestFees(0)).toEqual({ machine: 0, manage: 0 });
    expect(suggestFees(300e6)).toEqual({ machine: 6_000_000, manage: 13_500_000 });
    expect(suggestFees(800e6)).toEqual({ machine: 8_000_000, manage: 28_000_000 });
  });
  it('công trình SC / SN: phí quản lý = chi phí chung × 1,2, chia 70% giám sát + 30% máy móc, tròn 10.000đ', () => {
    expect(overheadFees(10_000_000)).toEqual({ machine: { price: 3_600_000, base: 3_000_000 }, manage: { price: 8_400_000, base: 7_000_000 } });
    const f = overheadFees(1_234_567);
    expect([f.machine.price, f.manage.price, f.machine.base + f.manage.base]).toEqual([440_000, 1_040_000, 1_234_567]);
    const { lines } = buildRepairLines('p', phuong(), prices, names, 5_000_000);
    expect(['fee:machine', 'fee:manage'].map((k) => [line(lines, k).price, line(lines, k).base])).toEqual([[1_800_000, 1_500_000], [4_200_000, 3_500_000]]);
    expect(docProfit({ kind: 'repair', lines: { up: lines, down: [] }, rounding: none, contractValue: 0, advance: 0, warranty: 0 })).toMatchObject({ overhead: 5_000_000, cost: 76_060_000 });
    expect(buildRepairLines('p', phuong(), prices, names, 0).lines.some((l) => l.key.startsWith('fee:'))).toBe(false);
  });
  it('chi phí chung của 1 công trình = phần chia theo ngày thi công từng năm, cộng cả vòng đời', () => {
    const pj = (id: string, start_date: string | null, end_date: string | null, o = {}) => ({ id, name: id, is_company_overhead: false, start_date, end_date, cost_weight_k: null, ...o });
    const data = {
      projects: [pj('p', '2026-01-01', '2026-01-10'), pj('q', '2026-01-01', '2026-01-30'), pj('cty', null, null, { is_company_overhead: true })],
      expenses: [ex('1', 'vp', 40_000_000, { project_id: 'cty', date: '2026-02-01' })], timesheetWeeks: [], timesheetLines: [], payments: [], paymentAllocations: [], receipts: [], mainContracts: [], settlements: [],
    } as unknown as CalcData;
    expect(projectOverheadLifetime(data, 'p', Date.parse('2026-12-23'))).toBe(10_000_000);
    expect(projectOverheadLifetime(data, 'khong-co', Date.parse('2026-12-23'))).toBe(0);
  });
  it('số lẻ không sai đồng', () => {
    expect(docLineAmount(docItem({ qty: 18.815, price: 210_000 }))).toBe(3_951_150);
  });
  it('sửa chữa có giảm trừ', () => {
    const t = docTotals({ kind: 'repair', lines: { up: [docItem({ qty: 1, price: 10_040_000 })], down: [docItem({ qty: 1, price: 1_000_000 })] }, rounding: { mode: 'auto', value: 0 }, contractValue: 0, advance: 0, warranty: 0 });
    expect(t.total).toBe(9_000_000);
  });
  it('đã ứng bỏ phiếu thu tự động', () => {
    expect(docAdvance([{ project_id: 'p', amount: 40, is_auto: false }, { project_id: 'p', amount: 9, is_auto: true }, { project_id: 'q', amount: 7, is_auto: false }], 'p')).toBe(40);
  });
});

describe('chọn hóa đơn đưa vào bảng', () => {
  const e = { id: 'x', amount: 10_000_000, description: 'Ốp gạch WC' };
  it('thuê thi công: vào nhóm Thầu phụ, tính ×1,15, KHÔNG ghi "HĐ đính kèm" (khách so hóa đơn sẽ thấy lệch)', () => {
    expect(expenseGroup('Ốp Lát Gạch')).toBe(DOC_GROUP.sub);
    const l = expenseLine(e, 'Ốp Lát Gạch');
    expect([docLineAmount(l), l.base, l.note]).toEqual([11_500_000, 10_000_000, '']);
  });
  it('vật tư: đúng số hóa đơn, có ghi "HĐ đính kèm"', () => {
    expect(expenseGroup('Sắt Thép')).toBe(DOC_GROUP.material);
    const l = expenseLine(e, 'Sắt Thép');
    expect([docLineAmount(l), l.note]).toEqual([10_000_000, 'HĐ đính kèm']);
  });
  it('dòng làm tặng khách vẫn trừ giá gốc vào lời', () => {
    const up = [docItem({ name: 'A', qty: 1, price: 5_000_000, base: 3_000_000 }), docItem({ name: 'Tặng', qty: 1, price: 0, base: 1_000_000 })];
    expect(docProfit({ kind: 'repair', lines: { up, down: [] }, rounding: { mode: 'none', value: 0 }, contractValue: 0, advance: 0, warranty: 0 })).toMatchObject({ cost: 4_000_000, profit: 1_000_000, unknown: 0 });
  });
});

describe('lấy lại số từ chi phí', () => {
  it('báo dòng mới / đổi / mất, giữ tên đã sửa, không đụng dòng gõ tay', () => {
    const cur = buildRepairLines('p', phuong(), prices, names).lines.map((l) => (l.key === 'type:vl' ? { ...l, name: 'Cát, xi măng', edited: true } : l));
    const mine = insertIntoGroup(cur, 'chi phí vật tư', [docItem({ name: 'Gõ tay', qty: 1, price: 5 })]);
    const s = phuong();
    s.expenses = [...s.expenses.filter((e) => e.id !== '5'), ex('9', 'vl', 1_000_000), ex('10', 'tc', 1_000_000)];
    const ch = diffFromCosts(mine, buildRepairLines('p', s, prices, names).lines);
    expect(ch.map((c) => [c.key, c.kind, c.edited])).toEqual([['type:vl', 'changed', true], ['type:tc', 'new', false], ['type:le', 'gone', false]]);
    const next = applyChanges(mine, ch);
    expect(line(next, 'type:vl')).toMatchObject({ name: 'Cát, xi măng', price: 14_605_000, edited: false });
    expect(next.some((l) => l.key === 'type:le')).toBe(false);
    expect(next.some((l) => l.name === 'Gõ tay')).toBe(true);
    expect(diffFromCosts(next, buildRepairLines('p', s, prices, names).lines)).toEqual([]);
  });
});

describe('đọc tiền bằng chữ', () => {
  it.each([
    [48_000_000, 'Bốn mươi tám triệu đồng chẵn'],
    [67_505_700, 'Sáu mươi bảy triệu năm trăm lẻ năm nghìn bảy trăm đồng'],
    [389_784_000, 'Ba trăm tám mươi chín triệu bảy trăm tám mươi bốn nghìn đồng chẵn'],
    [2_899_784_000, 'Hai tỷ tám trăm chín mươi chín triệu bảy trăm tám mươi bốn nghìn đồng chẵn'],
    [1_005_000_015, 'Một tỷ không trăm lẻ năm triệu không trăm mười lăm đồng'],
    [21_000, 'Hai mươi mốt nghìn đồng chẵn'], [0, 'Không đồng'], [-15_000, 'Âm mười lăm nghìn đồng chẵn'],
  ])('%i', (n, s) => expect(moneyWords(n)).toBe(s));
});
