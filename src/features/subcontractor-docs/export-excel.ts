// Xuất quyết toán thầu phụ ra Excel: mỗi người 1 sheet A4 dọc, công thức thật. Chỉ nhận SubDoc nên không có số nội bộ.
import type { Cell, Workbook } from 'exceljs';
import { sheetName } from '@/lib/export/ten-file';
import { paginate, wrapLines, type PageUnit } from '@/features/settlement-docs/paginate';
import type { SubDoc, SubDocSummaryKey } from './model';

const FONT = 'Times New Roman';
const MONEY = '#,##0';
const thin = { style: 'thin' as const };
const BOX = { top: thin, left: thin, bottom: thin, right: thin };
const SHADE = { type: 'pattern' as const, pattern: 'solid' as const, fgColor: { argb: 'FFEDEDED' } };
const LAST = 8;
/** Cộng lại lọt khổ A4 ở tỉ lệ 100% (như bảng quyết toán khách) */
const WIDTHS = [5, 26, 6, 7, 11.5, 12.5, 12.5, 12.5];
const LINE = 15;
const PAGE_PT = 842 - 72 - 12;
type Opt = { bold?: boolean; italic?: boolean; align?: 'left' | 'center' | 'right'; money?: boolean; shade?: boolean; fmt?: string };

export async function buildSubDocWorkbook(docs: readonly SubDoc[]): Promise<Workbook> {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = docs[0]?.company ?? '';
  wb.calcProperties.fullCalcOnLoad = true;
  const used = new Set<string>();
  for (const d of docs) addSheet(wb, d, sheetName(d.name, used));
  return wb;
}

