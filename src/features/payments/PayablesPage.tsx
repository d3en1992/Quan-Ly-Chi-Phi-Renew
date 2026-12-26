// Tab CÔNG NỢ PHẢI TRẢ (PAGES.congno / MP.congno — công ty nợ thầu phụ, nhà cung cấp; mục 4L):
// THẦU PHỤ (hợp đồng thầu phụ, master–detail, trả nhanh) · NHÀ CUNG CẤP (sổ nợ theo NCC + Đối chiếu, mục 4J).
// (Tất toán đã bỏ 18/11/2026: không ảnh hưởng số liệu; trả nốt dùng "Trả thêm", xem đã xong dùng lọc "Đã trả đủ".)
import { AttachmentList, AttachmentsButton } from '@/features/attachments/Attachments';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { useYearDefault, useYears } from '@/app/year';
import { Button, Icon } from '@/components/ui/button';
import { Combo } from '@/components/ui/combo';
import { ConfirmDialog } from '@/components/ui/confirm';
import { FilterBar, FilterSelect, HBar, KpiStrip, MiniList, MobileCard, MobileRow, PhoneFilters, SearchBox } from '@/components/ui/data';
import { Field, Input, MoneyInput, Select } from '@/components/ui/input';
import { Card, EmptyState, ErrorState, LoadingState, Note, Pill, PageHeader } from '@/components/ui/misc';
import { FormActions, Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { MobileList, PhoneAction } from '@/components/ui/phone';
import {
  allocatedByPayment, contractItemsTotal, inYearLoose, percentOf, subcontractTotal, sumOf, supplierProjectPayables, supplierStatement, toYearFilter,
  type ContractItem, type YearFilter,
} from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import { hasLevel } from '@/lib/permissions';
import { copyText } from '@/lib/clipboard';
import { subcontractZaloText, supplierZaloText } from './zalo';
import { findByName } from '@/features/expenses/logic';
import { matchesSearch, todayIso } from '@/features/reports/shared';
import {
  MODE_LABEL, useCreateParty, useCreatePayments, useDeleteSubcontract, usePayData, useSaveSubcontract,
  type PayData, type Subcontract,
} from './api';
import { blankPayDraft, canEditRow, ItemsEditor, PaymentSheet, projectFilterOptions, usePayCalc, type PayCalc, type PayDraft } from './shared';

export type PayablesTab = 'contracts' | 'suppliers';
type Ctx = { data: PayData; calc: PayCalc; years: YearFilter; phone: boolean; canAdd: boolean; canPay: boolean; company: string };

const pct = (a: number, b: number) => percentOf(a, b) ?? 0;
const Dash = () => <span className="text-faint">—</span>;
function Ratio({ paid, total }: { paid: number; total: number }) {
  const pc = pct(paid, total);
  return <div className="flex items-center gap-2"><div className="min-w-[60px] flex-1"><HBar percent={pc} tone={pc >= 100 ? 'good' : 'accent'} /></div><span className="num text-xs text-muted">{Math.round(pc)}%</span></div>;
}

// ───────────────────────── HỢP ĐỒNG THẦU PHỤ ─────────────────────────
type ContractDraft = { id: string | null; date: string; sub: string; project: string; value: number; variation: number; description: string; items: ContractItem[] };
const blankContract = (): ContractDraft => ({ id: null, date: todayIso(), sub: '', project: '', value: 0, variation: 0, description: '', items: [] });

function ContractForm({ ctx, draft, setDraft, onDone }: { ctx: Ctx; draft: ContractDraft; setDraft: (d: ContractDraft) => void; onDone: () => void }) {
  const { data } = ctx;
  const toast = useToast();
  const save = useSaveSubcontract(), createParty = useCreateParty();
  const set = <K extends keyof ContractDraft>(k: K, v: ContractDraft[K]) => setDraft({ ...draft, [k]: v });
  const subs = data.subcontractors.filter((s) => !s.archived || findByName(draft.sub, [s]));
  const projects = [...data.projectOptions, ...data.projects.filter((p) => p.id === draft.project && !data.projectOptions.some((o) => o.id === p.id))];
  const submit = () => {
    if (save.isPending) return;
    const sub = findByName(draft.sub, data.subcontractors);
    if (!sub) { toast(draft.sub.trim() ? `"${draft.sub.trim()}" chưa có trong danh bạ thầu phụ — chọn "+ Tạo mới"` : 'Chọn thầu phụ!', 'error'); return; }
    if (!draft.project) { toast('Chọn công trình!', 'error'); return; }
    save.mutate({ id: draft.id, date: draft.date, subcontractorId: sub.id, projectId: draft.project, value: draft.value, variation: draft.variation, description: draft.description, items: draft.items }, {
      onSuccess: () => { toast(draft.id ? 'Đã cập nhật hợp đồng thầu phụ' : `Đã thêm hợp đồng thầu phụ · ${sub.name}`); onDone(); },
      onError: (e) => toast(`Chưa lưu được: ${e.message}`, 'error'),
    });
  };
  return (
    <>
      <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2">
        <Field label="Ngày"><Input type="date" aria-label="Ngày hợp đồng" value={draft.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Thầu phụ *">
          <Combo aria-label="Thầu phụ" placeholder="Chọn / gõ tên thầu phụ…" value={draft.sub} onChange={(v) => set('sub', v)} items={subs} groupLabel="Thầu phụ"
            onCreate={(name) => createParty.mutateAsync({ table: 'subcontractors', name }).catch((e: Error) => { toast(e.message, 'error'); return ''; })} />
        </Field>
        <Field label="Công trình *" className="sm:col-span-2">
          <Select aria-label="Công trình" value={draft.project} onChange={(e) => set('project', e.target.value)}>
            <option value="">— Chọn công trình —</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Giá trị hợp đồng"><MoneyInput aria-label="Giá trị hợp đồng" value={draft.value} onChange={(v) => set('value', v)} /></Field>
        <Field label="Phát sinh"><MoneyInput aria-label="Phát sinh" value={draft.variation} onChange={(v) => set('variation', v)} /></Field>
        <Field label="Nội dung" className="sm:col-span-2"><Input aria-label="Nội dung hợp đồng" value={draft.description} onChange={(e) => set('description', e.target.value)} placeholder="Nhân công sơn nước…" /></Field>
        <div className="sm:col-span-2">
          <ItemsEditor items={draft.items} onChange={(v) => set('items', v)} />
          {draft.items.length ? <Button size="sm" className="mt-1.5" onClick={() => set('value', contractItemsTotal(draft.items))}>Lấy tổng hạng mục làm Giá trị hợp đồng</Button> : null}
        </div>
      </div>
      <FormActions>
        {draft.id ? <Button onClick={onDone}>Hủy sửa</Button> : null}
        <Button variant="primary" data-testid="hdtp-save" disabled={save.isPending} onClick={submit}><Icon name={draft.id ? 'save' : 'add'} />{save.isPending ? 'Đang lưu…' : draft.id ? 'Lưu hợp đồng' : 'Thêm hợp đồng'}</Button>
      </FormActions>
    </>
  );
}

/** Phiếu chi tính cho hợp đồng này: gắn thẳng HĐ, hoặc chưa gắn HĐ nào nhưng cùng cặp thầu phụ × công trình */
const paymentsOf = (data: PayData, h: Subcontract) => data.payments
  .filter((p) => p.kind !== 'supplier_payment' && (p.subcontract_id === h.id || (!p.subcontract_id && p.subcontractor_id === h.subcontractor_id && p.project_id === h.project_id)))
  .sort((a, b) => a.date.localeCompare(b.date));

function ContractDetail({ ctx, h, debt, onEdit }: { ctx: Ctx; h: Subcontract; debt: number; onEdit: () => void }) {
  const { data, calc } = ctx;
  const toast = useToast();
  const access = useAccess();
  const pay = useCreatePayments(), del = useDeleteSubcontract();
  const [date, setDate] = useState(todayIso());
  const [amount, setAmount] = useState(Math.max(0, debt));
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const list = paymentsOf(data, h);
  const editable = canEditRow(access, 'payables', h.created_by);
  const zalo = async () => {
    const c = calc.contract.get(h.id);
    const text = subcontractZaloText({
      subcontractor: data.subcontractorName(h.subcontractor_id), project: data.projectName(h.project_id), description: h.description, date: h.date,
      total: c?.total ?? subcontractTotal(h), paid: c?.paid ?? 0, debt: c?.debt ?? subcontractTotal(h), payments: list,
    });
    { const ok = await copyText(text); toast(ok ? 'Đã chép — dán vào Zalo' : 'Trình duyệt chặn chép, thử lại', ok ? 'ok' : 'error'); }
  };
  // Trả xong (hoặc máy khác vừa trả) thì số gợi ý theo nợ mới, không để nguyên số cũ kẻo bấm trả 2 lần
  useEffect(() => { setAmount(Math.max(0, debt)); }, [debt]);
  const submit = () => {
    if (pay.isPending) return;
    if (amount <= 0) { toast('Nhập số tiền > 0!', 'error'); return; }
    pay.mutate([{ kind: 'advance', date, amount, note: note || 'Ứng thêm', mode: 'fifo', picks: [], supplierId: null, subcontractorId: h.subcontractor_id, projectId: h.project_id, subcontractId: h.id }], {
      onSuccess: () => { toast(`Đã ghi phiếu chi ${formatMoney(amount)} · ${data.subcontractorName(h.subcontractor_id)}`); setNote(''); },
      onError: (e) => toast(`Chưa lưu được: ${e.message}`, 'error'),
    });
  };
  return (
    <div className="grid gap-4 bg-surface-2 p-3 md:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0">
        <div className="mb-1.5 text-xs font-semibold text-muted">Lịch sử trả</div>
        {list.length && ctx.phone ? (
          <MiniList testId="hdtp-history" items={list.map((p) => ({
            key: p.id, title: formatDate(p.date), value: formatMoney(p.amount),
            trail: <AttachmentsButton target={{ bucket: 'documents', table: 'payments', id: p.id }} paths={p.attachment_paths} canEdit={canEditRow(access, 'payments', p.created_by)} label="Ảnh / tệp phiếu chi" />,
            sub: <>{p.note}{!p.subcontract_id ? <span className="text-faint"> · chung cặp</span> : null}</>,
          }))} footer={list.length > 1 ? { label: `${list.length} lần trả`, value: formatMoney(sumOf(list, (p) => p.amount)) } : undefined} />
        ) : list.length ? (
          <table><thead><tr><th>Ngày</th><th>Nội dung</th><th className="!text-right">Số tiền</th></tr></thead>
            <tbody>{list.map((p) => <tr key={p.id}><td className="num whitespace-nowrap">{formatDate(p.date)}</td><td className="text-muted">{p.note}{!p.subcontract_id ? <small className="ml-1 text-faint">(chung cặp)</small> : null}</td><td className="num text-right whitespace-nowrap"><AttachmentsButton target={{ bucket: 'documents', table: 'payments', id: p.id }} paths={p.attachment_paths} canEdit={canEditRow(access, 'payments', p.created_by)} label="Ảnh / tệp phiếu chi" />{formatMoney(p.amount)}</td></tr>)}</tbody></table>
        ) : <span className="text-[13px] text-muted">Chưa trả lần nào</span>}
        {h.items.length ? <div className="mt-2 text-xs text-muted">Hạng mục: {h.items.map((i) => `${i.name} (${String(i.sl).replace('.', ',')} ${i.donVi})`).join(' · ')}</div> : null}
        <div className="mt-2 max-w-[420px]"><AttachmentList target={{ bucket: 'documents', table: 'subcontracts', id: h.id }} paths={h.attachment_paths} canEdit={editable} label="Ảnh / tệp hợp đồng" /></div>
        <div className="mt-2 flex flex-wrap gap-2">
          {editable ? <Button size="sm" onClick={onEdit}><Icon name="edit" />Sửa HĐ</Button> : null}
          <Button size="sm" data-testid="hdtp-zalo" onClick={() => void zalo()}><Icon name="chat" />Copy Zalo</Button>
          {editable ? <Button size="sm" variant="ghost-danger" onClick={() => setConfirm(true)}><Icon name="delete" />Xóa HĐ</Button> : null}
        </div>
      </div>
      {ctx.canPay ? (
        <div className="grid content-start gap-2 rounded-lg border border-line bg-surface p-3">
          <div className="text-xs font-semibold text-muted">Trả thêm</div>
          <Input type="date" aria-label="Ngày trả" value={date} onChange={(e) => setDate(e.target.value)} />
          <MoneyInput aria-label="Số tiền trả" value={amount} onChange={setAmount} />
          <Input aria-label="Nội dung trả" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Nội dung (không bắt buộc)" />
          <Button variant="primary" data-testid="hdtp-pay" disabled={pay.isPending} onClick={submit}><Icon name="add" />Ghi nhận trả</Button>
        </div>
      ) : null}
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Xóa hợp đồng thầu phụ?" danger busy={del.isPending} confirmLabel="Xóa"
        message={<>Xóa hợp đồng {formatMoney(subcontractTotal(h))} của {data.subcontractorName(h.subcontractor_id)}. Các phiếu chi đã ghi vẫn giữ nguyên. Hợp đồng vào Thùng rác.</>}
        onConfirm={() => del.mutate(h.id, { onSuccess: () => { setConfirm(false); toast('Đã xóa hợp đồng'); }, onError: (e) => { setConfirm(false); toast(`Chưa xóa được: ${e.message}`, 'error'); } })} />
    </div>
  );
}

function ContractsTab({ ctx, onPay }: { ctx: Ctx; onPay: (h: Subcontract) => void }) {
  const { data, calc, years, phone, canAdd } = ctx;
  const [project, setProject] = useState('');
  const [status, setStatus, statusBase] = useYearDefault('debt');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [draft, setDraft] = useState<ContractDraft>(blankContract);
  const [formOpen, setFormOpen] = useState(false);
  const rows = useMemo(() => data.subcontracts
    .map((h) => ({ h, c: calc.contract.get(h.id) ?? { subcontractId: h.id, total: subcontractTotal(h), paid: 0, debt: subcontractTotal(h) } }))
    .filter(({ h, c }) => inYearLoose(h.date, years) && (!project || h.project_id === project) && (!status || (status === 'debt' ? c.debt > 0 : c.debt <= 0))
      && matchesSearch(q, data.subcontractorName(h.subcontractor_id), h.description, data.projectName(h.project_id)))
    .sort((a, b) => (b.h.date ?? '').localeCompare(a.h.date ?? '')), [data, calc, years, project, status, q]);
  const T = { total: sumOf(rows, (r) => r.c.total), paid: sumOf(rows, (r) => r.c.paid), debt: sumOf(rows, (r) => Math.max(0, r.c.debt)) };
  const edit = (h: Subcontract) => {
    setDraft({ id: h.id, date: h.date ?? todayIso(), sub: data.subcontractorName(h.subcontractor_id), project: h.project_id, value: h.value, variation: h.legacy_variation, description: h.description ?? '', items: h.items });
    setFormOpen(true);
  };
  // Thêm mới: lỡ đóng bảng trượt thì chữ đang gõ vẫn còn, bấm Thêm mở lại đúng chỗ. Lưu xong mới xóa trắng.
  const add = () => { if (draft.id) setDraft(blankContract()); setFormOpen(true); };
  const addBtn = canAdd ? <Button variant="primary" data-testid="hdtp-add" onClick={add}><Icon name="add" />Thêm hợp đồng</Button> : null;
  const projectSel = <FilterSelect label="Công trình" value={project} onChange={setProject} options={projectFilterOptions(data, years, project)} />;
  const statusSel = <FilterSelect label="Trạng thái" value={status} onChange={setStatus} options={[{ value: 'debt', label: 'Còn nợ' }, { value: 'done', label: 'Đã trả đủ' }]} />;
  const payBtn = (h: Subcontract, debt: number) => (ctx.canPay && debt > 0 ? <Button size="sm" data-testid="hdtp-row-pay" onClick={(e) => { e.stopPropagation(); onPay(h); }}>Trả tiền</Button> : null);
  const done = () => { setDraft(blankContract()); setFormOpen(false); };
  const debtCell = (debt: number) => (debt > 0 ? <b className="num text-bad">{formatMoney(debt)}</b> : debt < 0 ? <Pill tone="warn">Trả dư {formatMoney(-debt)}</Pill> : <Pill tone="good">Đã trả đủ</Pill>);

  return (
    <>
      {phone ? (
        <>
          <PhoneFilters active={(project ? 1 : 0) + (status === statusBase ? 0 : 1)} onClear={() => { setProject(''); setStatus(statusBase); }} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm thầu phụ" />}>{projectSel}{statusSel}</PhoneFilters>
          {addBtn ? <PhoneAction>{addBtn}</PhoneAction> : null}
        </>
      ) : (
        <>
          <PageHeader title="Thầu phụ" actions={addBtn} />
          <FilterBar><SearchBox value={q} onChange={setQ} placeholder="Tìm thầu phụ, nội dung" />{projectSel}{statusSel}</FilterBar>
        </>
      )}
      <KpiStrip items={[
        { label: phone ? 'Giá trị hợp đồng' : 'Tổng giá trị hợp đồng', value: formatMoney(T.total), sub: `${rows.length} hợp đồng` },
        { label: 'Đã trả', value: formatMoney(T.paid), sub: `${Math.round(pct(T.paid, T.total))}%` },
        { label: 'Còn phải trả', value: <span data-testid="hdtp-debt-total">{formatMoney(T.debt)}</span>, tone: T.debt > 0 ? 'neg' : '' },
      ]} />
      <Card>
        {rows.length === 0 ? <EmptyState icon="handshake" title="Không có hợp đồng thầu phụ nào khớp bộ lọc" /> : phone ? (
          <MobileList bare>
            {rows.map(({ h, c }) => (
              <Fragment key={h.id}>
                <MobileCard onClick={() => setOpen(open === h.id ? null : h.id)}>
                  <MobileRow><b className="truncate">{data.subcontractorName(h.subcontractor_id)}</b>{debtCell(c.debt)}</MobileRow>
                  <MobileRow meta><span className="truncate">{data.projectName(h.project_id)} · {h.description}</span></MobileRow>
                  <div className="flex items-center gap-2 text-[13px] text-muted"><span className="min-w-0 flex-1"><HBar percent={pct(c.paid, c.total)} tone={c.debt <= 0 ? 'good' : 'accent'} /></span><span className="num">{Math.round(pct(c.paid, c.total))}%</span></div>
                  <MobileRow meta><span>Đã trả {formatMoney(c.paid)} / {formatMoney(c.total)}</span>{payBtn(h, c.debt) ?? <Icon name={open === h.id ? 'expand_less' : 'expand_more'} className="text-faint" />}</MobileRow>
                </MobileCard>
                {open === h.id ? <ContractDetail ctx={ctx} h={h} debt={c.debt} onEdit={() => edit(h)} /> : null}
              </Fragment>
            ))}
          </MobileList>
        ) : (
          <div className="tbl tbl-tight">
            <table data-testid="hdtp-table">
              <thead><tr><th className="w-[1%] col-pc" /><th className="col-pc">Ngày</th><th>Thầu phụ</th><th className="w-[24%]">Công trình</th><th className="w-[24%] col-wide">Nội dung</th><th className="!text-right">Giá trị</th><th className="!text-right col-tab">Đã trả</th><th className="col-wide" style={{ width: 120 }}>Tỉ lệ trả</th><th className="!text-right">Còn phải trả</th>{ctx.canPay ? <th className="w-[1%]" /> : null}</tr></thead>
              <tbody>
                {rows.map(({ h, c }) => (
                  <Fragment key={h.id}>
                    <tr className="cursor-pointer" tabIndex={0} aria-expanded={open === h.id} onClick={() => setOpen(open === h.id ? null : h.id)} onKeyDown={(e) => { if (e.key === 'Enter') setOpen(open === h.id ? null : h.id); }}>
                      <td className="col-pc"><Icon name={open === h.id ? 'expand_more' : 'chevron_right'} className="text-faint" /></td>
                      <td className="num col-pc">{formatDate(h.date)}</td>
                      <td className="cap"><b className="font-semibold">{data.subcontractorName(h.subcontractor_id)}</b><small className="num block text-muted min-[1280px]:hidden">{formatDate(h.date)}</small></td>
                      <td className="max-w-0 truncate" title={data.projectName(h.project_id)}>{data.projectName(h.project_id)}</td>
                      <td className="max-w-0 truncate text-muted col-wide" title={h.description ?? ''}>{h.description}</td>
                      <td className="num text-right">{formatMoney(c.total)}</td>
                      <td className="num col-tab text-right">{c.paid ? formatMoney(c.paid) : <Dash />}</td>
                      <td className="col-wide"><Ratio paid={c.paid} total={c.total} /></td>
                      <td className="text-right whitespace-nowrap">{debtCell(c.debt)}</td>
                      {ctx.canPay ? <td className="text-right">{payBtn(h, c.debt)}</td> : null}
                    </tr>
                    {open === h.id ? <tr><td colSpan={10} className="!p-0"><ContractDetail ctx={ctx} h={h} debt={c.debt} onEdit={() => edit(h)} /></td></tr> : null}
                  </Fragment>
                ))}
              </tbody>
              <tfoot><tr><td className="col-pc" /><td className="col-pc" /><td>{rows.length} hợp đồng</td><td /><td className="col-wide" /><td className="num text-right">{formatMoney(T.total)}</td><td className="num col-tab text-right">{formatMoney(T.paid)}</td><td className="col-wide" /><td className="num text-right">{formatMoney(T.debt)}</td>{ctx.canPay ? <td /> : null}</tr></tfoot>
            </table>
          </div>
        )}
      </Card>
      <Sheet wide open={formOpen} onOpenChange={(o) => { if (!o) { if (draft.id) done(); else setFormOpen(false); } }} title={draft.id ? 'Sửa hợp đồng thầu phụ' : 'Thêm hợp đồng thầu phụ'}>
        <div className="-m-4"><ContractForm ctx={ctx} draft={draft} setDraft={setDraft} onDone={done} /></div>
      </Sheet>
    </>
  );
}

// ───────────────────────── NHÀ CUNG CẤP ─────────────────────────
function StatementSheet({ ctx, supplierId, onClose, onPay }: { ctx: Ctx; supplierId: string; onClose: () => void; onPay: () => void }) {
  const { data, calc } = ctx;
  const access = useAccess();
  const name = data.supplierName(supplierId);
  const invoices = useMemo(() => data.credits.filter((c) => c.supplier_id === supplierId), [data, supplierId]);
  const payments = useMemo(() => data.payments.filter((p) => p.supplier_id === supplierId).sort((a, b) => a.date.localeCompare(b.date)), [data, supplierId]);
  const lines = useMemo(() => supplierStatement(invoices, data.allocations.filter((a) => payments.some((p) => p.id === a.payment_id))), [invoices, payments, data]);
  const allocated = useMemo(() => allocatedByPayment(data.allocations), [data]);
  const byId = new Map(invoices.map((i) => [i.id, i]));
  const s = calc.supplier.get(supplierId);
  const toast = useToast();
  const zalo = async () => {
    const text = supplierZaloText({
      supplier: name, today: todayIso(), creditInvoices: s?.creditInvoices ?? 0, paid: s?.paid ?? 0, debt: s?.debt ?? 0,
      open: lines.filter((l) => l.remaining > 0).map((l) => ({ date: l.date, project: data.projectName(l.project_id), description: byId.get(l.id)?.description, remaining: l.remaining })),
    });
    { const ok = await copyText(text); toast(ok ? 'Đã chép — dán vào Zalo' : 'Trình duyệt chặn chép, thử lại', ok ? 'ok' : 'error'); }
  };
  return (
    <Sheet wide open onOpenChange={(o) => { if (!o) onClose(); }} title={`Đối chiếu · ${name}`}
      footer={<><Button data-testid="ncc-zalo" onClick={() => void zalo()}><Icon name="chat" />Copy Zalo</Button><div className="flex-1" />{ctx.canPay ? <Button variant="primary" onClick={onPay}><Icon name="payments" />Trả tiền</Button> : null}</>}>
      <div className="grid grid-cols-3 gap-2 text-[13px]">
        <div><div className="text-xs text-muted">Tổng mua nợ</div><b className="num" data-testid="dc-total">{formatMoney(s?.creditInvoices ?? 0)}</b></div>
        <div><div className="text-xs text-muted">Đã trả</div><b className="num" data-testid="dc-paid">{formatMoney(s?.paid ?? 0)}</b></div>
        <div><div className="text-xs text-muted">Còn nợ</div><b className={`num ${(s?.debt ?? 0) > 0 ? 'text-bad' : 'text-good'}`} data-testid="dc-debt">{formatMoney(s?.debt ?? 0)}</b></div>
      </div>
      <div className="text-xs font-semibold text-muted">Hóa đơn mua nợ theo ngày ({lines.length})</div>
      {lines.length === 0 ? <EmptyState icon="receipt_long" title="Chưa có hóa đơn mua nợ" /> : ctx.phone ? (
        <MiniList testId="dc-list" items={lines.map((l) => ({
          key: l.id, title: data.projectName(l.project_id),
          sub: <>{formatDate(l.date)}{byId.get(l.id)?.description ? ` · ${byId.get(l.id)?.description}` : ''}</>,
          value: l.remaining > 0 ? <span className="text-bad">{formatMoney(l.remaining)}</span> : <Pill tone="good">Đã trả</Pill>,
          valueSub: l.paid && l.remaining > 0 ? `${formatMoney(l.paid)} / ${formatMoney(l.amount)}` : formatMoney(l.amount),
        }))} />
      ) : (
        <div className="tbl">
          <table data-testid="dc-table">
            <thead><tr><th>Ngày</th><th className="w-[30%]">Công trình</th><th className="w-[24%] col-pc">Nội dung</th><th className="!text-right">Tiền hàng</th><th className="!text-right">Đã trả</th><th className="!text-right">Còn lại</th></tr></thead>
            <tbody>
              {lines.map((l) => (
                <tr key={l.id}>
                  <td className="num whitespace-nowrap">{formatDate(l.date)}</td>
                  <td className="max-w-0 truncate" title={data.projectName(l.project_id)}>{data.projectName(l.project_id)}</td>
                  <td className="col-pc max-w-0 truncate text-muted" title={byId.get(l.id)?.description ?? ''}>{byId.get(l.id)?.description}</td>
                  <td className="num text-right">{formatMoney(l.amount)}</td>
                  <td className="num text-right">{l.paid ? formatMoney(l.paid) : <Dash />}</td>
                  <td className="text-right">{l.remaining > 0 ? <b className="num text-bad">{formatMoney(l.remaining)}</b> : <Pill tone="good">Đã trả</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className="text-xs font-semibold text-muted">Các lần trả tiền ({payments.length})</div>
      {payments.length === 0 ? <span className="text-[13px] text-muted">Chưa trả lần nào</span> : ctx.phone ? (
        <MiniList items={payments.map((p) => {
          const rest = p.amount - (allocated.get(p.id) ?? 0);
          return {
            key: p.id, title: formatDate(p.date), value: formatMoney(p.amount), trail: <AttachmentsButton target={{ bucket: 'documents', table: 'payments', id: p.id }} paths={p.attachment_paths} canEdit={canEditRow(access, 'payments', p.created_by)} label="Ảnh / tệp phiếu chi" />,
            sub: [p.allocation_mode === 'project' ? data.projectName(p.project_id) : MODE_LABEL[p.allocation_mode], p.note].filter(Boolean).join(' · '),
            valueSub: rest > 0 ? <span className="text-warn">chưa chia {formatMoney(rest)}</span> : undefined,
          };
        })} />
      ) : (
        <div className="tbl">
          <table>
            <thead><tr><th>Ngày</th><th>Cách chia</th><th>Nội dung</th><th className="!text-right">Số tiền</th><th className="!text-right">Chưa chia</th></tr></thead>
            <tbody>
              {payments.map((p) => {
                const rest = p.amount - (allocated.get(p.id) ?? 0);
                return (
                  <tr key={p.id}>
                    <td className="num whitespace-nowrap">{formatDate(p.date)}</td>
                    <td className="max-w-[170px] truncate">{p.allocation_mode === 'project' ? data.projectName(p.project_id) : MODE_LABEL[p.allocation_mode]}</td>
                    <td className="max-w-[150px] truncate text-muted">{p.note}</td>
                    <td className="num text-right whitespace-nowrap"><AttachmentsButton target={{ bucket: 'documents', table: 'payments', id: p.id }} paths={p.attachment_paths} canEdit={canEditRow(access, 'payments', p.created_by)} label="Ảnh / tệp phiếu chi" />{formatMoney(p.amount)}</td>
                    <td className="num text-right">{rest > 0 ? <span className="text-warn">{formatMoney(rest)}</span> : <Dash />}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <Note>So bảng này với bảng kê NCC gửi. “Đã trả” của từng hóa đơn là phần tiền app đã chia (cũ nhất trước, trừ phiếu có chỉ định công trình / hóa đơn).</Note>
    </Sheet>
  );
}

function SuppliersTab({ ctx, onPay }: { ctx: Ctx; onPay: (supplierName: string) => void }) {
  const { data, calc, years, phone } = ctx;
  const [project, setProject] = useState('');
  const [status, setStatus, statusBase] = useYearDefault('debt');
  const [q, setQ] = useState('');
  const [statement, setStatement] = useState<string | null>(null);
  // Đang lọc 1 công trình → mua nợ, đã trả, còn nợ chỉ tính phần của công trình đó (trước 25/12/2026 vẫn hiện số mọi công trình)
  const rows = useMemo(() => (project ? supplierProjectPayables(data.credits, data.payments, data.allocations, project) : [...calc.supplier.values()]).map((s) => {
    const inv = data.credits.filter((c) => c.supplier_id === s.supplierId && (!project || c.project_id === project));
    return { ...s, name: data.supplierName(s.supplierId), count: inv.length, projectIds: [...new Set(inv.map((c) => c.project_id))] };
  }).filter((r) => (!status || (status === 'debt' ? r.debt > 0 : r.debt <= 0)) && matchesSearch(q, r.name))
    .sort((a, b) => b.debt - a.debt || a.name.localeCompare(b.name, 'vi')), [calc, data, project, status, q]);
  const T = { buy: sumOf(rows, (r) => r.creditInvoices), paid: sumOf(rows, (r) => r.paid), debt: sumOf(rows, (r) => r.debt), count: sumOf(rows, (r) => r.count) };
  const where = (ids: string[]) => (ids.length === 0 ? '—' : ids.length === 1 ? data.projectName(ids[0]) : `${ids.length} công trình`);
  const projectSel = <FilterSelect label="Công trình" value={project} onChange={setProject} options={projectFilterOptions(data, years, project)} />;
  const statusSel = <FilterSelect label="Trạng thái" value={status} onChange={setStatus} options={[{ value: 'debt', label: 'Còn nợ' }, { value: 'done', label: 'Hết nợ' }]} />;
  const debtCell = (debt: number) => (debt > 0 ? <b className="num text-bad">{formatMoney(debt)}</b> : debt < 0 ? <Pill tone="warn">Trả trước {formatMoney(-debt)}</Pill> : <Pill tone="good">Hết nợ</Pill>);
  return (
    <>
      {phone ? (
        <>
          <PhoneFilters active={(project ? 1 : 0) + (status === statusBase ? 0 : 1)} onClear={() => { setProject(''); setStatus(statusBase); }} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm nhà cung cấp" />}>{projectSel}{statusSel}</PhoneFilters>
          {ctx.canPay ? <PhoneAction><Button variant="primary" onClick={() => onPay('')}><Icon name="payments" />Trả nhà cung cấp</Button></PhoneAction> : null}
        </>
      ) : (
        <>
          <PageHeader title="Nhà cung cấp" actions={ctx.canPay ? <Button variant="primary" onClick={() => onPay('')}><Icon name="payments" />Trả nhà cung cấp</Button> : null} />
          <FilterBar><SearchBox value={q} onChange={setQ} placeholder="Tìm nhà cung cấp" />{projectSel}{statusSel}</FilterBar>
        </>
      )}
      <KpiStrip items={[
        { label: 'Hóa đơn mua nợ', value: formatMoney(T.buy), sub: `${T.count} hóa đơn chưa tích “Đã TT”` },
        { label: 'Đã trả NCC', value: formatMoney(T.paid) },
        { label: 'Còn nợ NCC', value: <span data-testid="ncc-debt-total">{formatMoney(T.debt)}</span>, tone: T.debt > 0 ? 'neg' : '' },
      ]} />
      <Card>
        {rows.length === 0 ? <EmptyState icon="storefront" title="Không có nhà cung cấp nào khớp bộ lọc" /> : phone ? (
          <MobileList bare>
            {rows.map((r) => (
              <MobileCard key={r.supplierId} onClick={() => setStatement(r.supplierId)}>
                <MobileRow><b className="truncate">{r.name}</b>{debtCell(r.debt)}</MobileRow>
                <MobileRow meta><span className="truncate">{where(r.projectIds)} · {r.count} hóa đơn</span></MobileRow>
                <div className="flex items-center gap-2 text-[13px] text-muted"><span className="min-w-0 flex-1"><HBar percent={pct(r.paid, r.creditInvoices)} tone={r.debt <= 0 ? 'good' : 'accent'} /></span><span className="num">{Math.round(pct(r.paid, r.creditInvoices))}%</span></div>
                <MobileRow meta><span>Đã trả {formatMoney(r.paid)} / {formatMoney(r.creditInvoices)}</span>{ctx.canPay && r.debt > 0 ? <Button size="sm" onClick={(e) => { e.stopPropagation(); onPay(r.name); }}>Trả tiền</Button> : <Icon name="chevron_right" className="text-faint" />}</MobileRow>
              </MobileCard>
            ))}
          </MobileList>
        ) : (
          <div className="tbl">
            <table data-testid="ncc-table">
              <thead><tr><th>Nhà cung cấp</th><th className="w-[30%] col-pc">Công trình</th><th className="!text-right col-pc">Số hóa đơn</th><th className="!text-right">Mua nợ</th><th className="!text-right">Đã trả</th><th className="col-pc" style={{ width: 130 }}>Tỉ lệ trả</th><th className="!text-right">Còn nợ</th><th className="w-[1%]" /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.supplierId} className="cursor-pointer" tabIndex={0} onClick={() => setStatement(r.supplierId)} onKeyDown={(e) => { if (e.key === 'Enter') setStatement(r.supplierId); }}>
                    <td className="cap" title={r.name}><b className="font-semibold">{r.name}</b></td>
                    <td className="col-pc max-w-0 truncate" title={where(r.projectIds)}>{where(r.projectIds)}</td>
                    <td className="num col-pc text-right">{r.count}</td>
                    <td className="num text-right">{formatMoney(r.creditInvoices)}</td>
                    <td className="num text-right">{r.paid ? formatMoney(r.paid) : <Dash />}</td>
                    <td className="col-pc"><Ratio paid={r.paid} total={r.creditInvoices} /></td>
                    <td className="text-right whitespace-nowrap">{debtCell(r.debt)}</td>
                    <td className="whitespace-nowrap">
                      <Button size="sm" variant="ghost" className="col-pc" onClick={(e) => { e.stopPropagation(); setStatement(r.supplierId); }}>Đối chiếu</Button>
                      {ctx.canPay ? <Button size="sm" onClick={(e) => { e.stopPropagation(); onPay(r.name); }}>Trả tiền</Button> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {project ? <Note icon="filter_alt"><span data-testid="ncc-project-note">Đang tính riêng <b>{data.projectName(project)}</b>: hóa đơn mua nợ của công trình này và phần tiền đã chia vào đó. Bấm Đối chiếu để xem toàn bộ nợ của NCC.</span></Note> : null}
      <Note>Chỉ tính hóa đơn <b>chưa tích “Đã TT”</b>. Số nợ là nợ cộng dồn mọi năm (như sổ của NCC), không cắt theo năm đang chọn. Nợ về 0 thì NCC tự coi là đã tất toán.</Note>
      {statement ? <StatementSheet ctx={ctx} supplierId={statement} onClose={() => setStatement(null)} onPay={() => { const n = data.supplierName(statement); setStatement(null); onPay(n); }} /> : null}
    </>
  );
}

/** Tab con do khung Thầu Phụ & NCC chọn (Thầu phụ / Nhà cung cấp) */
export function PayablesPage({ tab }: { tab: PayablesTab }) {
  const phone = useLayoutMode() === 'phone';
  const access = useAccess();
  const { years: yearSel } = useYears();
  const years = useMemo(() => toYearFilter(yearSel), [yearSel]);
  const query = usePayData();
  const data = query.data;
  const calc = usePayCalc(data);
  const [pay, setPay] = useState<PayDraft | null>(null);
  if (query.isPending) return <Card><LoadingState label="Đang tải công nợ…" /></Card>;
  if (query.isError || !data || !calc) return <><Card><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Card></>;
  const ctx: Ctx = {
    data, calc, years, phone, canAdd: hasLevel(access.permissions, 'payables', 'add'), canPay: hasLevel(access.permissions, 'payments', 'add'),
    company: access.company.short_name || access.company.name,
  };
  return (
    <>
      {tab === 'contracts' ? <ContractsTab ctx={ctx} onPay={(h) => setPay(blankPayDraft({ kind: 'advance', party: data.subcontractorName(h.subcontractor_id), project: h.project_id, subcontractId: h.id }))} /> : <SuppliersTab ctx={ctx} onPay={(name) => setPay(blankPayDraft({ kind: 'supplier_payment', party: name }))} />}
      {pay ? <PaymentSheet draft={pay} setDraft={setPay} data={data} calc={calc} nccOnly={pay.kind === 'supplier_payment'} onClose={() => setPay(null)} /> : null}
    </>
  );
}
