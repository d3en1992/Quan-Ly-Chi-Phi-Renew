// Tab DOANH THU (PAGES.doanhthu / MP.doanhthu): HỢP ĐỒNG CHÍNH (form bên trái + danh sách, hạng mục, copy / dán khối lượng)
// và THU TIỀN (form phiếu thu, tiến độ thu theo công trình, sổ thu, ảnh phiếu thu). Phiếu thu tự động từ quyết toán chỉ xem.
import { AttachmentList, AttachmentsButton } from '@/features/attachments/Attachments';
import { useMemo, useState } from 'react';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { useYears } from '@/app/year';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { PhoneFilters, PhoneKpis, FilterSelect, HBar, MobileCard, MobileRow, Pager, SearchBox, Segmented, usePaged, FilterBar, KpiStrip, type Kpi } from '@/components/ui/data';
import { MobileList, PhoneAction } from '@/components/ui/phone';
import { Field, Input, MoneyInput, Select } from '@/components/ui/input';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, Pill } from '@/components/ui/misc';
import { FormActions, Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { contractItemsTotal, inYearLoose, mainContractTotal, percentOf, projectRevenue, sumOf, toYearFilter, type ContractItem, type YearFilter } from '@/lib/calc';
import { formatDate, formatMoney, formatShortMoney } from '@/lib/format';
import { hasLevel, moneyView } from '@/lib/permissions';
import { PhoneViewOnlyNote } from '@/features/placeholder/pages';
import { canEditRow, ItemsEditor } from '@/features/payments/shared';
import { matchesSearch, todayIso } from '@/features/reports/shared';
import { useProjectIdsInYear } from '@/features/reports/api';
import {
  RECEIPT_KIND, useDeleteContract, useDeleteReceipt, useRevData, useSaveContract, useSaveReceipt,
  type MainContract, type Receipt, type ReceiptKind, type ReceiptMethod, type RevData,
} from './api';

export type RevenueTab = 'contracts' | 'receipts';
type Ctx = { data: RevData; years: YearFilter; phone: boolean; canAdd: boolean; company: string; yearIds: Set<string> | null };
/** Ô chọn công trình chỉ hiện công trình của năm đang chọn (28/11/2026); công trình đang chọn luôn giữ */
const yearOpts = (ctx: Ctx, keep: string) => ctx.data.projectOptions.filter((p) => !ctx.yearIds || ctx.yearIds.has(p.id) || p.id === keep);
const Dash = () => <span className="text-faint">—</span>;
const pct = (a: number, b: number) => percentOf(a, b) ?? 0;

// ───────────────────────── HỢP ĐỒNG CHÍNH ─────────────────────────
type ContractDraft = { id: string | null; project: string; date: string; value: number; extra: number; variation: number; description: string; items: ContractItem[]; no: string; warranty: number };
const blankContract = (): ContractDraft => ({ id: null, project: '', date: todayIso(), value: 0, extra: 0, variation: 0, description: '', items: [], no: '', warranty: 0 });
const draftOfContract = (c: MainContract): ContractDraft => ({
  id: c.id, project: c.project_id, date: c.date ?? todayIso(), value: c.value, extra: c.extra_value, variation: c.legacy_variation, description: c.description ?? '', items: c.items,
  no: c.contract_no ?? '', warranty: c.warranty_amount ?? 0,
});

function ContractsTab({ ctx }: { ctx: Ctx }) {
  const { data, years, phone } = ctx;
  // Điện thoại chỉ xem hợp đồng chính (anh chốt 25/12/2026); thu tiền thì vẫn nhập được
  const canAdd = ctx.canAdd && !phone;
  const toast = useToast();
  const access = useAccess();
  const save = useSaveContract(), del = useDeleteContract();
  const [draft, setDraft] = useState<ContractDraft>(blankContract);
  const [formOpen, setFormOpen] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const set = <K extends keyof ContractDraft>(k: K, v: ContractDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const existing = draft.id ? data.contracts.find((c) => c.id === draft.id) : undefined;
  const editable = phone ? false : !existing ? canAdd : canEditRow(access, 'revenue', existing.created_by);
  // Mỗi công trình 1 hợp đồng: chọn công trình đã có hợp đồng → nạp hợp đồng đó để sửa
  const pickProject = (id: string) => { const c = data.contractOf(id); setDraft(c ? draftOfContract(c) : { ...blankContract(), project: id, date: draft.date }); };
  const reset = () => { setDraft(blankContract()); setFormOpen(false); };
  const total = mainContractTotal({ value: draft.value, extra_value: draft.extra, legacy_variation: draft.variation });

  const rows = useMemo(() => data.contracts.filter((c) => inYearLoose(c.date, years))
    .sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')), [data, years]);

  const submit = () => {
    if (save.isPending) return;
    if (!draft.project) { toast('Chọn công trình!', 'error'); return; }
    save.mutate({ id: draft.id, projectId: draft.project, date: draft.date, value: draft.value, extra: draft.extra, variation: draft.variation, description: draft.description, customerName: data.ownerOf(draft.project), items: draft.items, contractNo: draft.no, warranty: draft.warranty || null }, {
      onSuccess: () => { toast(`${draft.id ? 'Đã cập nhật' : 'Đã lưu'} hợp đồng · ${data.projectName(draft.project)}`); reset(); },
      onError: (e) => toast(`Chưa lưu được: ${e.message}`, 'error'),
    });
  };

  const form = (
    <>
      <fieldset disabled={!editable} className="grid min-w-0 grid-cols-2 gap-3 p-4">
        <Field label="Công trình *" className="col-span-2">
          <Select aria-label="Công trình" value={draft.project} onChange={(e) => pickProject(e.target.value)}>
            <option value="">— Chọn công trình —</option>
            {yearOpts(ctx, draft.project).map((p) => <option key={p.id} value={p.id}>{p.name}{data.contractOf(p.id) ? ' ✓' : ''}</option>)}
          </Select>
        </Field>
        <Field label="Số hợp đồng"><Input aria-label="Số hợp đồng" value={draft.no} onChange={(e) => set('no', e.target.value)} placeholder="03 - XDHT" /></Field>
        <Field label="Ngày"><Input type="date" aria-label="Ngày hợp đồng" value={draft.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="Chủ đầu tư" className="col-span-2"><Input aria-label="Chủ đầu tư" readOnly disabled value={draft.project ? data.ownerOf(draft.project) || '—' : ''} /></Field>
        <Field label="Giá trị HĐ chính"><MoneyInput aria-label="Giá trị HĐ chính" value={draft.value} onChange={(v) => set('value', v)} /></Field>
        <Field label="Giá trị HĐ phụ"><MoneyInput aria-label="Giá trị HĐ phụ" value={draft.extra} onChange={(v) => set('extra', v)} /></Field>
        <Field label="Phát sinh"><MoneyInput aria-label="Phát sinh" value={draft.variation} onChange={(v) => set('variation', v)} /></Field>
        <Field label="Giữ bảo hành"><MoneyInput aria-label="Giữ bảo hành" value={draft.warranty} onChange={(v) => set('warranty', v)} /></Field>
        <Field label="Nội dung" className="col-span-2"><Input aria-label="Nội dung hợp đồng" value={draft.description} onChange={(e) => set('description', e.target.value)} placeholder="Thi công trọn gói phần thô + hoàn thiện" /></Field>
        <div className={editable || draft.items.length ? 'col-span-2' : 'hidden'}>
          <ItemsEditor items={draft.items} onChange={(v) => set('items', v)} disabled={!editable} />
          {draft.items.length && editable ? <Button size="sm" className="mt-1.5" onClick={() => set('value', contractItemsTotal(draft.items))}>Lấy tổng hạng mục làm Giá trị HĐ chính</Button> : null}
        </div>
        <div className="col-span-2 text-[13px] text-muted">Tổng hợp đồng: <b className="num text-fg" data-testid="hdc-total">{formatMoney(total)}</b> đ</div>
      </fieldset>
      {existing ? <div className="px-4 pb-3"><AttachmentList target={{ bucket: 'documents', table: 'main_contracts', id: existing.id }} paths={existing.attachment_paths} canEdit={editable} label="Ảnh / tệp hợp đồng" /></div> : null}
      {editable ? (
        <FormActions>
          {draft.id ? <Button variant="ghost-danger" onClick={() => setConfirm(true)}><Icon name="delete" />Xóa</Button> : null}
          <div className="flex-1" />
          <Button onClick={reset}>Hủy</Button>
          <Button variant="primary" data-testid="hdc-save" disabled={save.isPending} onClick={submit}><Icon name="save" />{save.isPending ? 'Đang lưu…' : 'Lưu hợp đồng'}</Button>
        </FormActions>
      ) : canAdd ? <FormActions><Button onClick={reset}><Icon name="close" />Đóng</Button></FormActions> : null}
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Xóa hợp đồng chính?" danger busy={del.isPending} confirmLabel="Xóa"
        message={<>Xóa hợp đồng {formatMoney(total)} của {data.projectName(draft.project)}. Phiếu thu đã ghi vẫn giữ nguyên. Hợp đồng vào Thùng rác.</>}
        onConfirm={() => { if (!draft.id) return; del.mutate(draft.id, { onSuccess: () => { setConfirm(false); toast('Đã xóa hợp đồng'); reset(); }, onError: (e) => { setConfirm(false); toast(`Chưa xóa được: ${e.message}`, 'error'); } }); }} />
    </>
  );
  const [q, setQ] = useState('');
  const shown = rows.filter((c) => matchesSearch(q, data.projectName(c.project_id), data.ownerOf(c.project_id), c.description));
  const kpis = [
    { label: 'Hợp đồng gốc', value: formatMoney(sumOf(shown, (c) => c.value)) },
    { label: 'Phụ, phát sinh', value: formatMoney(sumOf(shown, (c) => mainContractTotal(c) - c.value)) },
    { label: 'Tổng giá trị', value: formatMoney(sumOf(shown, mainContractTotal)) },
  ];
  const open = (c: MainContract) => { setDraft(draftOfContract(c)); setFormOpen(true); };

  const list = (
    <Card>
      {shown.length === 0 ? <EmptyState icon="description" title="Chưa có hợp đồng chính trong kỳ này" /> : phone ? (
        <MobileList bare title="Hợp đồng chính" count={`${shown.length} hợp đồng`}>
          {shown.map((c) => (
            <MobileCard key={c.id} onClick={() => open(c)}>
              <MobileRow><b className="truncate">{data.projectName(c.project_id)}</b><span className="flex items-center gap-1"><AttachmentsButton target={{ bucket: 'documents', table: 'main_contracts', id: c.id }} paths={c.attachment_paths} canEdit={false} label="Ảnh / tệp hợp đồng" /><b className="num">{formatShortMoney(mainContractTotal(c))}</b></span></MobileRow>
              <MobileRow meta><span className="truncate">{formatDate(c.date)} · {data.ownerOf(c.project_id) || '—'}</span></MobileRow>
            </MobileCard>
          ))}
        </MobileList>
      ) : (
        <div className="tbl">
          <table data-testid="hdc-table">
            <thead><tr><th>Ngày</th><th className="w-[40%]">Công trình</th><th className="w-[18%] col-pc">Chủ đầu tư</th><th className="!text-right">Hợp đồng gốc</th><th className="!text-right">Phụ, phát sinh</th><th className="!text-right">Tổng giá trị</th></tr></thead>
            <tbody>
              {shown.map((c) => (
                <tr key={c.id} className="cursor-pointer" tabIndex={0} onClick={() => open(c)} onKeyDown={(e) => { if (e.key === 'Enter') open(c); }}>
                  <td className="num whitespace-nowrap">{formatDate(c.date)}</td>
                  <td className="max-w-0"><span className="flex items-center gap-1"><b className="min-w-0 truncate font-semibold" title={data.projectName(c.project_id)}>{data.projectName(c.project_id)}</b><AttachmentsButton target={{ bucket: 'documents', table: 'main_contracts', id: c.id }} paths={c.attachment_paths} canEdit={canEditRow(access, 'revenue', c.created_by)} label="Ảnh / tệp hợp đồng" /></span></td>
                  <td className="col-pc max-w-0 truncate text-muted">{data.ownerOf(c.project_id)}</td>
                  <td className="num text-right">{formatMoney(c.value)}</td>
                  <td className="num text-right">{mainContractTotal(c) - c.value ? formatMoney(mainContractTotal(c) - c.value) : <Dash />}</td>
                  <td className="num text-right"><b>{formatMoney(mainContractTotal(c))}</b></td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr><td colSpan={2}>{shown.length} hợp đồng</td><td className="col-pc" /><td className="num text-right">{formatMoney(sumOf(shown, (c) => c.value))}</td><td className="num text-right">{formatMoney(sumOf(shown, (c) => mainContractTotal(c) - c.value))}</td><td className="num text-right">{formatMoney(sumOf(shown, mainContractTotal))}</td></tr></tfoot>
          </table>
        </div>
      )}
    </Card>
  );

  if (phone) {
    return (
      <>
        <PhoneFilters active={0} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm công trình, chủ đầu tư" />} />
        <PhoneKpis items={kpis} />
        <PhoneViewOnlyNote what="hợp đồng chính" />
        {list}
        <Sheet wide open={formOpen} onOpenChange={(o) => { if (!o) reset(); }} title="Hợp đồng chính"><div className="-m-4">{form}</div></Sheet>
      </>
    );
  }
  return (
    <>
      <PageHeader title="Hợp đồng chính" actions={canAdd ? <Button variant="primary" data-testid="hdc-add" onClick={() => { setDraft(blankContract()); setFormOpen(true); }}><Icon name="add" />Thêm hợp đồng</Button> : null} />
      <FilterBar><SearchBox value={q} onChange={setQ} placeholder="Tìm công trình, chủ đầu tư" /></FilterBar>
      <KpiStrip items={kpis} />
      {list}
      <Sheet wide open={formOpen} onOpenChange={(o) => { if (!o) reset(); }} title={!editable ? 'Hợp đồng chính' : draft.id ? 'Sửa hợp đồng chính' : 'Thêm hợp đồng chính'}><div className="-m-4">{form}</div></Sheet>
    </>
  );
}

// ───────────────────────── THU TIỀN ─────────────────────────
type ReceiptDraft = { id: string | null; project: string; date: string; kind: ReceiptKind; amount: number; note: string; method: ReceiptMethod | null };
const blankReceipt = (project = ''): ReceiptDraft => ({ id: null, project, date: todayIso(), kind: 'stage', amount: 0, note: '', method: null });
const METHOD_OPTS: { value: ReceiptMethod; label: string }[] = [{ value: 'transfer', label: 'Chuyển khoản' }, { value: 'cash', label: 'Tiền mặt' }];
const METHOD_LABEL: Record<ReceiptMethod, string> = { transfer: 'CK', cash: 'Tiền mặt' };
const KIND_OPTS = (['advance', 'stage', 'settlement', 'other'] as const).map((k) => ({ value: k, label: RECEIPT_KIND[k]!.label }));

function ReceiptsTab({ ctx }: { ctx: Ctx }) {
  const { data, years, phone, canAdd } = ctx;
  const toast = useToast();
  const access = useAccess();
  const save = useSaveReceipt(), del = useDeleteReceipt();
  const [draft, setDraft] = useState<ReceiptDraft>(blankReceipt);
  const [formOpen, setFormOpen] = useState(false);
  const [project, setProject] = useState('');
  const [q, setQ] = useState('');
  const [confirm, setConfirm] = useState(false);
  const set = <K extends keyof ReceiptDraft>(k: K, v: ReceiptDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const reset = () => { setDraft(blankReceipt()); setFormOpen(false); };

  const of = <T extends { project_id: string }>(rows: T[], id: string) => rows.filter((r) => r.project_id === id);
  // Còn phải thu của công trình SAU phiếu đang gõ (toàn vòng đời) — thay phiếu đang sửa bằng số mới rồi tính bằng công thức chung
  const seeContract = moneyView(access.permissions).contract;
  const after = useMemo(() => {
    if (!draft.project) return null;
    const others = of(data.receipts, draft.project).filter((r) => r.id !== draft.id);
    return projectRevenue(of(data.contracts, draft.project), [...others, { project_id: draft.project, date: draft.date, amount: draft.amount }], of(data.settlements, draft.project), []);
  }, [data, draft.project, draft.id, draft.date, draft.amount]);

  const progress = useMemo(() => data.projectOptions.map((p) => {
    const receipts = of(data.receipts, p.id);
    const rev = projectRevenue(of(data.contracts, p.id), receipts, of(data.settlements, p.id), years);
    return { p, rev, count: receipts.filter((r) => inYearLoose(r.date, years)).length };
  }).filter((r) => (r.rev.contractValue > 0 || r.rev.received > 0) && (!project || r.p.id === project))
    .sort((a, b) => b.rev.receivable - a.rev.receivable), [data, years, project]);
  const ledger = useMemo(() => data.receipts.filter((r) => inYearLoose(r.date, years) && (!project || r.project_id === project) && matchesSearch(q, data.projectName(r.project_id), r.note))
    .sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? '')), [data, years, project, q]);
  const paged = usePaged(ledger, 30, `${project}|${q}|${years.join()}`);

  const submit = () => {
    if (save.isPending) return;
    if (!draft.project) { toast('Chọn công trình!', 'error'); return; }
    if (draft.amount <= 0) { toast('Nhập số tiền > 0!', 'error'); return; }
    save.mutate({ id: draft.id, projectId: draft.project, date: draft.date, amount: draft.amount, kind: draft.kind, note: draft.note, method: draft.method }, {
      onSuccess: () => {
        toast(`${draft.id ? 'Đã cập nhật' : 'Đã lưu'} phiếu thu ${formatMoney(draft.amount)} · ${data.projectName(draft.project)}`);
        reset();
      },
      onError: (e) => toast(`Chưa lưu được: ${e.message}`, 'error'),
    });
  };
  const open = (r: Receipt) => {
    if (r.is_auto) { toast('Phiếu thu tự động từ quyết toán: sửa / xóa ở tab Quyết Toán.', 'error'); return; }
    if (!canEditRow(access, 'receipts', r.created_by)) { toast('Phiếu do người khác nhập — bạn chỉ xem được.', 'error'); return; }
    setDraft({ id: r.id, project: r.project_id, date: r.date, kind: r.kind as ReceiptKind, amount: r.amount, note: r.note ?? '', method: r.method ?? null });
    setFormOpen(true);
  };

  const form = (
    <>
      <div className="grid min-w-0 grid-cols-2 gap-3 p-4">
        <Field label="Công trình *" className="col-span-2">
          <Select aria-label="Công trình" value={draft.project} onChange={(e) => set('project', e.target.value)}>
            <option value="">— Chọn công trình —</option>
            {yearOpts(ctx, draft.project).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </Select>
        </Field>
        <Field label="Ngày"><Input type="date" aria-label="Ngày thu" value={draft.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <div className="col-span-2 grid gap-1 text-xs font-medium text-muted"><span>Loại thu</span><div><Segmented value={draft.kind} onChange={(k) => set('kind', k)} options={KIND_OPTS} /></div></div>
        <div className="col-span-2 grid gap-1 text-xs font-medium text-muted"><span>Hình thức</span><div><Segmented value={draft.method ?? ('' as ReceiptMethod)} onChange={(m) => set('method', m)} options={METHOD_OPTS} /></div></div>
        <Field label="Số tiền" className="col-span-2"><MoneyInput aria-label="Số tiền thu" value={draft.amount} onChange={(v) => set('amount', v)} /></Field>
        <Field label="Ghi chú" className="col-span-2"><Input aria-label="Ghi chú" value={draft.note} onChange={(e) => set('note', e.target.value)} placeholder="Đợt 3 — xong sàn tầng 2" /></Field>
        {after && seeContract ? <div className="col-span-2 text-[13px] text-muted">Còn phải thu công trình này sau phiếu: <b className={`num ${after.receivable < 0 ? 'text-warn' : 'text-fg'}`} data-testid="thu-after">{formatMoney(after.receivable)}</b>{after.receivable < 0 ? ' (thu vượt giá trị hợp đồng)' : ''}</div> : null}
        {draft.id ? <div className="col-span-2"><AttachmentList target={{ bucket: 'documents', table: 'receipts', id: draft.id }} paths={data.receipts.find((r) => r.id === draft.id)?.attachment_paths} canEdit label="Ảnh / tệp phiếu thu" /></div> : null}
      </div>
      <FormActions>
        {draft.id ? <Button variant="ghost-danger" onClick={() => setConfirm(true)}><Icon name="delete" />Xóa</Button> : null}
        <div className="flex-1" />
        {draft.id ? <Button onClick={reset}>Hủy sửa</Button> : null}
        <Button variant="primary" data-testid="thu-save" disabled={save.isPending} onClick={submit}><Icon name="save" />{save.isPending ? 'Đang lưu…' : 'Lưu phiếu thu'}</Button>
      </FormActions>
      <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Xóa phiếu thu?" danger busy={del.isPending} confirmLabel="Xóa"
        message={<>Xóa phiếu thu {formatMoney(draft.amount)} ngày {formatDate(draft.date)} của {data.projectName(draft.project)}. Phiếu vào Thùng rác.</>}
        onConfirm={() => { if (!draft.id) return; del.mutate({ id: draft.id, is_auto: false }, { onSuccess: () => { setConfirm(false); toast('Đã xóa phiếu thu'); reset(); }, onError: (e) => { setConfirm(false); toast(`Chưa xóa được: ${e.message}`, 'error'); } }); }} />
    </>
  );
  const kindPill = (r: Receipt) => <><Pill tone={RECEIPT_KIND[r.kind]?.tone ?? 'neutral'}>{RECEIPT_KIND[r.kind]?.label ?? r.kind}</Pill>{r.method ? <> <Pill>{METHOD_LABEL[r.method]}</Pill></> : null}{r.is_auto ? <> <Pill>Tự động</Pill></> : null}</>;
  const [more, setMore] = useState(false);
  const shown = progress.filter((x) => matchesSearch(q, x.p.name));
  const kpis: Kpi[] = [
    { label: 'Tổng giá trị', value: formatMoney(sumOf(shown, (x) => x.rev.contractValue)) },
    { label: 'Đã thu', value: formatMoney(sumOf(shown, (x) => x.rev.received)), tone: 'pos' },
    { label: 'Còn phải thu', value: formatMoney(sumOf(shown, (x) => Math.max(0, x.rev.receivable))), tone: 'neg' },
  ];
  const pick = (id: string) => { if (!canAdd) return; setDraft({ ...blankReceipt(id), date: draft.date }); setFormOpen(true); };

  if (phone) {
    return (
      <>
        <PhoneFilters active={project ? 1 : 0} onClear={() => setProject('')} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm công trình" />}>
          <FilterSelect label="Công trình" value={project} onChange={setProject} options={yearOpts(ctx, project).map((p) => ({ value: p.id, label: p.name }))} />
        </PhoneFilters>
        {canAdd ? <PhoneAction><Button variant="primary" data-testid="thu-add" onClick={() => { setDraft(blankReceipt()); setFormOpen(true); }}><Icon name="add" />Phiếu thu mới</Button></PhoneAction> : null}
        {!seeContract ? null : progress.length === 0 ? <Card><EmptyState icon="attach_money" title="Chưa có hợp đồng / phiếu thu trong kỳ này" /></Card> : (
          <>
            <PhoneKpis items={kpis} />
            <MobileList title="Tiến độ thu theo công trình" count={progress.length}>
              {shown.slice(0, more ? undefined : 8).map(({ p, rev }) => (
                <MobileCard key={p.id} onClick={() => pick(p.id)}>
                  <MobileRow><b className="truncate">{p.name}</b>{rev.receivable > 0 ? <b className="num text-bad">{formatShortMoney(rev.receivable)}</b> : <Pill tone="good">Thu đủ</Pill>}</MobileRow>
                  <div className="flex items-center gap-2 text-[13px] text-muted"><span className="min-w-0 flex-1"><HBar percent={pct(rev.received, rev.contractValue)} tone="good" /></span><span className="num">{pct(rev.received, rev.contractValue)}%</span></div>
                  <MobileRow meta><span>Đã thu {formatShortMoney(rev.received)} / {formatShortMoney(rev.contractValue)}</span></MobileRow>
                </MobileCard>
              ))}
              {!more && progress.length > 8 && !q ? <button type="button" className="h-12 w-full text-[14px] font-medium text-accent" onClick={() => setMore(true)}>Xem đủ {progress.length} công trình</button> : null}
            </MobileList>
          </>
        )}
        <MobileList title="Phiếu thu gần đây" count={`${ledger.length} phiếu`}>
          {ledger.length === 0 ? <div className="px-3.5 py-4 text-center text-[14px] text-muted">Chưa có phiếu thu.</div> : null}
          {ledger.slice(0, 20).map((r) => (
            <MobileCard key={r.id} onClick={() => open(r)}>
              <MobileRow><b className="min-w-0 truncate">{data.projectName(r.project_id)}</b><b className="num">{formatMoney(r.amount)}</b></MobileRow>
              <MobileRow meta><span className="min-w-0 truncate">{formatDate(r.date)}{r.note ? ` · ${r.note}` : ''}</span><span className="flex shrink-0 items-center gap-1"><AttachmentsButton target={{ bucket: 'documents', table: 'receipts', id: r.id }} paths={r.attachment_paths} canEdit={!r.is_auto && canEditRow(access, 'receipts', r.created_by)} label="Ảnh / tệp phiếu thu" />{kindPill(r)}</span></MobileRow>
            </MobileCard>
          ))}
        </MobileList>
        <Sheet open={formOpen} onOpenChange={(o) => { if (!o) reset(); }} title={draft.id ? 'Sửa phiếu thu' : 'Phiếu thu mới'}><div className="-m-4">{form}</div></Sheet>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Thu tiền" actions={canAdd ? <Button variant="primary" data-testid="thu-add" onClick={() => { setDraft(blankReceipt(project)); setFormOpen(true); }}><Icon name="add" />Thêm phiếu thu</Button> : null} />
      <FilterBar>
        <SearchBox value={q} onChange={setQ} placeholder="Tìm công trình, ghi chú" />
        <FilterSelect label="Công trình" value={project} onChange={setProject} options={yearOpts(ctx, project).map((p) => ({ value: p.id, label: p.name }))} />
      </FilterBar>
      {/* Tiến độ thu cần giá trị hợp đồng: không được xem hợp đồng thì ẩn cả khung, không hiện số sai */}
      {!seeContract ? null : shown.length === 0 ? (progress.length ? null : <Card><EmptyState icon="attach_money" title="Chưa có hợp đồng / phiếu thu trong kỳ này" /></Card>) : (
        <>
          <KpiStrip items={kpis} />
          <Card>
            <CardHeader title="Tiến độ thu" sub={canAdd ? 'theo công trình, bấm một dòng để ghi phiếu thu' : 'theo công trình'} />
            <div className="tbl">
              <table data-testid="thu-progress">
                <thead><tr><th className="w-[36%]">Công trình</th><th className="!text-right">Tổng giá trị</th><th className="!text-right">Đã thu</th><th style={{ width: 130 }}>Tỉ lệ thu</th><th className="!text-right">Còn phải thu</th><th className="!text-right col-pc">Số đợt</th></tr></thead>
                <tbody>
                  {shown.slice(0, more ? undefined : 10).map(({ p, rev, count }) => (
                    <tr key={p.id} data-project={p.id} className="cursor-pointer" tabIndex={0} onClick={() => pick(p.id)} onKeyDown={(e) => { if (e.key === 'Enter') pick(p.id); }}>
                      <td className="max-w-0 truncate" title={p.name}><b className="font-semibold">{p.name}</b></td>
                      <td className="num text-right">{formatMoney(rev.contractValue)}</td>
                      <td className="num text-right">{formatMoney(rev.received)}</td>
                      <td><div className="flex items-center gap-2"><div className="min-w-[50px] flex-1"><HBar percent={pct(rev.received, rev.contractValue)} tone="good" /></div><span className="num text-[13px] text-muted">{pct(rev.received, rev.contractValue)}%</span></div></td>
                      <td className={`num text-right ${rev.receivable > 0 ? 'text-bad' : ''}`}>{rev.receivable ? formatMoney(rev.receivable) : <Dash />}</td>
                      <td className="num text-right col-pc">{count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {!more && shown.length > 10 ? <button type="button" className="h-11 w-full border-t border-line-soft text-[14px] font-medium text-accent hover:bg-surface-2" onClick={() => setMore(true)}>Xem đủ {shown.length} công trình</button> : null}
          </Card>
        </>
      )}
      <Card>
        <CardHeader title="Phiếu thu" sub={`${ledger.length} phiếu · ${formatShortMoney(sumOf(ledger, (r) => r.amount))}, bấm để sửa`} />
        {ledger.length === 0 ? <EmptyState icon="receipt_long" title="Chưa có phiếu thu trong kỳ này" /> : (
          <>
            <div className="tbl">
              <table data-testid="thu-ledger">
                <thead><tr><th>Ngày</th><th className="w-[34%]">Công trình</th><th>Loại</th><th className="w-[30%] col-pc">Ghi chú</th><th className="!text-right">Số tiền</th></tr></thead>
                <tbody>
                  {paged.slice.map((r) => (
                    <tr key={r.id} className="cursor-pointer" tabIndex={0} onClick={() => open(r)} onKeyDown={(e) => { if (e.key === 'Enter') open(r); }}>
                      <td className="num">{formatDate(r.date)}</td>
                      <td className="max-w-0 truncate" title={data.projectName(r.project_id)}><b className="font-semibold">{data.projectName(r.project_id)}</b></td>
                      <td>{kindPill(r)}</td>
                      <td className="col-pc max-w-0 truncate text-muted" title={r.note ?? ''}>{r.note}</td>
                      <td className="num text-right"><AttachmentsButton target={{ bucket: 'documents', table: 'receipts', id: r.id }} paths={r.attachment_paths} canEdit={!r.is_auto && canEditRow(access, 'receipts', r.created_by)} label="Ảnh / tệp phiếu thu" />{formatMoney(r.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {ledger.length > 30 ? <div className="border-t border-line-soft px-4 py-2"><Pager {...paged} /></div> : null}
          </>
        )}
      </Card>
      <Sheet open={formOpen} onOpenChange={(o) => { if (!o) reset(); }} title={draft.id ? 'Sửa phiếu thu' : 'Phiếu thu mới'}><div className="-m-4">{form}</div></Sheet>
    </>
  );
}

/** Tab con do khung Hợp Đồng & Thu chọn (HĐ chính / Thu tiền) */
export function RevenuePage({ tab }: { tab: RevenueTab }) {
  const phone = useLayoutMode() === 'phone';
  const access = useAccess();
  const { years: yearSel } = useYears();
  const years = useMemo(() => toYearFilter(yearSel), [yearSel]);
  const query = useRevData();
  const yearIds = useProjectIdsInYear();
  if (query.isPending) return <><Card><LoadingState label="Đang tải doanh thu…" /></Card></>;
  if (query.isError) return <><Card><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Card></>;
  const ctx: Ctx = {
    data: query.data, years, phone, canAdd: hasLevel(access.permissions, tab === 'contracts' ? 'revenue' : 'receipts', 'add'),
    company: access.company.short_name || access.company.name, yearIds,
  };
  return (
    <>
      {tab === 'contracts' ? <ContractsTab ctx={ctx} /> : <ReceiptsTab ctx={ctx} />}
    </>
  );
}