function addSheet(wb: Workbook, d: SubDoc, name: string) {
  const ws = wb.addWorksheet(name, {
    pageSetup: { paperSize: 9, orientation: 'portrait', scale: 100, horizontalCentered: true, margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0, footer: 0 } },
    views: [{ showGridLines: false }],
  });
  WIDTHS.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
  const units: (PageUnit & { row: number })[] = [{ kind: 'block', h: 0, row: 1 }];
  const unit = (kind: PageUnit['kind'], row: number) => units.push({ kind, h: 0, row });
  let r = 1;
  const text = (c1: number, c2: number, value: string, o: { bold?: boolean; italic?: boolean; size?: number; align?: 'left' | 'center' | 'right' } = {}) => {
    ws.mergeCells(r, c1, r, c2);
    const c = ws.getCell(r, c1);
    c.value = value;
    c.font = { name: FONT, size: o.size ?? 11, bold: o.bold, italic: o.italic };
    c.alignment = { horizontal: o.align ?? 'left', vertical: 'middle', wrapText: true };
  };
  /** Ô có viền, gộp từ cột c1 tới c2 */
  const cell = (row: number, c1: number, c2: number, value: Cell['value'], o: Opt = {}) => {
    if (c2 > c1) ws.mergeCells(row, c1, row, c2);
    for (let k = c1; k <= c2; k++) ws.getCell(row, k).border = BOX;
    const c = ws.getCell(row, c1);
    c.value = value;
    c.font = { name: FONT, size: 11, bold: o.bold, italic: o.italic };
    c.alignment = { horizontal: o.money ? 'right' : o.align ?? 'left', vertical: 'middle', wrapText: !o.money };
    if (o.money) c.numFmt = o.fmt ?? MONEY;
    if (o.shade) c.fill = SHADE;
  };
  const f = (formula: string, result: number): Cell['value'] => ({ formula, result });
  const head = (row: number, cols: readonly [number, number, string][]) => { for (const [a, b, t] of cols) cell(row, a, b, t, { bold: true, align: 'center', shade: true }); ws.getRow(row).height = 20; };
  const G = { bold: true, shade: true } as const;

  text(1, 3, d.company, { bold: true, align: 'center' });
  ws.unMergeCells(r, 1, r, 3);
  ws.mergeCells(r, 1, r + 1, 3); // tên công ty dài, cần 2 dòng
  text(4, LAST, 'Cộng hòa xã hội chủ nghĩa Việt Nam', { bold: true, align: 'center' });
  r++;
  text(4, LAST, 'Độc lập - Tự do - Hạnh phúc', { bold: true, align: 'center' });
  r += 2;
  text(1, LAST, d.title, { bold: true, size: 16, align: 'center' });
  ws.getRow(r).height = 28;
  r++;
  text(1, LAST, `THẦU PHỤ: ${d.name}`, { bold: true });
  r += 2;
  text(1, LAST, 'A. TỔNG HỢP', { bold: true });
  r++;
  head(r++, [[1, 5, 'Nội dung'], [6, 6, 'Số tiền'], [7, LAST, 'Ghi chú']]);
  const sumRow = new Map<SubDocSummaryKey, number>();
  for (const s of d.summary) sumRow.set(s.key, r++);
  text(1, LAST, `Bằng chữ: ${d.words}.`, { bold: true, italic: true });
  ws.getRow(r).height = LINE * wrapLines(`Bằng chữ: ${d.words}.`, 78) + 1;
  r += 2;

  const totalRow = new Map<'done' | 'open' | 'advances', number>();
  for (const sec of d.sections) {
    unit('title', r);
    text(1, LAST, sec.title, { bold: true });
    r++;
    head(r++, [[1, 1, 'STT'], [2, 2, 'Công trình, công việc'], [3, 3, 'ĐVT'], [4, 4, 'KL'], [5, 5, 'Đơn giá'], [6, 6, 'Tiền công'], [7, 7, 'Đã ứng'], [8, 8, 'Còn lại']]);
    const groupRows: number[] = [];
    for (const g of sec.groups) {
      unit('group', r);
      const gr = r++;
      groupRows.push(gr);
      for (const l of g.lines) {
        unit('item', r);
        cell(r, 1, 1, '');
        if (l.amount === null) {
          cell(r, 2, LAST, l.name, { italic: true });
          ws.getRow(r).height = LINE * wrapLines(l.name, 88) + 4;
        } else {
          const byQty = l.qty !== null && l.price !== null;
          cell(r, 2, 2, l.name);
          cell(r, 3, 3, l.unit, { align: 'center' });
          cell(r, 4, 4, l.qty, { money: true, fmt: Number.isInteger(l.qty ?? 0) ? MONEY : '#,##0.###' });
          cell(r, 5, 5, l.price, { money: true });
          cell(r, 6, 6, byQty ? f(`ROUND(D${r}*E${r},0)`, l.amount) : l.amount, { money: true });
          cell(r, 7, 7, ''); cell(r, 8, 8, '');
          ws.getRow(r).height = LINE * wrapLines(l.name, 26) + 4;
        }
        r++;
      }
      cell(gr, 1, 1, g.no, { ...G, align: 'center' });
      cell(gr, 2, 5, g.project, G);
      cell(gr, 6, 6, f(`SUM(F${gr + 1}:F${r - 1})`, g.work), { ...G, money: true });
      cell(gr, 7, 7, g.paid, { ...G, money: true });
      cell(gr, 8, 8, f(`F${gr}-G${gr}`, g.remaining), { ...G, money: true });
      ws.getRow(gr).height = 19;
    }
    unit('total', r);
    cell(r, 1, 5, 'TỔNG CỘNG', { ...G, align: 'center' });
    for (const [k, col, v] of [[6, 'F', sec.work], [7, 'G', sec.paid], [8, 'H', sec.remaining]] as const) cell(r, k, k, f(groupRows.map((x) => `${col}${x}`).join('+'), v), { ...G, money: true });
    ws.getRow(r).height = 20;
    totalRow.set(sec.key, r);
    r += 2;
  }

  if (d.advances.groups.length) {
    unit('title', r);
    text(1, LAST, d.advances.title, { bold: true });
    r++;
    head(r++, [[1, 1, 'STT'], [2, 4, 'Công trình, nội dung'], [5, 5, 'Ngày'], [6, LAST, 'Số tiền']]);
    const groupRows: number[] = [];
    for (const g of d.advances.groups) {
      unit('group', r);
      const gr = r++;
      groupRows.push(gr);
      for (const x of g.rows) {
        unit('item', r);
        cell(r, 1, 1, x.no, { align: 'center' });
        cell(r, 2, 4, x.note);
        cell(r, 5, 5, x.date, { align: 'center' });
        cell(r, 6, LAST, x.amount, { money: true });
        ws.getRow(r).height = LINE * wrapLines(x.note, 40) + 4;
        r++;
      }
      cell(gr, 1, 1, g.no, { ...G, align: 'center' });
      cell(gr, 2, 5, g.project, G);
      cell(gr, 6, LAST, f(`SUM(F${gr + 1}:F${r - 1})`, g.total), { ...G, money: true });
      ws.getRow(gr).height = 19;
    }
    unit('total', r);
    cell(r, 1, 5, 'TỔNG TIỀN ĐÃ ỨNG', { ...G, align: 'center' });
    cell(r, 6, LAST, f(groupRows.map((x) => `F${x}`).join('+'), d.advances.total), { ...G, money: true });
    ws.getRow(r).height = 20;
    totalRow.set('advances', r);
    r += 2;
  }

  const at = (key: 'done' | 'open' | 'advances', col: string) => (totalRow.has(key) ? `${col}${totalRow.get(key)}` : null);
  const formula: Record<SubDocSummaryKey, string | null> = {
    work: at('done', 'F'), paid: at('done', 'G'), remaining: `ABS(F${sumRow.get('work')}-F${sumRow.get('paid')})`,
    openPaid: at('open', 'G'), loosePaid: null, allPaid: at('advances', 'F'),
  };
  for (const s of d.summary) {
    const row = sumRow.get(s.key)!, o: Opt = { bold: s.strong, shade: s.strong }, e = formula[s.key];
    cell(row, 1, 5, s.label, o);
    cell(row, 6, 6, e ? f(e, s.amount) : s.amount, { ...o, money: true });
    cell(row, 7, LAST, s.note, { ...o, align: 'center' });
    ws.getRow(row).height = 20;
  }

  unit('sign', r);
  text(4, LAST, d.dateText, { italic: true, align: 'center' });
  r++;
  text(1, 3, 'THẦU PHỤ', { bold: true, align: 'center' });
  text(4, LAST, 'ĐẠI DIỆN CÔNG TY', { bold: true, align: 'center' });
  r++;
  text(1, 3, '(Ký, ghi rõ họ tên)', { italic: true, align: 'center' });
  text(4, LAST, '(Ký, ghi rõ họ tên)', { italic: true, align: 'center' });
  r += 5;
  ws.pageSetup.printArea = `A1:H${r}`;
  for (let i = 1; i <= r; i++) ws.getRow(i).height ??= LINE;
  units.forEach((u, i) => { for (let k = u.row; k < (units[i + 1]?.row ?? r + 1); k++) u.h += ws.getRow(k).height; });
  for (const s of paginate(units, PAGE_PT, 0).slice(1)) ws.getRow(units[s]!.row - 1).addPageBreak();
}

export async function downloadSubDocExcel(docs: readonly SubDoc[], fileName: string): Promise<void> {
  const buf = await (await buildSubDocWorkbook(docs)).xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a');
  a.href = url; a.download = `${fileName}.xlsx`; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
