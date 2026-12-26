// BẢNG CHI TIẾT sửa trực tiếp như tờ giấy (máy tính / máy tính bảng), cùng hệ lưới Google Sheet của app.
// Cột nền vàng (giá gốc, lời) là số NỘI BỘ: chỉ hiện ở đây, không có trong file tải về và bản in.
import { useRef, useState, type KeyboardEvent, type SetStateAction, type TextareaHTMLAttributes } from 'react';
import { Button, Icon } from '@/components/ui/button';
import { cleanMoney, cleanQuantity, sheetCellClass, useSheetGrid } from '@/components/ui/sheet-grid';
import { signedMoney } from '@/components/ui/data';
import { docGroupTotals, docItem, docLineAmount, docLinesTotal, moneyDiff, roman, type DocLine } from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { moveLine } from './model';
import type { PriceHint } from './price-seeds';

const COLS = ['name', 'unit', 'qty', 'price', 'note'] as const;
type Col = (typeof COLS)[number];
const LABEL: Record<Col, string> = { name: 'Nội dung', unit: 'ĐVT', qty: 'Khối lượng', price: 'Đơn giá', note: 'Ghi chú' };
const num = (raw: string) => Number(cleanQuantity(raw).replace(',', '.')) || 0;
export const qtyText = (n: number) => (n ? String(n).replace('.', ',') : '');

/** Ghi 1 ô; sửa khối lượng / đơn giá của dòng lấy từ chi phí thì đánh dấu đã sửa tay */
export function setDocCell(l: DocLine, col: Col, raw: string): DocLine {
  if (col === 'name') return { ...l, name: raw };
  if (l.type === 'group') return l;
  if (col === 'unit') return { ...l, unit: raw };
  if (col === 'note') return { ...l, note: raw };
  if (col === 'qty') return { ...l, qty: num(raw), edited: true };
  return { ...l, price: cleanMoney(raw), edited: true };
}
const cellText = (l: DocLine, col: Col): string =>
  col === 'name' ? l.name : l.type === 'group' ? '' : col === 'qty' ? qtyText(l.qty) : col === 'price' ? (l.price ? String(l.price) : '') : l[col];

export function applyHint(l: DocLine, h: PriceHint): DocLine {
  return { ...l, name: h.name, unit: h.unit, price: h.price, qty: l.qty || 1, edited: true };
}

