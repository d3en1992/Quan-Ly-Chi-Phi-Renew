import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { docGroup, docItem } from '@/lib/calc';
import { buildDocWorkbook } from './export-excel';
import { docFileName, docNoFor, moveLine, toCustomerDoc, withDocDate } from './model';
import type { DocDraft } from './schema';

const header = (o = {}) => ({ company: '', title: '', owner: 'ANH PHƯỢNG', address: '80/8 Phan Đình Phùng', scope: '', basis: '', place: 'TP HCM', rounding: { mode: 'auto' as const, value: 0 }, ...o });
const phuong = (): DocDraft => ({
  project_id: 'p', kind: 'repair', status: 'draft', doc_no: '12/2026-QTSC/NH', date: '2026-12-23', header: header(), contract_value: 0, advance_amount: 40_000_000, warranty_amount: 0,
  lines: { down: [], up: [
    docGroup('CHI PHÍ NHÂN CÔNG'), docItem({ name: 'Thợ hồ', unit: 'Công', qty: 53.5, price: 700_000, base: 33_333_333, key: 'labor:tho' }), docItem({ name: 'Phụ hồ', unit: 'Công', qty: 31.5, price: 550_000, base: 14_205_000 }), docItem({ name: 'Vận chuyển', unit: 'Xe', qty: 2, price: 500_000, base: 300_000 }),
    docGroup('NHÓM TRỐNG'), docGroup('CHI PHÍ VẬT TƯ'), docItem({ name: 'Vật tư', unit: 'TB', qty: 1, price: 23_225_000, base: 23_225_000 }), docItem(),
    docGroup('CHI PHÍ QUẢN LÝ'), docItem({ name: 'Quản lý', unit: 'TB', qty: 1, price: 9_000_000, base: 0 })] },
});
const contract = (): DocDraft => ({
  ...phuong(), kind: 'contract', header: header({ rounding: { mode: 'manual', value: 12_000_000 } }), contract_value: 1_767_000_000, advance_amount: 1_600_000_000, warranty_amount: 10_000_000,
  lines: { up: [docItem({ name: 'Ốp gạch', unit: 'm2', qty: 58.405, price: 210_000 })], down: [docGroup('BỎ BỚT'), docItem({ name: 'Kệ bếp', unit: 'TB', qty: 1, price: 2_000_000 })] },
});

/** Tính lại công thức trong file như Excel (chỉ + − ROUND SUM ABS) để chắc sửa tiếp trên Excel vẫn đúng */
function evaluate(ws: ExcelJS.Worksheet, addr: string): number {
  const v = ws.getCell(addr).value as ExcelJS.CellValue;
  if (typeof v === 'number') return v;
  const f = (v as { formula: string }).formula
    .replace(/SUM\(F(\d+):F(\d+)\)/g, (_, a, b) => `(${Array.from({ length: +b - +a + 1 }, (__, i) => `F${+a + i}`).join('+')})`);
  const js = f.replace(/[A-G]\d+/g, (a) => `(${evaluate(ws, a)})`).replace(/ROUND\(/g, 'R(').replace(/ABS\(/g, 'Math.abs(');
  return Function('R', `return ${js}`)((x: number, n: number) => (n < 0 ? Math.round(x / 10 ** -n) * 10 ** -n : Math.round(x * 10 ** n) / 10 ** n)) as number;
}
async function open(d: DocDraft) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await (await buildDocWorkbook(toCustomerDoc(d))).xlsx.writeBuffer() as ArrayBuffer);
  const ws = wb.worksheets[0]!;
  const cells: { addr: string; text: string }[] = [];
  ws.eachRow((row) => row.eachCell((c) => cells.push({ addr: c.address, text: String(c.text ?? '') })));
  const amountOf = (label: RegExp) => { const c = cells.find((x) => label.test(x.text))!; return `F${c.addr.replace(/\D/g, '')}`; };
  return { wb, ws, cells, amountOf };
}

