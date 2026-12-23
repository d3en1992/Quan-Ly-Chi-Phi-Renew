// Xuất bảng quyết toán ra Excel: ĐÚNG 1 sheet, A4 dọc, công thức thật (sửa tiếp trên Excel vẫn tự cộng).
// Chỉ nhận CustomerDoc nên không thể lọt giá gốc / hệ số / lời (file Excel cũ còn sheet ẩn LOI NHUAN).
import type { Cell, Workbook } from 'exceljs';
import type { CustomerDoc, SummaryKey } from './model';
import { paginate, wrapLines, type PageUnit } from './paginate';

const FONT = 'Times New Roman';
const MONEY = '#,##0';
const thin = { style: 'thin' as const };
const BOX = { top: thin, left: thin, bottom: thin, right: thin };
const SHADE = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEDEDED' } };
const LAST = 7;
/** Bề rộng cột: cộng lại phải lọt khổ A4 ở tỉ lệ 100% (không nhờ "co vừa trang": khung xem trang của Excel vẫn tách cột, và chế độ đó bỏ qua ngắt trang) */
const WIDTHS = [5, 32, 6.5, 7.5, 12.5, 14, 15.5];
const LINE = 15;
/** Chiều cao dùng được của A4 (point) trừ lề trên + dưới, chừa 12 point sai số */
const PAGE_PT = 842 - 72 - 12;

