// Tab THỐNG KÊ CP/HĐ (chỉ xem): tra cứu mọi khoản chi đã nhập — hóa đơn + dòng lương / HĐ mua lẻ từ chấm công
// (như `buildInvoices` app cũ). Lọc theo năm (ô chọn năm phía trên), tháng, công trình, loại, NCC, người lập phiếu.
import { useMemo, useState } from 'react';
import { useSearchIntent } from '@/app/search-intent';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { HasPhotoMark, ReceiptPhoto } from '@/features/scan/ReceiptPhoto';
import { PhoneKpis, KpiStrip, FilterSelect, MiniList, MobileCard, MobileRow, Money, Pager, PhoneFilters, SearchBox, usePaged, type Option } from '@/components/ui/data';
import { MobileList } from '@/components/ui/phone';
import { FilterCombo } from '@/components/ui/combo';
import { matchFilterText } from '@/features/expenses/logic';
import { ConfirmDialog } from '@/components/ui/confirm';
import { Card, EmptyState, ErrorState, LoadingState, Pill } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { buildCostEntries, inYear, summarizeExpenses, type CostEntry } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import { hasLevel } from '@/lib/permissions';
import { EditExpenseById } from '@/features/expenses/EditExpenseSheet';
import { useDeleteExpense } from '@/features/expenses/api';
import { canEditRow } from '@/features/payments/shared';
import { useExpenseLines, type ReportData } from './api';
import { matchesSearch, ReportBody, useReport } from './shared';

const PAGE_SIZE = 50;
export const SOURCE_LABEL: Record<string, string> = { quick: 'Nhanh', detail: 'Chi tiết', scan: 'Ảnh', import: 'Excel', wage: 'Chấm công', retail: 'Chấm công' };
const PAID_OPTIONS: Option[] = [{ value: 'paid', label: 'Đã trả' }, { value: 'credit', label: 'Mua nợ' }];
const WAGE_TYPE = 'Nhân Công';
const RETAIL_TYPE = 'Hóa Đơn Lẻ';

export type Row = {
  entry: CostEntry; id: string; date: string | null; month: string; projectId: string; project: string; type: string; supplier: string;
  buyer: string; description: string; paid: boolean; source: string; amount: number;
  /** Ảnh hóa đơn đã lưu (kho receipts), không có thì null */
  photo: string | null;
};

export function buildRows(data: ReportData): Row[] {
  const weekStart = new Map(data.timesheetWeeks.map((w) => [w.id, w.week_start]));
  const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
  return buildCostEntries(data).map((c) => {
    const e = c.expense as ReportData['expenses'][number] | undefined;
    const ws = c.week_id ? weekStart.get(c.week_id) : undefined;
    const range = ws && c.date ? `${dm(ws)}–${dm(c.date)}` : '';
    const worker = c.worker_id ? data.workerName.get(c.worker_id) ?? '' : '';
    return {
      entry: c, id: c.id, date: c.date, month: c.date ? c.date.slice(5, 7) : '', projectId: c.project_id,
      project: data.projectById.get(c.project_id)?.name ?? '—',
      type: c.source === 'wage' ? WAGE_TYPE : c.source === 'retail' ? RETAIL_TYPE : (e?.expense_type_id && data.catalogName.get(e.expense_type_id)) || 'Chưa phân loại',
      supplier: (e?.supplier_id && data.supplierName.get(e.supplier_id)) || '',
      buyer: c.source === 'retail' ? worker : (e?.buyer_id && data.catalogName.get(e.buyer_id)) || '',
      description: c.source === 'wage' ? `Lương tuần ${range}` : c.source === 'retail' ? `HĐ mua lẻ – ${worker} (${range})` : e?.description ?? '',
      paid: c.paid_at_purchase,
      source: e?.source ?? c.source,
      amount: c.amount,
      photo: e?.receipt_image_path ?? null,
    };
  });
}

