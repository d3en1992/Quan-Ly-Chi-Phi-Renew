// Quyết toán thầu phụ cuối năm: số thật của Đỏ sơn nước 2026 (dữ liệu 12/11/2026) + các trường hợp vắt năm.
import { describe, expect, it } from 'vitest';
import { periodOf, subcontractorSettlement, subcontractPayables, type CalcPayment, type SettlementContract } from '../index';

const Y = periodOf([2026]);
const yes = () => true;
const hd = (id: string, project_id: string, date: string, value: number, o: Partial<SettlementContract> = {}): SettlementContract => ({ id, project_id, subcontractor_id: 'do', date, value, legacy_variation: 0, ...o });
const ung = (id: string, project_id: string, date: string, amount: number, o: Partial<CalcPayment> = {}): CalcPayment => ({ id, kind: 'advance', project_id, subcontractor_id: 'do', date, amount, ...o });
const m2 = (name: string, sl: number, donGia: number) => ({ name, donVi: 'm2', sl, donGia });

describe('Đỏ sơn nước 2026', () => {
  const contracts = [
    hd('qt1', 'quantuyen', '2026-04-02', 12_540_000), hd('qt2', 'quantuyen', '2026-06-16', 2_000_000), hd('nt', 'nhatinh', '2026-04-10', 54_900_000, { items: [m2('Trệt', 64, 180_000), m2('Lửng', 56, 180_000), m2('Lầu 1,2,3', 168, 180_000), m2('Lầu 4', 17, 180_000)] }),
    hd('ct', 'chuthi', '2026-04-13', 35_960_000, { items: [m2('Trệt', 86, 160_000), m2('Lầu 1', 92, 160_000), m2('Lầu 2', 46.75, 160_000)] }), hd('ah', 'ahoang', '2026-08-15', 30_195_000),
    hd('an', 'anhut', '2026-10-03', 21_148_000), hd('td', 'tinhdang', '2026-10-03', 10_077_600),
  ];
  const payments = [ung('1', 'quantuyen', '2026-05-16', 7e6), ung('2', 'quantuyen', '2026-06-13', 7e6), ung('3', 'nhatinh', '2026-06-20', 44e6), ung('4', 'chuthi', '2026-03-07', 33e6), ung('5', 'ahoang', '2026-08-23', 30e6), ung('6', 'anhut', '2026-09-27', 25e6)];

  it('tổng tiền công, đã ứng, còn phải trả; ứng dư công trình này bù công trình kia', () => {
    const s = subcontractorSettlement('do', contracts, payments, Y, yes)!;
    expect(s.done).toMatchObject({ work: 166_820_600, paid: 146_000_000, remaining: 20_820_600 });
    expect(s.remaining).toBe(20_820_600);
    expect(s.done.projects.find((p) => p.projectId === 'anhut')!.remaining).toBe(-3_852_000);
    expect(s.done.projects.find((p) => p.projectId === 'quantuyen')).toMatchObject({ work: 14_540_000, paid: 14_000_000, remaining: 540_000 });
    expect(s.advances).toMatchObject({ total: 146_000_000, count: 6 });
    // Phiếu số 2 chia vào 2 hợp đồng của Quân Tuyền → vẫn là 1 dòng 7 triệu
    expect(s.advances.groups.find((g) => g.projectId === 'quantuyen')!.rows.map((r) => r.amount)).toEqual([7e6, 7e6]);
  });

  it('chưa tích đã xong: tách cả tiền công lẫn tiền ứng', () => {
    const s = subcontractorSettlement('do', contracts, payments, Y, (h) => h.id !== 'an')!;
    expect(s.open).toMatchObject({ work: 21_148_000, paid: 25_000_000 });
    expect(s.remaining).toBe(20_820_600 + 3_852_000);
    expect(s.done.paid + s.open.paid).toBe(s.advances.total);
  });

  it('dòng hạng mục luôn cộng đúng bằng giá trị hợp đồng', () => {
    const s = subcontractorSettlement('do', [...contracts, hd('x', 'khac', '2026-11-01', 10_500_000, { legacy_variation: 500_000, items: [m2('Trệt', 50, 180_000)] })], payments, Y, yes)!;
    for (const c of s.contracts) expect(c.lines.reduce((t, l) => t + (l.amount ?? 0), 0)).toBe(c.work);
    expect(s.contracts.find((c) => c.id === 'x')!.lines.at(-1)).toMatchObject({ name: 'Phát sinh / điều chỉnh tăng', amount: 2_000_000 });
  });
});

