// NHẬP NHIỀU PHIẾU CHI một lần (Trả thầu phụ · Trả nợ NCC): lưới kiểu Excel giống Nhập chi phí — cùng phím tắt, chép dán, kéo điền, gợi ý.
// Phần tính toán ô / dòng ở pay-grid-model.ts (có test).
import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Button, Icon } from '@/components/ui/button';
import { Segmented } from '@/components/ui/data';
import { Card, KeyHelp } from '@/components/ui/misc';
import { sheetCellClass, sheetInputClass, SheetKeysHint, useSheetGrid, type SheetSuggestCol } from '@/components/ui/sheet-grid';
import { useToast } from '@/components/ui/toast';
import { sumOf } from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { findByName, isoToVn } from '@/features/expenses/logic';
import { todayIso } from '@/features/reports/shared';
import { KIND_LABEL, useCreateParty, useCreatePayments, type PayData, type PaymentInput, type PaymentKind } from './api';
import {
  blankPayRow, blankPayRows, checkPayRow, commitPayCell, isBlankPayRow, isPayCellWrong, PAY_COLS, pastePayMatrix, payDates, typePayCell,
  type PayCol, type PayLists, type PayRow,
} from './pay-grid-model';
import { autoSubcontractId, type PayCalc } from './shared';

const KINDS: { value: PaymentKind; label: string }[] = (['advance', 'supplier_payment'] as const).map((k) => ({ value: k, label: KIND_LABEL[k]! }));
const WIDTHS = [36, 114, 190, 250, 130, 0];
const ARIA: Record<PayCol, string> = { date: 'Ngày', party: 'Đối tác', project: 'Công trình', amount: 'Số tiền', note: 'Nội dung' };

