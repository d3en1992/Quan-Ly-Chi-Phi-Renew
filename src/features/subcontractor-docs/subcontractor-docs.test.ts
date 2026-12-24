import { describe, expect, it } from 'vitest';
import { periodOf, subcontractorSettlement, type CalcPayment, type SettlementContract } from '@/lib/calc';
import { buildSubDocWorkbook } from './export-excel';
import { defaultDone } from './done-marks';
import { subDocFileName, toSubDoc } from './model';
import { mergeSamePerson } from './same-person';

const c = (id: string, project_id: string, value: number, o: Partial<SettlementContract> = {}): SettlementContract => ({ id, project_id, subcontractor_id: 's', date: '2026-04-10', value, legacy_variation: 0, description: 'Nhân công sơn nước', ...o });
const p = (id: string, project_id: string, amount: number, date = '2026-06-20'): CalcPayment => ({ id, kind: 'advance', project_id, subcontractor_id: 's', date, amount, note: `Ứng ${id}` });
const contracts = [c('1', 'Nhà Tình', 11_520_000, { items: [{ name: 'Trệt', donVi: 'm2', sl: 64, donGia: 180_000 }] }), c('2', 'A Nhựt', 21_148_000), c('3', 'Đang làm', 50e6)];
const payments = [p('a', 'Nhà Tình', 10e6), p('b', 'A Nhựt', 25e6), p('c', 'Đang làm', 5e6), p('d', 'Long An', 3e6)];
const make = (done: (h: SettlementContract) => boolean = (h) => h.id !== '3') =>
  toSubDoc(subcontractorSettlement('s', contracts, payments, periodOf([2026]), done)!, { name: 'TPSN ĐỎ', projectName: (x) => x, period: periodOf([2026]), today: '2026-12-25' });

describe('một người hai tên', () => {
  const names = [{ id: 'd', name: 'TP THẠCH CAO ĐẲNG' }, { id: 'a', name: 'TP THẠCH CAO A ĐẲNG' }, { id: 's', name: 'TPSN ĐỎ' }];
  it('Đẳng và A Đẳng tính gộp, người khác giữ nguyên; năm 2026: chuyển sang 45.530.000 + công 39.460.000 − ứng 39.460.000', () => {
    const { people, personId } = mergeSamePerson(names);
    expect(people.map((p) => [p.id, p.merged])).toEqual([['d', ['TP THẠCH CAO A ĐẲNG']], ['s', []]]);
    expect([personId('a'), personId('d'), personId('s'), personId(null)]).toEqual(['d', 'd', 's', null]);
    const h = (id: string, sub: string, project_id: string, date: string, value: number) => c(id, project_id, value, { subcontractor_id: personId(sub)!, date });
    const u = (id: string, sub: string, project_id: string, date: string, amount: number) => ({ ...p(id, project_id, amount, date), subcontractor_id: personId(sub) });
    const s = subcontractorSettlement('d', [h('1', 'a', 'Quân Tuyền', '2026-05-04', 12_580_000), h('2', 'd', 'A Diện', '2025-12-27', 45_530_000), h('3', 'd', 'Chú Thỉ', '2026-05-29', 26_880_000)],
      [u('1', 'a', 'Quân Tuyền', '2026-05-16', 12_580_000), u('2', 'd', 'Chú Thỉ', '2026-07-18', 26_880_000)], periodOf([2026]), () => true)!;
    expect(s.done).toMatchObject({ work: 84_990_000, paid: 39_460_000, remaining: 45_530_000 });
  });
  it('chỉ còn 1 tên (đã gộp trong kho) thì không đổi gì', () => {
    expect(mergeSamePerson(names.slice(0, 1)).people).toEqual([{ id: 'd', name: 'TP THẠCH CAO ĐẲNG', merged: [] }]);
    expect(mergeSamePerson(names.slice(1, 2)).personId('a')).toBe('a');
  });
});

describe('tờ quyết toán thầu phụ', () => {
  it('tổng hợp: ứng dư, phần đang làm và chưa có hợp đồng để riêng', () => {
    const d = make();
    expect(d.title).toBe('BẢNG QUYẾT TOÁN THẦU PHỤ NĂM 2026');
    expect(d.summary.map((s) => [s.key, s.amount])).toEqual([['work', 32_668_000], ['paid', 35e6], ['remaining', 2_332_000], ['openPaid', 5e6], ['loosePaid', 3e6], ['allPaid', 43e6]]);
    expect(d.summary[2]!.label).toBe('ĐÃ ỨNG DƯ');
    expect(d.sections.map((s) => s.title.slice(0, 2)).concat(d.advances.title.slice(0, 2))).toEqual(['B.', 'C.', 'D.']);
  });

  it('tên file không dấu; công trình hoàn thành thì mặc định đã xong', () => {
    expect(subDocFileName(['TPSN ĐỎ'], periodOf([2026]))).toBe('QUYET TOAN THAU PHU 2026 - TPSN DO');
    expect(subDocFileName(['A', 'B'], periodOf([2025, 2026]))).toBe('QUYET TOAN THAU PHU 2025 2026 - 2 NGUOI');
    expect([defaultDone('completed'), defaultDone('closed'), defaultDone('active'), defaultDone(undefined)]).toEqual([true, true, false, false]);
  });

  it('Excel: mỗi người 1 sheet, công thức cộng ra đúng số', async () => {
    const wb = await buildSubDocWorkbook([make(), make()]);
    expect(wb.worksheets.map((s) => s.name)).toEqual(['TPSN ĐỎ', 'TPSN ĐỎ (2)']);
    const ws = wb.worksheets[0]!;
    // Tính lại mọi công thức (chỉ gồm + − × SUM ROUND ABS) rồi so với số ghi sẵn
    const value = (ref: string): number => {
      const v = ws.getCell(ref).value;
      if (v && typeof v === 'object' && 'formula' in v) return evalF(v.formula as string);
      return typeof v === 'number' ? v : 0;
    };
    const evalF = (src: string): number => {
      const js = src
        .replace(/SUM\(([A-Z])(\d+):[A-Z](\d+)\)/g, (_, col: string, a: string, b: string) => `(${Array.from({ length: Number(b) - Number(a) + 1 }, (_x, i) => value(`${col}${Number(a) + i}`)).join('+')})`)
        .replace(/\b([A-Z])(\d+)\b/g, (m) => `(${value(m)})`).replace(/ROUND\((.*),0\)/g, 'Math.round($1)').replace(/ABS\(/g, 'Math.abs(');
      return new Function(`return ${js}`)() as number;
    };
    let n = 0;
    ws.eachRow((row) => row.eachCell((cell) => {
      const v = cell.value;
      if (cell.master === cell && v && typeof v === 'object' && 'formula' in v) { n++; expect(evalF(v.formula as string), `${cell.address} ${v.formula}`).toBe(v.result); }
    }));
    expect(n).toBeGreaterThan(15);
  });
});