describe('file Excel gửi khách', () => {
  it('đúng 1 sheet, không sheet ẩn, không lộ số nội bộ; công thức ra 88.000.000 / 48.000.000', async () => {
    const { wb, ws, cells, amountOf } = await open(phuong());
    expect(wb.worksheets.map((w) => [w.name, w.state])).toEqual([['QUYET TOAN', 'visible']]);
    const all = cells.map((c) => c.text).join('|');
    expect(all).not.toMatch(/hệ số|giá gốc|lợi nhuận|\blời\b|labor:|33333333|14205000|NHÓM TRỐNG/i);
    expect(evaluate(ws, amountOf(/^Giá trị thi công/))).toBe(88_000_000);
    expect(evaluate(ws, amountOf(/^CÒN LẠI/))).toBe(48_000_000);
    expect(all).toContain('Bốn mươi tám triệu đồng chẵn');
    expect(all).toContain('TỔNG CỘNG (I + II + III)');
    ws.eachRow((row) => row.eachCell((c) => { if (c.formula) expect(evaluate(ws, c.address), c.address).toBe(c.result); }));
  });
  it('có hợp đồng: phát sinh làm tròn tay, giảm, bảo hành', async () => {
    const { ws, amountOf } = await open(contract());
    expect(evaluate(ws, amountOf(/^TỔNG GIÁ TRỊ CÔNG TRÌNH/))).toBe(1_777_000_000);
    expect(evaluate(ws, amountOf(/^CÒN LẠI/))).toBe(167_000_000);
    ws.eachRow((row) => row.eachCell((c) => { if (c.formula) expect(evaluate(ws, c.address), c.address).toBe(c.result); }));
  });
  it('sửa chữa làm tròn lên 100.000 và ứng dư', async () => {
    const d = phuong();
    d.lines.up[1] = docItem({ name: 'Thợ', unit: 'Công', qty: 1, price: 743_210 });
    const { ws, amountOf } = await open(d);
    expect(evaluate(ws, amountOf(/^TỔNG GIÁ TRỊ QUYẾT TOÁN/))).toBe(51_300_000);
    d.advance_amount = 60_000_000;
    const dư = await open(d);
    expect(evaluate(dư.ws, dư.amountOf(/^ĐÃ ỨNG DƯ/))).toBe(8_700_000);
  });
});

describe('hàm phụ', () => {
  it('số chứng từ = tháng/năm quyết toán + QTSC / QTCT; đổi ngày thì đổi theo, số gõ tay thì giữ', () => {
    expect(['renovation', 'small_repair', 'new_build'].map((k) => docNoFor(k, '2026-12-23'))).toEqual(['12/2026-QTSC/NH', '12/2026-QTSC/NH', '12/2026-QTCT/NH']);
    expect(withDocDate({ doc_no: '12/2026-QTSC/NH', date: '2026-12-23' }, 'renovation', '2027-01-05').doc_no).toBe('01/2027-QTSC/NH');
    expect(withDocDate({ doc_no: 'SO RIENG', date: '2026-12-23' }, 'renovation', '2027-01-05')).toEqual({ doc_no: 'SO RIENG', date: '2027-01-05' });
  });
  it('tên file không dấu', () => expect(docFileName(phuong(), 'x')).toBe('QUYET TOAN - ANH PHUONG - 2026-12-23'));
  it('dời dòng, dời cả nhóm', () => {
    const l = [docGroup('A'), docItem({ name: '1' }), docItem({ name: '2' }), docGroup('B'), docItem({ name: '3' })];
    const n = (x: typeof l) => x.map((y) => y.name).join('');
    expect(n(moveLine(l, 1, 3))).toBe('A21B3');
    expect(n(moveLine(l, 4, 1))).toBe('A312B');
    expect(n(moveLine(l, 0, 5))).toBe('B3A12');
    expect(n(moveLine(l, 3, 1))).toBe('A12B3');
  });
});