/** Ô chữ tự xuống hàng, dòng tự cao theo nội dung: bản chép ẩn giữ chiều cao, textarea phủ đúng lên trên. */
function WrapCell({ className, value, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { value: string }) {
  const box = cn('col-start-1 row-start-1 block min-h-[38px] w-full min-w-0 whitespace-pre-wrap [overflow-wrap:anywhere] px-2 py-[9px] text-[14px] leading-5 max-lg:min-h-[46px] max-lg:py-[13px]', className);
  return (
    <span className="grid min-w-0">
      <span aria-hidden className={cn(box, 'pointer-events-none invisible')}>{`${value}\u200b`}</span>
      <textarea rows={1} value={value} className={cn(box, 'h-full resize-none overflow-hidden bg-transparent text-fg outline-none placeholder:text-faint')} {...rest} />
    </span>
  );
}

type Props = { lines: DocLine[]; onChange: (v: DocLine[]) => void; disabled?: boolean; internal: boolean; hints: readonly PriceHint[]; onSave: () => void; testId: string };

export function DocGrid({ lines, onChange, disabled, internal, hints, onSave, testId }: Props) {
  const tableRef = useRef<HTMLTableElement>(null);
  const latest = useRef(lines);
  latest.current = lines;
  const setLines = (v: SetStateAction<DocLine[]>) => {
    if (disabled) return;
    const next = typeof v === 'function' ? v(latest.current) : v;
    latest.current = next;
    onChange(next);
  };
  const [buf, setBuf] = useState<{ id: string; col: Col; text: string } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const grid = useSheetGrid<DocLine>({
    rows: lines, setRows: setLines, colCount: COLS.length, tableRef, onSave,
    cellText: (l, c) => cellText(l, COLS[c]!),
    paste: (rows, matrix, r0, c0) => {
      const out = [...rows];
      while (out.length < r0 + matrix.length) out.push(docItem());
      matrix.forEach((cells, i) => {
        let l = out[r0 + i]!;
        cells.forEach((raw, j) => { const col = COLS[c0 + j]; if (col) l = setDocCell(l, col, raw); });
        out[r0 + i] = l;
      });
      return out;
    },
    clear: (l, c) => setDocCell(l, COLS[c]!, ''),
    newRow: () => docItem(),
    suggest: (c) => (COLS[c] === 'name' ? { items: hints.map((h) => ({ id: h.name, name: h.name })), label: 'Việc hay làm (kèm đơn giá)', free: true } : null),
    onPick: (r, _c, name) => {
      const h = hints.find((x) => x.name === name);
      if (h) setLines((xs) => xs.map((x, i) => (i !== r ? x : x.type === 'group' ? { ...x, name } : applyHint(x, h))));
    },
  });
  const totals = docGroupTotals(lines);
  let g = 0, no = 0;
  const input = 'block h-[38px] w-full min-w-0 truncate bg-transparent px-2 text-[14px] text-fg outline-none placeholder:text-faint max-lg:h-[46px]';
  const inner = 'num !bg-warn-soft text-right text-[12.5px]';
  const drop = (to: number) => { if (drag !== null) { grid.snapshot(); setLines((xs) => moveLine(xs, drag, to)); } setDrag(null); setOver(null); };

  return (
    <div className="tbl rounded-lg border border-line">
      <table ref={tableRef} data-testid={testId} className="!w-full table-fixed select-none [&_th]:border-r [&_th]:border-line-soft [&_tr>*:last-child]:border-r-0"
        style={{ minWidth: internal ? 960 : 800 }} onCopy={grid.onCopy} onPaste={(e) => { setBuf(null); grid.onPaste(e, (c) => COLS[c] === 'name' || COLS[c] === 'note'); }}>
        <colgroup>
          <col style={{ width: 52 }} /><col /><col style={{ width: 58 }} /><col style={{ width: 82 }} /><col style={{ width: 104 }} /><col style={{ width: 116 }} /><col style={{ width: 130 }} />
          {internal ? <><col style={{ width: 104 }} /><col style={{ width: 104 }} /></> : null}
          <col style={{ width: 36 }} />
        </colgroup>
        <thead>
          <tr>
            <th className="!px-0 !text-center">STT</th><th>Nội dung công việc</th><th>ĐVT</th><th className="!text-right">Khối lượng</th><th className="!text-right">Đơn giá</th><th className="!text-right">Thành tiền</th><th>Ghi chú</th>
            {internal ? <><th className="!bg-warn-soft !text-right">Giá gốc</th><th className="!bg-warn-soft !text-right">Lời</th></> : null}
            <th />
          </tr>
        </thead>
        <tbody>
          {lines.map((l, r) => {
            const isG = l.type === 'group';
            if (isG) { g++; no = 0; } else no++;
            const amount = isG ? totals.get(l.id) ?? 0 : docLineAmount(l);
            const cell = (col: Col, c: number) => {
              const right = col === 'qty' || col === 'price';
              const shown = buf && buf.id === l.id && buf.col === col ? buf.text : col === 'price' && !isG ? (l.price ? formatMoney(l.price) : '') : cellText(l, col);
              const locked = disabled || (isG && col !== 'name');
              const wrap = col === 'name' || col === 'note';
              const common = {
                'data-r': r, 'data-c': c, 'aria-label': `${LABEL[col]} ${r + 1}`, autoComplete: 'off', spellCheck: false, readOnly: locked, value: shown,
                placeholder: isG && col === 'name' ? 'TÊN NHÓM' : undefined,
                onChange: (e: { target: { value: string } }) => {
                  const v = wrap ? e.target.value.replace(/[\r\n]+/g, ' ') : e.target.value;
                  if (col === 'qty') setBuf({ id: l.id, col, text: cleanQuantity(v) });
                  setLines((xs) => xs.map((x) => (x.id === l.id ? setDocCell(x, col, v) : x)));
                  if (col === 'name') grid.cellTyped(r, c, v);
                },
                onFocus: () => grid.cellFocus(r, c), onBlur: () => { setBuf(null); if (col === 'unit' && l.type === 'item' && l.unit !== l.unit.trim()) setLines((xs) => xs.map((x) => (x.id === l.id && x.type === 'item' ? { ...x, unit: x.unit.trim() } : x))); grid.cellBlur(r, c); },
                onKeyDown: (e: KeyboardEvent<HTMLElement>) => { if (grid.handleKey(e, r, c)) setBuf(null); },
              };
              return (
                <td key={col} className={sheetCellClass({ inRange: grid.inRange(r, c), multi: grid.multi, active: grid.isActive(r, c), fill: grid.inFill(r, c) })} {...grid.cellMouse(r, c)}
                  onClick={(e) => { if (e.target === e.currentTarget) e.currentTarget.querySelector<HTMLElement>('[data-r]')?.focus(); }}>
                  {wrap ? <WrapCell {...common} className={isG ? 'font-bold' : undefined} />
                    : <input {...common} inputMode={right ? (col === 'price' ? 'numeric' : 'decimal') : undefined} className={cn(input, right && 'num text-right')} title={shown || undefined} />}
                  {disabled ? null : grid.fillHandle(r, c)}
                </td>
              );
            };
            return (
              <tr key={l.id} data-line={l.key || undefined} className={cn(isG && '[&>td]:bg-surface-2', drag === r && 'opacity-40', over === r && drag !== null && '[&>td]:!border-t-2 [&>td]:!border-t-accent')}
                onDragOver={(e) => { if (drag !== null) { e.preventDefault(); setOver(r); } }} onDrop={(e) => { e.preventDefault(); drop(r); }}>
                <td className={cn('!px-0 !py-0 text-center text-[12px]', isG ? 'font-bold' : 'text-faint')}>
                  <span className="flex items-center justify-center">
                    {disabled ? null : <span draggable title="Kéo để dời dòng / cả nhóm" className="cursor-grab text-faint" onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); setDrag(r); }} onDragEnd={() => { setDrag(null); setOver(null); }}><Icon name="drag_indicator" className="!text-[16px]" /></span>}
                    {isG ? roman(g) : no}
                  </span>
                </td>
                {cell('name', 0)}{cell('unit', 1)}{cell('qty', 2)}{cell('price', 3)}
                <td className={cn('num text-right', isG && 'font-bold')} data-testid={l.key ? `amt-${l.key}` : undefined}>{formatMoney(amount)}</td>
                {cell('note', 4)}
                {internal ? (
                  <>
                    <td className={inner}>{isG ? '' : l.base === null ? <span className="text-faint">chưa có</span> : formatMoney(l.base)}</td>
                    <td className={inner}>{isG || l.base === null ? '' : signedMoney(moneyDiff(amount, l.base))}</td>
                  </>
                ) : null}
                <td className="!p-0 text-center">{disabled ? null : <Button size="icon" variant="ghost-danger" tabIndex={-1} aria-label={`Xóa dòng ${r + 1}`} onClick={() => { grid.snapshot(); setLines((xs) => xs.filter((x) => x.id !== l.id)); }}><Icon name="close" /></Button>}</td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="font-bold [&>td]:bg-surface-2" onDragOver={(e) => { if (drag !== null) e.preventDefault(); }} onDrop={() => drop(lines.length)}>
            <td /><td colSpan={4}>TỔNG CỘNG</td><td className="num text-right" data-testid={`${testId}-total`}>{formatMoney(docLinesTotal(lines))}</td><td colSpan={internal ? 4 : 2} />
          </tr>
        </tfoot>
      </table>
      {grid.suggestPanel}
    </div>
  );
}
