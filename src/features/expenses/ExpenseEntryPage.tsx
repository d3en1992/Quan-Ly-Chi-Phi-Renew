// Tab NHẬP CHI PHÍ (PAGES.nhap của mẫu): NHẬP NHANH (lưới kiểu Excel + hóa đơn trong ngày) · HÓA ĐƠN CHI TIẾT. (AI đọc ảnh nằm ở tab Trợ lý AI riêng.)
// Điện thoại: màn Nhập tay (MP.nhap) ở PhoneEntry.tsx.
import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { Money } from '@/components/ui/data';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, Pill, SubTabs } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { sumAmounts } from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import { hasLevel } from '@/lib/permissions';
import { useCreateExpenses, useEntryExpenses, useLineHistory, type EntryExpense } from './api';
import { EditExpenseSheet } from './EditExpenseSheet';
import { InvoiceFields, useLineSuggestions } from './InvoiceForm';
import { blankInvoice, checkInvoice, type InvoiceDraft, type InvoiceField } from './invoice-model';
import { findDuplicates, historySuggest, isoToVn, type DupHit } from './logic';
import { PhoneEntry } from './PhoneEntry';
import { HasPhotoMark } from '@/features/scan/ReceiptPhoto';
import { QuickGrid } from './QuickGrid';
import type { ExpenseInput } from './schema';
import { DuplicateDialog, toDupCandidate, today, useLists, type Lists } from './shared';

type Tab = 'quick' | 'detail';
const TABS: { key: Tab; label: string }[] = [{ key: 'quick', label: 'NHẬP NHANH' }, { key: 'detail', label: 'HÓA ĐƠN CHI TIẾT' }];
const SOURCE_SHORT: Record<string, string> = { quick: 'Nhanh', detail: 'Chi tiết', scan: 'Ảnh', import: 'Excel' };

/** Hóa đơn của một ngày, mới nhập đứng trên */
export function expensesOfDay(expenses: readonly EntryExpense[], date: string): EntryExpense[] {
  return expenses.filter((e) => e.date === date).sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0));
}

/** "Hóa đơn trong ngày" dưới lưới: bấm một dòng → bảng trượt sửa */
function DayInvoices({ date, expenses, lists, onOpen }: { date: string; expenses: readonly EntryExpense[]; lists: Lists; onOpen: (e: EntryExpense) => void }) {
  const rows = useMemo(() => expensesOfDay(expenses, date), [expenses, date]);
  const total = sumAmounts(rows.map((r) => r.amount));
  return (
    <Card>
      <CardHeader title="Hóa đơn trong ngày" sub={<><span className="num" data-testid="day-date">{isoToVn(date)}</span>, bấm một dòng để sửa</>} />
      {rows.length === 0 ? <EmptyState icon="receipt_long" title={`Ngày ${isoToVn(date)} chưa có hóa đơn nào`}>Lưu ở lưới phía trên thì hóa đơn hiện ở đây.</EmptyState> : (
        <div className="tbl">
          <table data-testid="day-table">
            <thead>
              <tr><th>Loại chi phí</th><th className="w-[22%]">Công trình</th><th className="w-[30%]">Nội dung</th><th className="col-pc">Người lập</th><th className="col-pc">Nhà cung cấp</th><th>Thanh toán</th><th className="col-wide">Nguồn</th><th className="!text-right">Số tiền</th></tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="cursor-pointer" tabIndex={0} onClick={() => onOpen(e)} onKeyDown={(ev) => { if (ev.key === 'Enter') onOpen(e); }}>
                  <td><b className="font-semibold">{lists.nameOf(e.expense_type_id) || 'Chưa phân loại'}</b></td>
                  <td className="max-w-0 truncate" title={lists.nameOf(e.project_id)}>{lists.nameOf(e.project_id) || '—'}</td>
                  <td className="max-w-0 truncate text-muted" title={e.description}>{e.description}</td>
                  <td className="col-pc">{lists.nameOf(e.buyer_id)}</td>
                  <td className="col-pc max-w-[170px] truncate">{lists.nameOf(e.supplier_id)}</td>
                  <td>{e.paid_at_purchase ? <Pill tone="good">Đã trả</Pill> : <Pill tone="warn">Mua nợ</Pill>}</td>
                  <td className="col-wide text-muted">{SOURCE_SHORT[e.source] ?? e.source}<HasPhotoMark path={e.receipt_image_path} /></td>
                  <td className="text-right"><Money value={e.amount} /></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold [&>td]:bg-surface-2">
                <td>Tổng <span data-testid="day-count">{rows.length}</span> hóa đơn</td><td /><td /><td className="col-pc" /><td className="col-pc" /><td /><td className="col-wide" />
                <td className="text-right" data-testid="day-total"><Money value={total} /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Card>
  );
}

/** Tab HÓA ĐƠN CHI TIẾT: nhiều dòng vật tư trong một hóa đơn */
function DetailInvoice({ lists, expenses, onSavedDate, tabs }: { tabs?: ReactNode; lists: Lists; expenses: readonly EntryExpense[]; onSavedDate: (iso: string) => void }) {
  const toast = useToast();
  const create = useCreateExpenses();
  const lineHistory = useLineHistory(true);
  const suggestions = useLineSuggestions(lineHistory.data, lists);
  const descriptions = useMemo(() => historySuggest(expenses.map((e) => ({ text: e.description, date: e.date }))).map((n) => ({ id: n, name: n })), [expenses]);
  const [draft, setDraft] = useState<InvoiceDraft>(() => blankInvoice(today(), true));
  const [bad, setBad] = useState<InvoiceField[]>([]);
  const [dups, setDups] = useState<{ hits: DupHit[]; input: ExpenseInput } | null>(null);

  const doSave = (input: ExpenseInput) => {
    create.mutate([input], {
      onSuccess: () => {
        toast(`Đã lưu hóa đơn ${input.lines?.length ?? 0} dòng · ${formatMoney(input.amount)} đ`);
        // Giữ ngày + công trình + người lập phiếu cho hóa đơn kế (thường nhập liền một xấp cùng công trình)
        setDraft((d) => ({ ...blankInvoice(d.date, true), project: d.project, buyer: d.buyer }));
        setDups(null); setBad([]); onSavedDate(input.date);
      },
      onError: (e) => { setDups(null); toast(`Chưa lưu được: ${e.message}`, 'error'); },
    });
  };
  const save = () => {
    if (create.isPending) return;
    const check = checkInvoice(draft, { ...lists, projects: lists.projectOptions }, 'detail');
    if (!check.ok) { setBad(check.bad); toast(check.message, 'error'); return; }
    setBad([]);
    const i = check.input;
    const hits = findDuplicates(
      [{ id: null, date: i.date, projectId: i.projectId, typeId: i.typeId, buyerId: i.buyerId, supplierId: i.supplierId, amount: i.amount, description: i.description }],
      expenses.map(toDupCandidate),
    );
    if (hits.length) { setDups({ hits, input: i }); return; }
    doSave(i);
  };

  return (
    <Card>
      <header className="flex min-h-[52px] flex-wrap items-center gap-2 border-b border-line-soft px-4 py-2">
        {tabs}
        <div className="flex-1" />
        <Button variant="ghost" onClick={() => { setDraft(blankInvoice(today(), true)); setBad([]); }}><Icon name="restart_alt" />Làm lại</Button>
        <Button variant="primary" data-testid="detail-save" disabled={create.isPending} onClick={save}><Icon name="save" />{create.isPending ? 'Đang lưu…' : 'Lưu hóa đơn'}</Button>
      </header>
      <div className="grid gap-3 p-4" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(); } }}>
        <InvoiceFields draft={draft} setDraft={setDraft} lists={lists} suggestions={suggestions} descriptions={descriptions} bad={bad} onSave={save} />
      </div>
      <DuplicateDialog hits={dups?.hits ?? null} lists={lists} busy={create.isPending} onCancel={() => setDups(null)} onConfirm={() => { if (dups) doSave(dups.input); }} />
    </Card>
  );
}