describe('vắt năm và thiếu hợp đồng', () => {
  it('hợp đồng năm trước: chỉ lấy phần còn nợ đầu kỳ, lần ứng trong kỳ', () => {
    const s = subcontractorSettlement('do', [hd('cu', 'a', '2025-10-01', 50e6)], [ung('1', 'a', '2025-11-01', 30e6), ung('2', 'a', '2026-01-10', 15e6)], Y, yes)!;
    expect(s.contracts[0]).toMatchObject({ carried: true, work: 20e6, paid: 15e6, remaining: 5e6 });
    expect(s.advances.total).toBe(15e6);
  });

  it('hợp đồng năm trước đã trả đủ thì không hiện; trả dư thì chỉ báo khi trong kỳ còn ứng', () => {
    expect(subcontractorSettlement('do', [hd('cu', 'a', '2025-10-01', 50e6)], [ung('1', 'a', '2025-11-01', 50e6)], Y, yes)).toBeNull();
    const s = subcontractorSettlement('do', [hd('cu', 'a', '2025-10-01', 50e6)], [ung('1', 'a', '2025-11-01', 52e6), ung('2', 'a', '2026-02-01', 1e6)], Y, yes)!;
    expect(s.contracts[0]).toMatchObject({ work: 0, paid: 1e6, overpaidBefore: 2e6 });
  });

  it('ứng từ năm trước cho hợp đồng ký năm nay vẫn trừ', () => {
    const s = subcontractorSettlement('do', [hd('h', 'a', '2026-01-05', 50e6)], [ung('1', 'a', '2025-12-28', 10e6)], Y, yes)!;
    expect(s.remaining).toBe(40e6);
    expect(s.advances.total).toBe(10e6);
  });

  it('ứng chưa có hợp đồng: tách riêng, không trừ thành nợ; xem 2025 thì hợp đồng 2026 chưa tính', () => {
    const cs = [hd('h', 'b', '2026-01-05', 50e6)];
    const ps = [ung('1', 'longan', '2025-05-01', 55e6), ung('2', 'b', '2025-12-28', 10e6), ung('3', 'b', '2026-02-01', 5e6)];
    const old = subcontractorSettlement('do', cs, ps, periodOf([2025]), yes)!;
    expect(old).toMatchObject({ remaining: 0, noContract: { total: 65e6 }, advances: { total: 65e6, count: 2 } });
    expect(subcontractorSettlement('do', cs, ps, Y, yes)).toMatchObject({ remaining: 35e6, noContract: { total: 0 } });
    expect(subcontractorSettlement('do', cs, ps, null, yes)).toMatchObject({ remaining: 35e6, noContract: { total: 55e6 } });
  });

  it('bỏ qua phiếu của người khác và phiếu trả NCC; mọi năm thì khớp tab Thầu phụ', () => {
    const cs = [hd('h1', 'a', '2025-01-05', 10e6), hd('h2', 'a', '2026-01-05', 20e6)];
    const ps = [ung('1', 'a', '2025-02-01', 12e6), ung('2', 'a', '2026-02-01', 5e6, { subcontract_id: 'h2' }), ung('9', 'a', '2026-02-01', 9e6, { subcontractor_id: 'ha' }), ung('8', 'a', '2026-02-01', 8e6, { kind: 'supplier_payment', subcontractor_id: null })];
    const s = subcontractorSettlement('do', cs, ps, null, yes)!;
    const tab = subcontractPayables(cs, ps);
    expect(s.contracts.map((c) => [c.id, c.paid])).toEqual(tab.map((r) => [r.subcontractId, r.paid]));
    expect(s.remaining).toBe(13e6);
    expect(subcontractorSettlement('khong-co', cs, ps, null, yes)).toBeNull();
  });
});