export async function buildDocWorkbook(d: CustomerDoc): Promise<Workbook> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = d.company;
  wb.calcProperties.fullCalcOnLoad = true;
  const ws = wb.addWorksheet('QUYET TOAN', {
    pageSetup: { paperSize: 9, orientation: 'portrait', scale: 100, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0, footer: 0 } },
    views: [{ showGridLines: false }],
  });
  const units: (PageUnit & { row: number })[] = [{ kind: 'block', h: 0, row: 1 }];
  WIDTHS.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  let r = 1;
  const text = (row: number, c1: number, c2: number, value: string, o: { bold?: boolean; italic?: boolean; size?: number; align?: 'left' | 'center' | 'right' } = {}) => {
    if (c2 > c1) ws.mergeCells(row, c1, row, c2);
    const c = ws.getCell(row, c1);
    c.value = value;
    c.font = { name: FONT, size: o.size ?? 11, bold: o.bold, italic: o.italic };
    c.alignment = { horizontal: o.align ?? 'left', vertical: 'middle', wrapText: true };
    return c;
  };
  /** Dòng gộp ô không tự giãn chiều cao → ước theo số chữ */
  const fit = (row: number, chars: number, value: string) => { ws.getRow(row).height = LINE * wrapLines(value, chars) + 1; };

  text(r, 1, 3, d.company, { bold: true, size: 11, align: 'center' });
  text(r, 4, LAST, 'Cộng hòa xã hội chủ nghĩa Việt Nam', { bold: true, size: 11, align: 'center' });
  r++;
  text(r, 1, 3, d.docNo ? `Số: ${d.docNo}` : '', { size: 11, align: 'center' });
  text(r, 4, LAST, 'Độc lập - Tự do - Hạnh phúc', { bold: true, size: 11, align: 'center' });
  r += 2;
  text(r, 1, LAST, d.title, { bold: true, size: 17, align: 'center' });
  ws.getRow(r).height = 28;
  r++;
  for (const [k, v] of [['CHỦ ĐẦU TƯ', d.owner], ['ĐỊA CHỈ', d.address], ['HẠNG MỤC', d.scope], ['CĂN CỨ', d.basis]] as const) {
    if (!v) continue;
    const s = `${k}: ${v}`;
    text(r, 1, LAST, s, { bold: k === 'CHỦ ĐẦU TƯ' });
    fit(r, 85, s);
    r++;
  }
  r++;

  const cell = (row: number, col: number, value: Cell['value'], o: { bold?: boolean; align?: 'left' | 'center' | 'right'; fmt?: string; shade?: boolean } = {}) => {
    const c = ws.getCell(row, col);
    c.value = value;
    c.font = { name: FONT, size: 11, bold: o.bold };
    c.alignment = { horizontal: o.align ?? 'left', vertical: 'middle', wrapText: true };
    c.border = BOX;
    if (o.fmt) c.numFmt = o.fmt;
    if (o.shade) c.fill = SHADE;
    return c;
  };

  // Phần A: chừa chỗ, điền công thức sau khi biết dòng của phần chi tiết
  text(r, 1, LAST, 'A. TỔNG HỢP', { bold: true });
  r++;
  const sumHead = r++;
  const sumRow = new Map<SummaryKey, number>();
  for (const s of d.summary) sumRow.set(s.key, r++);
  text(r, 1, LAST, `Bằng chữ: ${d.words}.`, { italic: true, bold: true });
  fit(r, 78, `Bằng chữ: ${d.words}.`);
  r += 2;

  // Phần chi tiết
  let firstHead: number | null = null;
  const totals: Partial<Record<'up' | 'down', string>> = {};
  for (const side of ['up', 'down'] as const) {
    const { title, table } = d[side];
    if (!table.groups.length) continue;
    units.push({ kind: 'title', h: 0, row: r });
    text(r, 1, LAST, title, { bold: true });
    r++;
    firstHead ??= r;
    ['STT', 'Nội dung công việc', 'ĐVT', 'KL', 'Đơn giá', 'Thành tiền', 'Ghi chú'].forEach((h, i) => cell(r, i + 1, h, { bold: true, align: 'center', shade: true }));
    ws.getRow(r).height = 20;
    r++;
    const groupCells: string[] = [];
    for (const g of table.groups) {
      units.push({ kind: 'group', h: 0, row: r });
      const gr = r++;
      const from = r;
      for (const it of g.items) {
        units.push({ kind: 'item', h: 0, row: r });
        cell(r, 1, it.no, { align: 'center' });
        cell(r, 2, it.name);
        cell(r, 3, it.unit, { align: 'center' });
        cell(r, 4, it.qty, { align: 'right', fmt: Number.isInteger(it.qty) ? '#,##0' : '#,##0.###' });
        cell(r, 5, it.price, { align: 'right', fmt: MONEY });
        cell(r, 6, { formula: `ROUND(D${r}*E${r},0)`, result: it.amount }, { align: 'right', fmt: MONEY });
        cell(r, 7, it.note, { align: 'center' });
        ws.getRow(r).height = LINE * Math.max(wrapLines(it.name, 33), wrapLines(it.note, 15)) + 4;
        r++;
      }
      cell(gr, 1, g.no, { bold: true, align: 'center', shade: true });
      ws.mergeCells(gr, 2, gr, 5);
      cell(gr, 2, g.name || 'CHI TIẾT', { bold: true, shade: true });
      for (const c of [3, 4, 5]) ws.getCell(gr, c).border = BOX;
      cell(gr, 6, { formula: `SUM(F${from}:F${r - 1})`, result: g.total }, { bold: true, align: 'right', fmt: MONEY, shade: true });
      cell(gr, 7, '', { shade: true });
      ws.getRow(gr).height = 19;
      groupCells.push(`F${gr}`);
    }
    units.push({ kind: 'total', h: 0, row: r });
    ws.mergeCells(r, 1, r, 5);
    cell(r, 1, `TỔNG CỘNG (${table.groups.map((g) => g.no).join(' + ')})`, { bold: true, align: 'center', shade: true });
    for (const c of [2, 3, 4, 5]) ws.getCell(r, c).border = BOX;
    cell(r, 6, { formula: groupCells.join('+'), result: table.total }, { bold: true, align: 'right', fmt: MONEY, shade: true });
    cell(r, 7, '', { shade: true });
    ws.getRow(r).height = 20;
    totals[side] = `F${r}`;
    r += 2;
  }

  // Điền phần A
  const headCells: [number, string][] = [[1, 'STT'], [2, 'Nội dung'], [6, 'Số tiền (đồng)'], [7, 'Ghi chú']];
  const mergeLabel = (row: number) => { ws.mergeCells(row, 2, row, 5); for (const c of [3, 4, 5]) ws.getCell(row, c).border = BOX; };
  mergeLabel(sumHead);
  ws.getRow(sumHead).height = 20;
  for (const [c, h] of headCells) cell(sumHead, c, h, { bold: true, align: 'center', shade: true });
  const at = (k: SummaryKey) => (sumRow.has(k) ? `F${sumRow.get(k)}` : null);
  const base = d.kind === 'contract' ? [at('contract'), at('rounded') ?? at('up')].filter(Boolean).join('+') : at('up')!;
  const totalExpr = `${base}${at('down') ? `-${at('down')}` : ''}`;
  for (const s of d.summary) {
    const row = sumRow.get(s.key)!;
    mergeLabel(row);
    cell(row, 1, s.no ? Number(s.no) : '', { align: 'center', bold: s.strong });
    cell(row, 2, s.label, { bold: s.strong, shade: s.strong });
    let v: Cell['value'] = s.amount;
    const f = (formula: string): Cell['value'] => ({ formula, result: s.amount });
    if (s.key === 'up' && totals.up) v = f(totals.up);
    else if (s.key === 'down' && totals.down) v = f(totals.down);
    else if (s.key === 'rounded' && d.roundMode === 'auto') v = f(`ROUND(${at('up')},-5)`);
    else if (s.key === 'total' && d.kind === 'contract') v = f(totalExpr);
    else if (s.key === 'total' && d.roundMode !== 'manual') v = f(d.roundMode === 'auto' ? `ROUND(${totalExpr},-5)` : totalExpr);
    else if (s.key === 'remaining') {
      const e = `${at('total') ?? at('up')}${at('advance') ? `-${at('advance')}` : ''}${at('warranty') ? `-${at('warranty')}` : ''}`;
      v = f(`ABS(${e})`);
    }
    cell(row, 6, v, { bold: s.strong, align: 'right', fmt: MONEY, shade: s.strong });
    cell(row, 7, s.note, { align: 'center', shade: s.strong });
    ws.getRow(row).height = LINE * wrapLines(s.note, 15) + 5;
  }

  units.push({ kind: 'sign', h: 0, row: r });
  text(r, 4, LAST, d.dateText, { italic: true, align: 'center' });
  r++;
  text(r, 1, 3, 'ĐẠI DIỆN CHỦ ĐẦU TƯ', { bold: true, align: 'center' });
  text(r, 4, LAST, 'ĐẠI DIỆN ĐƠN VỊ THI CÔNG', { bold: true, align: 'center' });
  r++;
  text(r, 1, 3, '(Ký, ghi rõ họ tên)', { italic: true, size: 11, align: 'center' });
  text(r, 4, LAST, '(Ký, ghi rõ họ tên)', { italic: true, size: 11, align: 'center' });
  r += 5;
  if (firstHead) ws.pageSetup.printTitlesRow = `${firstHead}:${firstHead}`;
  ws.pageSetup.printArea = `A1:G${r}`;
  // Ghi chiều cao mọi dòng để ngắt trang đúng như bản in
  for (let i = 1; i <= r; i++) ws.getRow(i).height ??= LINE;
  units.forEach((u, i) => { for (let k = u.row; k < (units[i + 1]?.row ?? r + 1); k++) u.h += ws.getRow(k).height; });
  for (const s of paginate(units, PAGE_PT, firstHead ? ws.getRow(firstHead).height : 0).slice(1)) ws.getRow(units[s]!.row - 1).addPageBreak();
  return wb;
}

export async function downloadDocExcel(d: CustomerDoc, fileName: string): Promise<void> {
  const buf = await (await buildDocWorkbook(d)).xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${fileName}.xlsx`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
