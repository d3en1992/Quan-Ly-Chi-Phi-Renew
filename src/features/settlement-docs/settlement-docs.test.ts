import ExcelJS from 'exceljs';
import { describe, expect, it } from 'vitest';
import { docGroup, docItem } from '@/lib/calc';
import { buildDocWorkbook } from './export-excel';
import { setDocCell } from './DocGrid';
import { advanceKnown, docFileName, docNoFor, moveLine, stepTarget, toCustomerDoc, withDocDate } from './model';
import { paginate, wrapLines, type PageUnit } from './paginate';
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
  it('người không có quyền Thu tiền: file dừng ở tổng giá trị, không có số đã ứng, còn lại', async () => {
    for (const d of [contract(), phuong()]) {
      expect(d.advance_amount).toBeGreaterThan(0);
      expect(advanceKnown(d, true)).toBe(true);
      expect(advanceKnown(d, false)).toBe(false);
      expect(advanceKnown({ ...d, header: { ...d.header, advanceFrom: 'hand' } }, false)).toBe(true);
      const doc = toCustomerDoc(d, false);
      expect(doc.summary.map((s) => s.key)).not.toContain('advance');
      expect(doc.summary.map((s) => s.key)).not.toContain('remaining');
      expect(doc.summary.find((s) => s.key === 'total')!.amount).toBeGreaterThan(0);
      const wb = await buildDocWorkbook(doc), ws = wb.worksheets[0]!;
      let text = '';
      ws.eachRow((row) => row.eachCell((c) => { text += ` ${c.text}`; if (c.formula) expect(evaluate(ws, c.address), c.address).toBe(c.result); }));
      expect(text).not.toMatch(/ỨNG|đã ứng|CÒN LẠI/);
      expect(text).not.toContain(String(d.advance_amount));
    }
  });
  it('mục cuối cao hơn cả trang thì không vỡ', () => {
    expect(paginate([{ kind: 'block', h: 100 }, { kind: 'sign', h: 900 }], 300, 10).every((i) => i < 2)).toBe(true);
    expect(paginate([{ kind: 'sign', h: 900 }], 300, 10)).toEqual([0]);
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

const it1 = (name: string, unit: string, qty: number, price: number, note = '') => docItem({ name, unit, qty, price, note });
/** Bảng nhà A Nhựt 23/12/2026: in vừa hết nội dung trang 1, ô ký bị đẩy trơ sang trang 2 */
const nhut = (): DocDraft => ({
  ...phuong(), kind: 'contract', header: header({ owner: 'A NHỰT', address: '205/15A Thoại Ngọc Hầu, P Phú Thạnh, HCM', basis: 'Hợp đồng số …… ngày 25/07/2026', rounding: { mode: 'none', value: 0 } }),
  contract_value: 728_400_000, advance_amount: 700_000_000, warranty_amount: 10_000_000,
  lines: { down: [], up: [
    docGroup('PHẦN THÔ'), it1('Thay đổi WC lầu 2', 'tb', 1, 5e6), it1('Thay đổi đổ thêm gờ bê tông lầu 2, đụt và sửa lại gờ trang trí mặt tiền, đụt và tô lại cạnh gờ cửa chính hông', 'tb', 1, 4e6), it1('Nhân công khoan rút lõi bê tông thi công ống cầu lại WC', 'tb', 1, 3e6), it1('Nhân công phát sinh lắp đặt thiết bị điện, máy rửa chén, các thiết bị điện phát sinh khác', 'tb', 1, 5e6), it1('1 xe ba gát dọn rác bên hông do người dân bỏ nhờ', 'tb', 1, 9e5, 'HĐ đính kèm'),
    docGroup('CHI PHÍ VẬT TƯ MUA GIÚP'), it1('Bồn nằm 700L inox, Máy NLMT 130L', 'tb', 1, 10.4e6, 'HĐ đính kèm'),
    docGroup('ỐP LÁT GẠCH'), it1('Nhân công ốp lát gạch bậc và len cầu thang', 'Công', 18, 7e5), it1('Vật tư keo + vữa làm cầu thang', 'tb', 1, 2e6)] },
});

describe('ngắt trang', () => {
  const u = (s: string): PageUnit[] => [...s].map((c) => ({ kind: ({ B: 'block', T: 'title', G: 'group', i: 'item', S: 'total', K: 'sign' } as const)[c]!, h: c === 'B' ? 40 : c === 'K' ? 20 : 5 }));
  it('đủ 1 trang thì không ngắt', () => expect(paginate(u('BTGiiSK'), 100, 5)).toEqual([0]));
  it('ô ký tràn: kéo 2 nhóm cuối xuống cùng', () => expect(paginate(u('BTGiiGiGiSK'), 95, 5)).toEqual([0, 5]));
  it('chỉ có 1 nhóm dài: kéo 3 dòng cuối xuống cùng tổng và ô ký', () => {
    const x = u('BTGiiiiiiiiSK');
    expect(paginate(x, 100, 5)).toEqual([0, 8]);
  });
  it('bảng dài: mọi trang vừa khổ, không trơ tên nhóm cuối trang, dòng tổng không đứng đầu trang', () => {
    const x = u(`BT${'Giiiiiii'.repeat(9)}STGiiSK`), p = paginate(x, 100, 5);
    p.forEach((s, i) => {
      const part = x.slice(s, p[i + 1] ?? x.length);
      expect(part.reduce((a, b) => a + b.h, 0)).toBeLessThanOrEqual(100);
      expect(part[0]!.kind).not.toBe('total');
      if (i < p.length - 1) expect(['group', 'title']).not.toContain(part.at(-1)!.kind);
    });
  });
  it('Excel nhà A Nhựt: cột lọt khổ A4, sang trang 2 ở CHI PHÍ VẬT TƯ MUA GIÚP, không chữ đầu / chân trang', async () => {
    const wb = await buildDocWorkbook(toCustomerDoc(nhut())), ws = wb.worksheets[0]!;
    const px = [1, 2, 3, 4, 5, 6, 7].reduce((s, c) => s + Math.trunc(ws.getColumn(c).width! * 7 + 5), 0);
    expect((px / 96) * 2.54).toBeLessThan(21 - 0.8 * 2.54 - 0.5);
    const breaks = (ws as unknown as { rowBreaks: { id: number }[] }).rowBreaks;
    expect(breaks).toHaveLength(1);
    expect(ws.getCell(breaks[0]!.id + 1, 2).value).toBe('CHI PHÍ VẬT TƯ MUA GIÚP');
    expect(ws.headerFooter?.oddFooter ?? '').toBe('');
    if (process.env.XUAT_MAU) await wb.xlsx.writeFile(process.env.XUAT_MAU);
  });
  it('đếm hàng khi xuống dòng', () => expect([wrapLines('', 10), wrapLines('mot hai ba', 10), wrapLines('mot hai bon', 10), wrapLines('a'.repeat(25), 10)]).toEqual([1, 1, 2, 3]));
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
    // Nút Dời lên / xuống trên điện thoại (H-13): nhóm phải nhảy qua cả nhóm bên cạnh
    const step = (at: number, dir: -1 | 1) => n(moveLine(l, at, stepTarget(l, at, dir)));
    expect([step(0, 1), step(3, -1), step(1, 1), step(2, -1), step(0, -1), step(3, 1)]).toEqual(['B3A12', 'B3A12', 'A21B3', 'A21B3', 'A12B3', 'A12B3']);
  });
  it('gõ đơn vị có dấu cách', () => expect(setDocCell(docItem({ unit: 'bộ' }), 'unit', 'bộ ').type === 'item' && setDocCell(docItem(), 'unit', 'bộ cửa')).toMatchObject({ unit: 'bộ cửa' }));
});