const uniqueOptions = (values: string[]): Option[] =>
  [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')).map((v) => ({ value: v, label: v }));
/** Gợi ý cho ô lọc gõ-tìm (FilterCombo) */
const uniqueNames = (values: string[]) => [...new Set(values.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi')).map((v) => ({ id: v, name: v }));

export function PaidPill({ paid }: { paid: boolean }) {
  return paid ? <Pill tone="good">Đã trả</Pill> : <Pill tone="warn">Mua nợ</Pill>;
}

export function DetailSheet({ row, onClose, onEdit }: { row: Row | null; onClose: () => void; onEdit?: (expenseId: string) => void }) {
  const expenseId = row?.entry.expense ? row.id : null;
  const lines = useExpenseLines(expenseId);
  const phone = useLayoutMode() === 'phone';
  const access = useAccess(), toast = useToast(), remove = useDeleteExpense();
  const [askDelete, setAskDelete] = useState(false);
  // Cùng quyền với nút Xóa trong Sửa hóa đơn: Toàn quyền, hoặc Nhập + (dòng của mình / được sửa dòng người khác)
  const canDelete = !!expenseId && canEditRow(access, 'expenses', (row?.entry.expense as ReportData['expenses'][number] | undefined)?.created_by);
  const doDelete = () => {
    if (!expenseId || remove.isPending) return;
    remove.mutate(expenseId, {
      onSuccess: () => { toast('Đã xóa hóa đơn (nằm trong Thùng Rác, khôi phục được)'); setAskDelete(false); onClose(); },
      onError: (e) => { setAskDelete(false); toast(`Chưa xóa được: ${e.message}`, 'error'); },
    });
  };
  return (
    <Sheet open={!!row} onOpenChange={(o) => { if (!o) onClose(); }} title="Chi tiết khoản chi"
      footer={expenseId && (canDelete || onEdit) ? (
        <>
          {canDelete ? <Button variant="danger" data-testid="stats-delete" disabled={remove.isPending} onClick={() => setAskDelete(true)}><Icon name="delete" />Xóa</Button> : null}
          <div className="flex-1" />
          {onEdit ? <Button variant="primary" data-testid="stats-edit" onClick={() => onEdit(expenseId)}><Icon name="edit" />Sửa hóa đơn</Button> : null}
        </>
      ) : undefined}>
      {row ? (
        <>
          <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5 text-[13px] [&>dt]:text-muted">
            <dt>Ngày</dt><dd className="num">{formatDate(row.date)}</dd>
            <dt>Công trình</dt><dd>{row.project}</dd>
            <dt>Loại chi phí</dt><dd>{row.type}</dd>
            <dt>Nhà cung cấp</dt><dd>{row.supplier || '—'}</dd>
            <dt>Người lập phiếu</dt><dd>{row.buyer || '—'}</dd>
            <dt>Nội dung</dt><dd>{row.description || '—'}</dd>
            <dt>Thanh toán</dt><dd><PaidPill paid={row.paid} /></dd>
            <dt>Nguồn</dt><dd>{SOURCE_LABEL[row.source] ?? row.source}</dd>
            <dt>Số tiền</dt><dd className="num text-[15px] font-bold">{formatMoney(row.amount)} đ</dd>
          </dl>
          <ReceiptPhoto path={row.photo} />
          {expenseId ? (
            lines.isPending ? <LoadingState label="Đang tải dòng vật tư…" />
            : lines.isError ? <ErrorState error={lines.error} onRetry={() => void lines.refetch()} />
            : lines.data.length === 0 ? <div className="rounded-lg bg-surface-2 px-3 py-2.5 text-[12.5px] text-muted">Hóa đơn nhập nhanh, không có dòng vật tư.</div>
            : phone ? (
              <MiniList testId="expense-lines-list" items={lines.data.map((l) => ({
                key: l.id, title: l.name, value: formatMoney(l.amount),
                sub: [l.quantity === null ? '' : `${l.quantity.toLocaleString('vi-VN')} ${l.unit ?? ''}`.trim(), l.unit_price === null ? '' : `× ${formatMoney(l.unit_price)}`, l.note].filter(Boolean).join(' ') || undefined,
              }))} />
            ) : (
              <div className="tbl tbl-tight rounded-lg border border-line">
                <table data-testid="expense-lines">
                  <thead><tr><th>Vật tư</th><th className="!text-right">SL</th><th className="!text-right">Đơn giá</th><th className="!text-right">Thành tiền</th></tr></thead>
                  <tbody>
                    {lines.data.map((l) => (
                      <tr key={l.id}>
                        <td className="wrap w-full">{l.name}{l.note ? <div className="text-[12px] text-muted">{l.note}</div> : null}</td>
                        <td className="num text-right">{l.quantity === null ? '' : l.quantity.toLocaleString('vi-VN')} {l.unit}</td>
                        <td className="text-right">{l.unit_price === null ? '' : <Money value={l.unit_price} />}</td>
                        <td className="text-right"><Money value={l.amount} /></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          ) : <div className="rounded-lg bg-surface-2 px-3 py-2.5 text-[12.5px] text-muted">Dòng này tự sinh từ bảng chấm công của tuần, không nhập ở tab Nhập Chi Phí.</div>}
        </>
      ) : null}
      <ConfirmDialog open={askDelete} onOpenChange={setAskDelete} title="Xóa hóa đơn này?" danger confirmLabel="Xóa" busy={remove.isPending} onConfirm={doDelete}
        message={row ? <>{formatDate(row.date)} · {row.project} · <b className="num">{formatMoney(row.amount)} đ</b>. Hóa đơn sẽ vào Thùng Rác, khôi phục được.</> : ''} />
    </Sheet>
  );
}

function Content({ data, years, yearLabel }: { data: ReportData; years: readonly number[]; yearLabel: string }) {
  const mode = useLayoutMode();
  const [month, setMonth] = useState('');
  const [project, setProject] = useState('');
  const [type, setType] = useState('');
  const [supplier, setSupplier] = useState('');
  const [buyer, setBuyer] = useState('');
  const [paid, setPaid] = useState('');
  const [search, setSearch] = useState('');
  // Ô tìm chung → lọc sẵn công trình của hóa đơn vừa bấm (ô Nội dung do SearchBox tự điền)
  useSearchIntent((i) => { if (i.params?.project !== undefined) { setProject(i.params.project); setMonth(''); setType(''); setSupplier(''); setBuyer(''); setPaid(''); } });
  const [open, setOpen] = useState<Row | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const canEdit = hasLevel(useAccess().permissions, 'expenses', 'add');

  const all = useMemo(() => buildRows(data), [data]);
  const inScope = useMemo(
    () => all.filter((r) => inYear(r.date, years)).sort((a, b) => (a.date === b.date ? 0 : (a.date ?? '') < (b.date ?? '') ? 1 : -1)),
    [all, years],
  );
  const options = useMemo(() => ({
    projects: uniqueNames(inScope.map((r) => r.project)),
    types: uniqueNames(inScope.map((r) => r.type)),
    suppliers: uniqueNames(inScope.map((r) => r.supplier)),
    buyers: uniqueOptions(inScope.map((r) => r.buyer)),
    projectNames: [...new Set(inScope.map((r) => r.project))],
    typeNames: [...new Set(inScope.map((r) => r.type))],
    supplierNames: [...new Set(inScope.map((r) => r.supplier).filter(Boolean))],
  }), [inScope]);
  const rows = useMemo(
    () => inScope.filter((r) =>
      (!month || r.month === month) && matchFilterText(project, r.project, options.projectNames) && matchFilterText(type, r.type, options.typeNames) &&
      matchFilterText(supplier, r.supplier, options.supplierNames) && (!buyer || r.buyer === buyer) && (!paid || r.paid === (paid === 'paid')) &&
      matchesSearch(search, r.description, r.project, r.supplier, r.type)),
    [inScope, options, month, project, type, supplier, buyer, paid, search],
  );
  const summary = useMemo(() => {
    const typeOf = new Map(rows.map((r) => [r.entry, r.type]));
    return summarizeExpenses(rows.map((r) => r.entry), (c) => typeOf.get(c) ?? '');
  }, [rows]);
  const paged = usePaged(rows, PAGE_SIZE, `${years.join()}|${month}|${project}|${type}|${supplier}|${buyer}|${paid}|${search}`);

  const [advOpen, setAdvOpen] = useState(false);
  const advCount = [month, buyer, paid].filter(Boolean).length;
  // Điện thoại: ô lọc giãn đủ ngang trong lưới 2 cột; máy tính bảng / máy tính: một hàng
  const fill = 'max-sm:w-full max-sm:max-w-none max-sm:[&_select]:max-w-none max-sm:[&_select]:flex-1';
  const monthSel = <FilterSelect label="Tháng" value={month} onChange={setMonth} options={Array.from({ length: 12 }, (_, i) => ({ value: String(i + 1).padStart(2, '0'), label: String(i + 1) }))} className={fill} />;
  const paidSel = <FilterSelect label="Thanh toán" value={paid} onChange={setPaid} options={PAID_OPTIONS} className={fill} />;
  const buyerSel = <FilterSelect label="Người lập phiếu" value={buyer} onChange={setBuyer} options={options.buyers} className={fill} />;
  const filters = (
    <div className="grid shrink-0 gap-2" data-testid="stats-filters">
      {/* 28/11/2026: máy tính (≥1024) 1 hàng: Tìm · Công trình · Loại · NCC · Lọc nâng cao; máy tính bảng 2 hàng (Tìm + Công trình / Loại · NCC · nút);
          điện thoại: Tìm, Công trình mỗi ô 1 hàng, Loại + NCC chung hàng, nút cả hàng. Ba ô lọc gõ để tìm, bấm để xổ danh sách */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_minmax(0,1fr)_auto]">
        <SearchBox value={search} onChange={setSearch} placeholder="Tìm nội dung" className="col-span-2 w-full sm:col-span-1" />
        <FilterCombo label="Công trình" value={project} onChange={setProject} items={options.projects} className="col-span-2 xl:col-span-1" />
        <FilterCombo label="Loại chi phí" value={type} onChange={setType} items={options.types} />
        <FilterCombo label="NCC" value={supplier} onChange={setSupplier} items={options.suppliers} />
        <Button data-testid="stats-adv" aria-expanded={advOpen} onClick={() => setAdvOpen((o) => !o)}
          className={`col-span-2 sm:col-span-1 ${advCount ? 'border-accent text-accent' : ''}`}>
          <Icon name={advOpen ? 'expand_less' : 'tune'} />Lọc nâng cao{advCount ? ` (${advCount})` : ''}
        </Button>
      </div>
      {advOpen ? (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center" data-testid="stats-adv-panel">
          {monthSel}{paidSel}{buyerSel}
          {advCount ? <Button variant="ghost" className={fill} onClick={() => { setMonth(''); setPaid(''); setBuyer(''); }}><Icon name="close" />Bỏ lọc nâng cao</Button> : null}
        </div>
      ) : null}
    </div>
  );
  // Điện thoại (25/12/2026): 1 ô tìm + nút Lọc (n), bấm mới xổ các ô lọc → danh sách lên cao hơn
  const phoneCount = [project, type, supplier, month, paid, buyer].filter(Boolean).length;
  const phoneFilters = (
    <div data-testid="stats-filters">
      <PhoneFilters active={phoneCount} search={<SearchBox value={search} onChange={setSearch} placeholder="Tìm nội dung, NCC" />}
        onClear={() => { setProject(''); setType(''); setSupplier(''); setMonth(''); setPaid(''); setBuyer(''); }}>
        <FilterCombo label="Công trình" value={project} onChange={setProject} items={options.projects} />
        <FilterCombo label="Loại chi phí" value={type} onChange={setType} items={options.types} />
        <FilterCombo label="NCC" value={supplier} onChange={setSupplier} items={options.suppliers} />
        {monthSel}{paidSel}{buyerSel}
      </PhoneFilters>
    </div>
  );
  const empty = inScope.length === 0
    ? <Card><EmptyState icon="receipt_long" title="Chưa có khoản chi nào">{yearLabel} chưa có hóa đơn hay chấm công. Thử chọn năm khác ở ô chọn năm phía trên.</EmptyState></Card>
    : rows.length === 0 ? <Card><EmptyState icon="search_off" title="Không có khoản chi nào khớp bộ lọc" /></Card> : null;

  if (mode === 'phone') {
    return (
      <>
        {phoneFilters}
        <div data-testid="stats-total"><PhoneKpis items={[{ label: `Tổng tiền${month ? ` tháng ${Number(month)}` : ''}`, value: formatMoney(summary.total) }, { label: 'Số khoản chi', value: rows.length.toLocaleString('vi-VN') }]} /></div>
        {empty}
        {rows.length ? (
          <MobileList>
            {paged.slice.map((r) => (
              <MobileCard key={r.id} onClick={() => setOpen(r)}>
                <MobileRow><b className="min-w-0 truncate">{r.type}</b><b className="num">{formatMoney(r.amount)}</b></MobileRow>
                <MobileRow meta><span className="min-w-0 truncate">{years.length === 1 ? formatDate(r.date).slice(0, 5) : formatDate(r.date)} · {r.project}</span><span className="flex shrink-0 items-center gap-1"><HasPhotoMark path={r.photo} />{r.paid ? null : <PaidPill paid={false} />}</span></MobileRow>
                <MobileRow meta><span className="min-w-0 truncate">{[r.description, r.supplier].filter(Boolean).join(' · ')}</span></MobileRow>
              </MobileCard>
            ))}
          </MobileList>
        ) : null}
        {rows.length > PAGE_SIZE ? <Pager {...paged} /> : null}
        <DetailSheet row={open} onClose={() => setOpen(null)} onEdit={canEdit ? (id) => { setOpen(null); setEditId(id); } : undefined} />
        <EditExpenseById id={editId} onClose={() => setEditId(null)} />
      </>
    );
  }

  return (
    <>
      {filters}
      <div data-testid="stats-total"><KpiStrip items={[{ label: `Tổng tiền${month ? ` tháng ${Number(month)}` : ''}`, value: formatMoney(summary.total) }, { label: 'Số khoản chi', value: rows.length.toLocaleString('vi-VN') }]} /></div>
      {empty ?? (
        <Card>
          <div className="tbl tbl-tight">
            <table data-testid="expense-table">
              <thead>
                <tr>
                  <th>Ngày</th><th className="w-[22%] lg:w-[15%]">Loại chi phí</th><th className="w-[22%]">Công trình</th><th className="w-[24%] col-tab">Nội dung</th><th className="col-pc">Người lập</th><th className="w-[15%] col-pc">Nhà cung cấp</th>
                  <th>Thanh toán</th><th className="col-wide">Nguồn</th><th className="!text-right">Số tiền</th>
                </tr>
              </thead>
              <tbody>
                {paged.slice.map((r) => (
                  <tr key={r.id} className="cursor-pointer" onClick={() => setOpen(r)}>
                    <td className="num">{formatDate(r.date)}</td>
                    <td className="max-w-0 truncate font-semibold" title={r.type}>{r.type}</td>
                    <td className="max-w-0 truncate" title={r.project}>{r.project}</td>
                    <td className="col-tab max-w-0 truncate text-muted" title={r.description}>{r.description}</td>
                    <td className="cap col-pc">{r.buyer}</td>
                    <td className="col-pc max-w-0 truncate" title={r.supplier}>{r.supplier}</td>
                    <td><PaidPill paid={r.paid} /></td>
                    <td className="col-wide text-muted">{SOURCE_LABEL[r.source] ?? r.source}<HasPhotoMark path={r.photo} /></td>
                    <td className="text-right"><Money value={r.amount} /></td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="font-bold [&>td]:border-t [&>td]:border-line [&>td]:bg-surface-2">
                  <td className="col-tab" /><td colSpan={3}>Tổng {rows.length.toLocaleString('vi-VN')} khoản chi đang lọc</td><td className="col-pc" /><td className="col-pc" /><td /><td className="col-wide" />
                  <td className="text-right" data-testid="expense-total"><Money value={summary.total} /></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </Card>
      )}
      {rows.length > 0 ? <Pager {...paged} /> : null}
      <DetailSheet row={open} onClose={() => setOpen(null)} onEdit={canEdit ? (id) => { setOpen(null); setEditId(id); } : undefined} />
      <EditExpenseById id={editId} onClose={() => setEditId(null)} />
    </>
  );
}

export function ExpenseStatsPage() {
  const { query, years, yearLabel } = useReport();
  return <ReportBody query={query}>{(data) => <Content data={data} years={years} yearLabel={yearLabel} />}</ReportBody>;
}