export function ExpenseEntryPage() {
  const mode = useLayoutMode();
  const access = useAccess();
  const { query, lists } = useLists();
  const expensesQuery = useEntryExpenses();
  const [tab, setTab] = useState<Tab>('quick');
  const todayIso = today();
  const [activeDate, setActiveDate] = useState(todayIso);
  const [editing, setEditing] = useState<EntryExpense | null>(null);
  const onActiveDate = useCallback((iso: string) => setActiveDate(iso), []);
  const canAdd = hasLevel(access.permissions, 'expenses', 'add');
  const expenses = expensesQuery.data;

  const header = mode === 'phone' ? null : (
    <PageHeader title="Nhập Chi Phí" sub="Hóa đơn, vật tư, chi phí công trình" />
  );
  if (query.isPending || expensesQuery.isPending) return <>{header}<Card><LoadingState label="Đang tải danh mục…" /></Card></>;
  if (query.isError || expensesQuery.isError || !lists || !expenses) {
    return <>{header}<Card><ErrorState error={query.error ?? expensesQuery.error ?? 'Không tải được danh mục'} onRetry={() => { void query.refetch(); void expensesQuery.refetch(); }} /></Card></>;
  }
  const sheet = <EditExpenseSheet expense={editing} expenses={expenses} lists={lists} onClose={() => setEditing(null)} />;

  if (mode === 'phone') {
    return <><PhoneEntry lists={lists} expenses={expenses} canAdd={canAdd} today={todayIso} onOpen={setEditing} />{sheet}</>;
  }
  const seg = <SubTabs seg tabs={TABS} value={tab} onChange={setTab} />;
  return (
    <>
      {header}
      {!canAdd ? <Card><EmptyState icon="lock" title="Tài khoản chỉ được xem">Bạn xem được hóa đơn trong ngày bên dưới; muốn nhập cần quyền Nhập ở mục Nhập Chi Phí.</EmptyState></Card> : null}
      {tab === 'quick' ? (
        <>
          {canAdd ? <QuickGrid lists={lists} expenses={expenses} today={todayIso} onActiveDate={onActiveDate} tabs={seg} /> : null}
          <DayInvoices date={activeDate} expenses={expenses} lists={lists} onOpen={setEditing} />
        </>
      ) : (
        <>
          {canAdd ? <DetailInvoice lists={lists} expenses={expenses} onSavedDate={setActiveDate} tabs={seg} /> : null}
          <DayInvoices date={activeDate} expenses={expenses} lists={lists} onOpen={setEditing} />
        </>
      )}
      {sheet}
    </>
  );
}