export function EntryGrid({ data, calc }: { data: PayData; calc: PayCalc }) {
  const toast = useToast();
  const create = useCreatePayments(), createParty = useCreateParty();
  const [kind, setKind] = useState<PaymentKind>('advance');
  const [rows, setRows] = useState<PayRow[]>(() => blankPayRows());
  const [tried, setTried] = useState(false);
  const tableRef = useRef<HTMLTableElement>(null);
  const rowsRef = useRef(rows);
  rowsRef.current = rows;
  const saveRef = useRef<() => void>(() => undefined);
  const today = todayIso(), year = Number(today.slice(0, 4));
  const ncc = kind === 'supplier_payment';
  const lists = useMemo<PayLists>(() => ({ ncc, parties: (ncc ? data.suppliers : data.subcontractors).filter((p) => !p.archived), projects: data.projectOptions }), [ncc, data]);

  const commit = (r: number, c: number, raw: string) => setRows((rs) => rs.map((row, i) => (i === r ? commitPayCell(row, PAY_COLS[c]!, raw, lists, year) : row)));
  const suggestFor = (c: number): SheetSuggestCol | null => {
    const col = PAY_COLS[c]!;
    if (col === 'project') return { items: lists.projects, label: 'Công trình', openOnFocus: true };
    if (col !== 'party') return null;
    return {
      items: lists.parties, label: ncc ? 'Nhà cung cấp' : 'Thầu phụ', openOnFocus: true,
      create: (name) => createParty.mutateAsync({ table: ncc ? 'suppliers' : 'subcontractors', name }).catch((e: Error) => { toast(e.message, 'error'); return null; }),
    };
  };
  const grid = useSheetGrid<PayRow>({
    rows, setRows, colCount: PAY_COLS.length, tableRef,
    cellText: (row, c) => row[PAY_COLS[c]!],
    paste: (rs, m, r0, c0) => pastePayMatrix(rs, m, r0, c0, lists, year),
    clear: (row, c) => ({ ...row, [PAY_COLS[c]!]: '' }),
    newRow: () => blankPayRow(),
    onSave: () => saveRef.current(),
    suggest: suggestFor,
    onPick: (r, c, name) => commit(r, c, name),
  });

  const dates = useMemo(() => payDates(rows, today), [rows, today]);
  const checks = rows.map((r, i) => checkPayRow(r, dates[i] ?? null, lists));
  const filled = rows.filter((r) => !isBlankPayRow(r));
  const total = sumOf(filled, (r) => Number(r.amount) || 0);

  // "Còn nợ" của dòng đang đứng (`_ungRenderDebt`)
  // Enter chọn tên xong thì con trỏ xuống dòng dưới (đang trống) → vẫn hiện nợ của dòng vừa nhập ngay trên
  const cur = rows.slice(0, grid.sel.fr + 1).reverse().find((r) => r.party.trim());
  const party = cur ? findByName(cur.party, lists.parties) : undefined;
  const project = cur ? findByName(cur.project, lists.projects) : undefined;
  let debtLine: string | null = null;
  if (party && ncc) {
    const d = calc.supplier.get(party.id)?.debt ?? 0;
    debtLine = `Còn nợ ${party.name}: ${formatMoney(d)} đ${d < 0 ? ' (đang trả trước)' : ''}`;
  } else if (party && project) {
    debtLine = `Còn phải trả ${party.name} ở ${project.name}: ${formatMoney(calc.pairOf(party.id, project.id)?.debt ?? 0)} đ`;
  } else if (party) {
    debtLine = `Tổng còn phải trả ${party.name}: ${formatMoney(sumOf(calc.pairs.filter((p) => p.subcontractorId === party.id && p.debt > 0), (p) => p.debt))} đ`;
  }

  const reset = () => { setRows(blankPayRows()); setTried(false); grid.closeSuggest(); grid.setSel({ ar: 0, ac: 0, fr: 0, fc: 0 }); };
  const save = () => {
    if (create.isPending) return; // bấm Lưu 2 lần lúc mạng chậm → 2 phiếu
    // Chốt ô đang gõ dở trước
    const fixed = rowsRef.current.map((r) => (isBlankPayRow(r) ? r : PAY_COLS.reduce((acc, col) => commitPayCell(acc, col, acc[col], lists, year), r)));
    setRows(fixed);
    const ds = payDates(fixed, today);
    const cs = fixed.map((r, i) => checkPayRow(r, ds[i] ?? null, lists));
    const badAt = cs.findIndex((c) => c.state === 'invalid');
    if (badAt >= 0) {
      const c = cs[badAt]!, col = c.state === 'invalid' ? c.bad[0]! : 'party';
      const why: Record<PayCol, string> = {
        date: 'ngày gõ chưa đúng', amount: 'chưa nhập số tiền', note: '',
        party: fixed[badAt]!.party.trim() ? `"${fixed[badAt]!.party.trim()}" chưa có trong danh bạ` : `chưa chọn ${ncc ? 'nhà cung cấp' : 'thầu phụ'}`,
        project: fixed[badAt]!.project.trim() ? `"${fixed[badAt]!.project.trim()}" không có trong danh sách công trình` : 'chưa chọn công trình',
      };
      setTried(true);
      toast(`Dòng ${badAt + 1}: ${why[col]}`, 'error');
      grid.moveTo(badAt, PAY_COLS.indexOf(col));
      return;
    }
    const inputs = cs.flatMap((c): PaymentInput[] => (c.state !== 'valid' ? [] : [{
      kind, date: c.date, amount: c.amount, note: c.note, picks: [], mode: ncc && c.projectId ? 'project' : 'fifo',
      supplierId: ncc ? c.partyId : null, subcontractorId: ncc ? null : c.partyId, projectId: c.projectId,
      subcontractId: ncc || !c.projectId ? null : autoSubcontractId(data, c.partyId, c.projectId),
    }]));
    if (!inputs.length) { toast('Chưa có dòng nào để lưu', 'error'); return; }
    create.mutate(inputs, {
      onSuccess: () => { toast(`Đã lưu ${inputs.length} phiếu chi · ${formatMoney(sumOf(inputs, (v) => v.amount))} đ`); reset(); },
      onError: (e) => toast(`Chưa lưu được: ${e.message}`, 'error'),
    });
  };
  saveRef.current = save;
  const onKey = (e: KeyboardEvent<HTMLElement>, r: number, c: number) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); return; }
    grid.handleKey(e, r, c);
  };
  const head: Record<PayCol, string> = { date: 'Ngày', party: ncc ? 'Nhà cung cấp *' : 'Thầu phụ *', project: ncc ? 'Trả cho công trình' : 'Công trình *', amount: 'Số tiền', note: 'Nội dung' };

  return (
    <Card>
      <header className="flex min-h-[52px] flex-wrap items-center gap-3 border-b border-line-soft px-4 py-2">
        <h3 className="m-0 text-[16px] font-semibold">Nhập nhiều phiếu</h3>
        <Segmented value={kind} onChange={(k) => { setKind(k); reset(); }} options={KINDS} />
        <div className="flex-1" />
        <Button variant="primary" data-testid="pay-grid-save" disabled={create.isPending || !filled.length} onClick={save}><Icon name="save" />{create.isPending ? 'Đang lưu…' : `Lưu ${filled.length || ''} phiếu`}</Button>
      </header>
      <div className="tbl">
        <table ref={tableRef} data-testid="pay-grid" className="table-fixed select-none" style={{ minWidth: 660 }} onCopy={grid.onCopy} onPaste={(e) => grid.onPaste(e, (c) => PAY_COLS[c] === 'note')}>
          <colgroup>{WIDTHS.map((w, i) => <col key={i} className={i === 2 || i === 3 ? 'max-[1151px]:!w-[22%]' : undefined} style={w ? { width: w } : undefined} />)}</colgroup>
          <thead><tr><th className="!px-0 !text-center">#</th>{PAY_COLS.map((c) => <th key={c} className={c === 'amount' ? '!text-right' : undefined}>{head[c]}</th>)}</tr></thead>
          <tbody>
            {rows.map((row, r) => {
              const check = checks[r]!;
              const missing = tried && check.state === 'invalid' ? check.bad : [];
              return (
                <tr key={row.key}>
                  <td className="cursor-pointer !px-0 !py-0 text-center text-[13px] text-muted" onMouseDown={(e) => { e.preventDefault(); grid.selectRow(r); }}>{r + 1}</td>
                  {PAY_COLS.map((col, c) => {
                    const wrong = isPayCellWrong(row, col, lists, year) || missing.includes(col);
                    const shown = col === 'amount' ? (row.amount ? formatMoney(Number(row.amount)) : '') : row[col];
                    return (
                      <td key={col} className={sheetCellClass({ inRange: grid.inRange(r, c), multi: grid.multi, active: grid.isActive(r, c), fill: grid.inFill(r, c), wrong })} {...grid.cellMouse(r, c)}>
                        <input
                          data-r={r} data-c={c} role={col === 'party' || col === 'project' ? 'combobox' : undefined} aria-expanded={col === 'party' || col === 'project' ? false : undefined} aria-label={`${ARIA[col]} dòng ${r + 1}`} aria-invalid={wrong || undefined} autoComplete="off" spellCheck={false}
                          inputMode={col === 'amount' ? 'numeric' : undefined} maxLength={col === 'note' ? 2000 : undefined}
                          className={cn(sheetInputClass, col === 'amount' && 'num text-right', col === 'date' && 'num')}
                          value={shown} title={shown || undefined}
                          placeholder={col === 'date' ? (r === 0 ? isoToVn(dates[0] ?? today).slice(0, 5) : 'như trên') : col === 'project' && ncc && row.party.trim() ? 'theo cục, cũ nhất trước' : undefined}
                          onChange={(e) => { const v = e.target.value; setRows((rs) => rs.map((x, i) => (i === r ? typePayCell(x, col, v) : x))); grid.cellTyped(r, c, v); }}
                          onFocus={() => grid.cellFocus(r, c)}
                          onBlur={() => { grid.cellBlur(r, c); commit(r, c, rowsRef.current[r]?.[col] ?? ''); }}
                          onKeyDown={(e) => onKey(e, r, c)}
                        />
                        {grid.fillHandle(r, c)}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
          <tfoot><tr><td /><td colSpan={3} className="max-w-0 truncate font-normal text-muted" data-testid="pay-grid-debt">{debtLine ?? 'Tổng'}</td><td className="num text-right">{formatMoney(total)}</td><td /></tr></tfoot>
        </table>
      </div>
      <KeyHelp className="px-4 py-1.5">
        <SheetKeysHint />
        <p className="mt-2 mb-0">Ngày để trống = ngày dòng trên (dòng đầu = hôm nay). {ncc ? 'Không chọn công trình = trả theo cục, app tự chia vào hóa đơn mua nợ cũ nhất trước.' : 'Đứng ở dòng nào thì hàng Tổng hiện số còn phải trả của dòng đó.'}</p>
      </KeyHelp>
      {grid.suggestPanel}
    </Card>
  );
}
