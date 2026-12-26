// Tab QUYẾT TOÁN (PAGES.quyettoan / MP.quyettoan): tăng / giảm / thay thế tổng giá trị hợp đồng; mỗi công trình 01 bản (như app cũ).
// Tick "Ghi nhận phiếu thu tiền còn lại" → tự tạo / cập nhật phiếu thu tự động; "Chốt quyết toán cuối" → công trình sang Đã quyết toán.
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { useYears } from '@/app/year';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { MobileCard, MobileRow, PhoneFilters, SearchBox, Segmented, signedMoney, FilterBar, FilterSelect } from '@/components/ui/data';
import { Checkbox, Field, Input, MoneyInput, Select } from '@/components/ui/input';
import { Card, EmptyState, ErrorState, LoadingState, Note, PageHeader, Pill, KeyHelp } from '@/components/ui/misc';
import { FormActions, Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { MobileList } from '@/components/ui/phone';
import { inYearLoose, projectRevenue, remainingAfterSettlement, settlementHistory, moneyDiff, toYearFilter } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import { hasLevel, moneyView } from '@/lib/permissions';
import { PhoneViewOnlyNote } from '@/features/placeholder/pages';
import { canEditRow } from '@/features/payments/shared';
import { matchesSearch, todayIso } from '@/features/reports/shared';
import { useProjectIdsInYear } from '@/features/reports/api';
import { SETTLEMENT_KIND, useDeleteSettlement, useRevData, useSaveSettlement, type RevData, type Settlement, type SettlementKind } from './api';

type Draft = { id: string | null; project: string; date: string; kind: SettlementKind; amount: number; note: string; isFinal: boolean; wantReceipt: boolean };
const blank = (): Draft => ({ id: null, project: '', date: todayIso(), kind: 'increase', amount: 0, note: '', isFinal: true, wantReceipt: true });
const KIND_OPTS: { value: SettlementKind; label: string }[] = [{ value: 'increase', label: 'Tăng' }, { value: 'decrease', label: 'Giảm' }, { value: 'replace', label: 'Thay thế tổng' }];
const AMOUNT_LABEL: Record<SettlementKind, string> = {
  increase: 'Số tiền tăng thêm — để trống / 0 nếu đúng HĐ gốc', decrease: 'Số tiền giảm trừ *', replace: 'Tổng giá trị mới thay thế HĐ *',
};
const of = <T extends { project_id: string }>(rows: T[], id: string) => rows.filter((r) => r.project_id === id);
const autoReceiptOf = (data: RevData, settlementId: string | null) => (settlementId ? data.receipts.find((r) => r.is_auto && r.settlement_id === settlementId) : undefined);

function previewOf(data: RevData | undefined, draft: Draft) {
  if (!data || !draft.project) return null;
  const contracts = of(data.contracts, draft.project), settlements = of(data.settlements, draft.project);
  const orig = draft.id ? settlements.find((s) => s.id === draft.id) : undefined;
  const fake = { id: draft.id ?? '__moi__', project_id: draft.project, date: draft.date || todayIso(), kind: draft.kind, amount: draft.amount, created_at: orig?.created_at ?? new Date().toISOString() };
  const next = [...settlements.filter((s) => s.id !== draft.id), fake];
  const auto = autoReceiptOf(data, draft.id);
  // Phiếu thu tự động của chính bản này sẽ được tính lại khi Lưu → không cộng vào "đã thu" lúc xem trước (H-07)
  const receipts = of(data.receipts, draft.project).filter((r) => r.id !== auto?.id);
  const before = projectRevenue(contracts, receipts, settlements.filter((s) => s.id !== draft.id), []);
  const after = projectRevenue(contracts, receipts, next, []);
  return { before, after, auto, remaining: remainingAfterSettlement(contracts, receipts, next), hasContract: contracts.length > 0 };
}

export function SettlementsPage() {
  const phone = useLayoutMode() === 'phone';
  const access = useAccess();
  const toast = useToast();
  const canAdd = hasLevel(access.permissions, 'settlements', 'add') && !phone; // điện thoại chỉ xem (anh chốt 25/12/2026)
  // Không có quyền Nhập ở Thu tiền: không đụng phiếu thu tự động. Quyết toán đang kèm phiếu thu thì kho cũng chặn (migration …031)
  const seeReceivable = moneyView(access.permissions).received, canReceipt = hasLevel(access.permissions, 'receipts', 'add');
  const { years: yearSel } = useYears();
  const years = useMemo(() => toYearFilter(yearSel), [yearSel]);
  const query = useRevData();
  const yearIds = useProjectIdsInYear();
  const data = query.data;
  const save = useSaveSettlement(), del = useDeleteSettlement();
  const [draft, setDraft] = useState<Draft>(blank);
  const [formOpen, setFormOpen] = useState(false);
  const [q, setQ] = useState('');
  const [kindPick, setKindPick] = useState('');
  const [checking, setChecking] = useState(false);
  const [ask, setAsk] = useState<string[] | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  // Xem trước theo số đang gõ: thay bản đang sửa bằng bản giả định rồi tính bằng đúng công thức doanh thu (`_qtFin`)
  const preview = useMemo(() => previewOf(data, draft), [data, draft]);

  const rows = useMemo(() => {
    if (!data) return [];
    const hist = new Map<string, { before: number; delta: number }>();
    for (const pid of new Set(data.settlements.map((s) => s.project_id))) {
      for (const h of settlementHistory(of(data.contracts, pid), of(data.settlements, pid))) hist.set(h.id, h);
    }
    return data.settlements.filter((s) => inYearLoose(s.date, years) && matchesSearch(q, data.projectName(s.project_id), s.note))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))
      .map((s) => ({ s, before: hist.get(s.id)?.before ?? 0, delta: hist.get(s.id)?.delta ?? 0, auto: autoReceiptOf(data, s.id) }));
  }, [data, years, q]);

  // Mở từ "Ghi vào sổ" của Bảng quyết toán: điền sẵn số, người dùng kiểm tra rồi tự bấm Lưu
  const [params, setParams] = useSearchParams();
  useEffect(() => {
    const project = params.get('ct');
    if (!data || !project) return;
    if (phone) { setParams({}, { replace: true }); return; }
    const cur = of(data.settlements, project).sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))[0];
    setDraft({
      id: cur?.id ?? null, project, date: params.get('ngay') || todayIso(), kind: 'replace', amount: Math.round(Number(params.get('tong'))) || 0, note: params.get('nd') ?? cur?.note ?? '',
      isFinal: cur?.is_final ?? false, wantReceipt: cur ? !!autoReceiptOf(data, cur.id) : params.get('bh') !== '1',
    });
    setFormOpen(true);
    setParams({}, { replace: true });
  }, [data, params, setParams, phone]);

  const header = <PageHeader title="Quyết toán" actions={canAdd && !phone ? <Button variant="primary" data-testid="qt-add" onClick={() => { setDraft(blank()); setFormOpen(true); }}><Icon name="add" />Thêm quyết toán</Button> : null} />;
  if (query.isPending) return <>{header}<Card><LoadingState label="Đang tải quyết toán…" /></Card></>;
  if (query.isError || !data) return <>{header}<Card><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Card></>;

  const load = (s: Settlement) => setDraft({
    id: s.id, project: s.project_id, date: s.date, kind: s.kind as SettlementKind, amount: s.amount, note: s.note ?? '', isFinal: s.is_final, wantReceipt: !!autoReceiptOf(data, s.id),
  });
  // QUY TẮC 1-1: chọn công trình đã có quyết toán → nạp bản hiện có (bản mới nhất) để sửa
  const pickProject = (id: string) => {
    const cur = of(data.settlements, id).sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''))[0];
    if (cur) load(cur); else setDraft({ ...blank(), project: id, date: draft.date });
  };
  const reset = () => { setDraft(blank()); setFormOpen(false); };
  const existing = draft.id ? data.settlements.find((s) => s.id === draft.id) : undefined;
  const editable = canAdd && (!existing || canEditRow(access, 'settlements', existing.created_by));
  const project = data.projects.find((p) => p.id === draft.project);
  const dupes = draft.project ? of(data.settlements, draft.project).length : 0;

  const doSave = async () => {
    if (save.isPending || checking) return;
    setAsk(null);
    // Phiếu thu tự động = còn phải thu LÚC NÀY: đọc lại kho trước khi lưu, phòng máy khác vừa ghi thêm phiếu thu
    setChecking(true);
    const fresh = await query.refetch().finally(() => setChecking(false));
    const preview = fresh.isError ? null : previewOf(fresh.data, draft);
    if (!preview) { toast('Chưa đọc lại được số đã thu nên chưa lưu. Thử lại.', 'error'); return; }
    save.mutate({
      id: draft.id, projectId: draft.project, date: draft.date, kind: draft.kind, amount: draft.amount, note: draft.note, isFinal: draft.isFinal,
      receiptMode: !canReceipt ? 'keep' : draft.wantReceipt ? 'set' : preview.auto ? 'remove' : 'keep', receiptAmount: canReceipt && draft.wantReceipt ? preview.remaining : 0,
    }, {
      onSuccess: () => {
        const thu = !canReceipt ? '' : draft.wantReceipt ? (preview.remaining > 0 ? ` · phiếu thu tự động ${formatMoney(preview.remaining)}` : ' · công trình đã thu đủ, không tạo phiếu thu') : preview.auto ? ' · đã gỡ phiếu thu tự động' : '';
        toast(`${draft.id ? 'Đã cập nhật quyết toán' : `Đã lưu quyết toán: ${data.projectName(draft.project)}`}${thu}`);
        reset();
      },
      onError: (e) => toast(`Chưa lưu được: ${e.message}`, 'error'),
    });
  };
  const submit = () => {
    if (save.isPending || checking) return;
    if (!draft.project || !preview) { toast('Chọn công trình!', 'error'); return; }
    if (!draft.date) { toast('Chọn ngày thực hiện!', 'error'); return; }
    if (draft.kind !== 'increase' && draft.amount <= 0) { toast('Nhập số tiền lớn hơn 0!', 'error'); return; }
    if (!draft.note.trim()) { toast('Nhập nội dung / lý do quyết toán!', 'error'); return; }
    if (preview.after.contractValue < 0) { toast('Doanh thu sau quyết toán bị âm — kiểm tra lại số tiền!', 'error'); return; }
    const warns: string[] = [];
    if (seeReceivable && preview.after.receivable < 0) warns.push(`Đã thu vượt doanh thu sau quyết toán ${formatMoney(-preview.after.receivable)}.`);
    if (draft.isFinal && project?.status !== 'closed') warns.push(`Chốt quyết toán cuối → chuyển "${project?.name ?? ''}" sang trạng thái "Đã quyết toán".`);
    if (canReceipt && !draft.wantReceipt && preview.auto) warns.push(`Bỏ tick phiếu thu còn lại → phiếu thu tự động ${formatMoney(preview.auto.amount)} (ngày ${formatDate(preview.auto.date)}) sẽ bị xóa.`);
    if (warns.length) setAsk(warns); else void doSave();
  };

  const receiptHint = !preview ? null : !draft.wantReceipt
    ? (preview.auto ? <span className="text-bad">Bỏ tick: phiếu thu tự động {formatMoney(preview.auto.amount)} sẽ bị xóa khi Lưu.</span> : null)
    : preview.remaining <= 0
      ? <span className="text-good">Công trình đã thu đủ{preview.remaining < 0 ? ` (đang thu vượt ${formatMoney(-preview.remaining)})` : ''} — sẽ không tạo phiếu thu.</span>
      : <span>→ {preview.auto ? (preview.auto.amount === preview.remaining ? 'Giữ' : `Cập nhật ${formatMoney(preview.auto.amount)} thành`) : 'Sẽ tạo'} phiếu thu <b className="num text-good" data-testid="qt-receipt">{formatMoney(preview.remaining)}</b> ngày {formatDate(draft.date)} — còn phải thu sau quyết toán, tính trên toàn bộ các năm.</span>;

  const form = (
    <>
      <fieldset disabled={!editable} className="grid min-w-0 grid-cols-2 gap-3 p-4">
        <Field label="Công trình *" className="col-span-2" hint={dupes > 1 ? `Công trình này đang có ${dupes} bản quyết toán (dữ liệu cũ) — bấm dòng trong lịch sử để sửa bản khác.` : undefined}>
          <Select aria-label="Công trình" value={draft.project} onChange={(e) => pickProject(e.target.value)}>
            <option value="">— Chọn công trình —</option>
            {data.projectOptions.filter((p) => !yearIds || yearIds.has(p.id) || p.id === draft.project).map((p) => <option key={p.id} value={p.id}>{p.name}{p.status === 'closed' ? ' · QT' : ''}</option>)}
          </Select>
        </Field>
        <Field label="Ngày"><Input type="date" aria-label="Ngày quyết toán" value={draft.date} onChange={(e) => set('date', e.target.value)} /></Field>
        <Field label="HĐ hiện tại"><Input aria-label="HĐ hiện tại" readOnly disabled className="num text-right" value={preview ? formatMoney(preview.before.contractValue) : ''} /></Field>
        <div className="col-span-2 grid gap-1 text-xs font-medium text-muted"><span>Loại</span><div><Segmented value={draft.kind} onChange={(k) => set('kind', k)} options={KIND_OPTS} /></div></div>
        <Field label={AMOUNT_LABEL[draft.kind]} className="col-span-2"
          hint={preview ? <span>Doanh thu sau quyết toán: <b className="num text-fg" data-testid="qt-after">{formatMoney(preview.after.contractValue)}</b> ({signedMoney(moneyDiff(preview.after.contractValue, preview.before.contractValue))}){seeReceivable ? <> · còn phải thu <b className="num text-fg">{formatMoney(preview.after.receivable)}</b></> : null}</span> : undefined}>
          <MoneyInput aria-label="Số tiền quyết toán" value={draft.amount} onChange={(v) => set('amount', v)} />
        </Field>
        <Field label="Nội dung *" className="col-span-2"><Input aria-label="Nội dung quyết toán" value={draft.note} onChange={(e) => set('note', e.target.value)} placeholder="Quyết toán cuối cùng" /></Field>
        <div className="col-span-2 grid gap-1">
          {canReceipt ? <Checkbox checked={draft.wantReceipt} onChange={(v) => set('wantReceipt', v)} disabled={!editable} label="Ghi nhận phiếu thu tiền còn lại (tự động)" /> : null}
          {canReceipt && receiptHint ? <div className="pl-6 text-xs text-muted">{receiptHint}</div> : null}
          <Checkbox checked={draft.isFinal} onChange={(v) => set('isFinal', v)} disabled={!editable} label="Chốt quyết toán cuối (công trình sang “Đã quyết toán”)" />
        </div>
        {preview && !preview.hasContract ? <div className="col-span-2"><Note icon="warning">Công trình chưa có hợp đồng chính — HĐ gốc đang tính là 0.</Note></div> : null}
      </fieldset>
      {editable ? (
        <FormActions>
          {draft.id ? <Button variant="ghost-danger" onClick={() => setConfirmDel(true)}><Icon name="delete" />Xóa</Button> : null}
          <div className="flex-1" />
          <Button onClick={reset}>Hủy</Button>
          <Button variant="primary" data-testid="qt-save" disabled={save.isPending || checking} onClick={submit}><Icon name="save" />{save.isPending ? 'Đang lưu…' : draft.id ? 'Cập nhật' : 'Lưu'}</Button>
        </FormActions>
      ) : canAdd ? <FormActions><Button onClick={reset}><Icon name="close" />Đóng</Button></FormActions> : null}
    </>
  );
  const shown = rows.filter((x) => !kindPick || x.s.kind === kindPick);
  const open = (s: Settlement) => { load(s); setFormOpen(true); };
  const valueText = (s: Settlement) => `${s.kind === 'increase' ? '+' : s.kind === 'decrease' ? '−' : ''}${formatMoney(s.amount)}`;
  const kindPill = (s: Settlement) => <Pill tone={SETTLEMENT_KIND[s.kind]?.tone ?? 'accent'}>{SETTLEMENT_KIND[s.kind]?.label ?? s.kind}</Pill>;
  const dialogs = (
    <>
      <ConfirmDialog open={!!ask} onOpenChange={(o) => { if (!o) setAsk(null); }} title="Lưu quyết toán?" confirmLabel="Vẫn lưu" busy={save.isPending}
        message={<ul className="m-0 grid gap-1 pl-4">{(ask ?? []).map((w) => <li key={w}>{w}</li>)}</ul>} onConfirm={() => void doSave()} />
      <ConfirmDialog open={confirmDel} onOpenChange={setConfirmDel} title="Xóa quyết toán?" danger busy={del.isPending} confirmLabel="Xóa"
        message={<>Xóa quyết toán {existing ? valueText(existing) : ''} của {data.projectName(draft.project)}.{preview?.auto ? ` Phiếu thu tự động ${formatMoney(preview.auto.amount)} đi kèm cũng bị xóa.` : ''}{existing?.is_final ? ' Công trình vẫn giữ trạng thái "Đã quyết toán"; muốn mở lại hãy sửa ở tab Công Trình.' : ''}</>}
        onConfirm={() => { if (!draft.id) return; del.mutate(draft.id, { onSuccess: () => { setConfirmDel(false); toast('Đã xóa quyết toán'); reset(); }, onError: (e) => { setConfirmDel(false); toast(`Chưa xóa được: ${e.message}`, 'error'); } }); }} />
    </>
  );

  if (phone) {
    return (
      <>
        {header}
        <PhoneFilters active={0} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm công trình, nội dung" />} />
        <PhoneViewOnlyNote what="sổ quyết toán" />
        {rows.length === 0 ? <Card><EmptyState icon="fact_check" title="Chưa có quyết toán trong kỳ này" /></Card> : (
          <MobileList title="Lịch sử quyết toán" count={`${rows.length} lần`}>
            {rows.map(({ s }) => (
              <MobileCard key={s.id} onClick={() => open(s)}>
                <MobileRow><b className="truncate">{data.projectName(s.project_id)}</b><b className="num">{valueText(s)}</b></MobileRow>
                <MobileRow meta><span className="min-w-0 truncate">{[formatDate(s.date), s.is_final ? 'đã chốt' : '', s.note].filter(Boolean).join(' · ')}</span>{kindPill(s)}</MobileRow>
              </MobileCard>
            ))}
          </MobileList>
        )}
        <Sheet open={formOpen} onOpenChange={(o) => { if (!o) reset(); }} title="Quyết toán"><div className="-m-4">{form}</div></Sheet>
        {dialogs}
      </>
    );
  }
  return (
    <>
      {header}
      <FilterBar>
        <SearchBox value={q} onChange={setQ} placeholder="Tìm công trình, nội dung" />
        <FilterSelect label="Loại" value={kindPick} onChange={setKindPick} options={KIND_OPTS.map((k) => ({ value: k.value, label: k.label }))} />
      </FilterBar>
      <Card>
        {shown.length === 0 ? <EmptyState icon="fact_check" title="Chưa có quyết toán trong kỳ này" /> : (
          <div className="tbl">
            <table data-testid="qt-history">
              <thead><tr><th>Ngày</th><th className="w-[32%]">Công trình</th><th className="w-[28%] col-pc">Nội dung</th><th>Loại</th><th className="!text-right col-tab">Giá trị trước</th><th className="!text-right">Số quyết toán</th><th /></tr></thead>
              <tbody>
                {shown.map(({ s, before, auto }) => (
                  <tr key={s.id} className="cursor-pointer" tabIndex={0} onClick={() => open(s)} onKeyDown={(e) => { if (e.key === 'Enter') open(s); }}>
                    <td className="num">{formatDate(s.date)}</td>
                    <td className="max-w-0 truncate" title={data.projectName(s.project_id)}><b className="font-semibold">{data.projectName(s.project_id)}</b></td>
                    <td className="col-pc max-w-0 truncate text-muted" title={s.note ?? ''}>{s.note}</td>
                    <td>{kindPill(s)}</td>
                    <td className="num col-tab text-right text-muted">{before ? formatMoney(before) : <span className="text-faint">—</span>}</td>
                    <td className="num text-right"><b className="font-semibold">{valueText(s)}</b></td>
                    <td><span className="inline-flex gap-1">{s.is_final ? <Pill tone="good">Đã chốt</Pill> : null}{auto ? <span className="col-wide"><Pill>Thu {formatMoney(auto.amount)}</Pill></span> : null}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Sheet open={formOpen} onOpenChange={(o) => { if (!o) reset(); }} title={!editable ? 'Quyết toán' : draft.id ? 'Sửa quyết toán' : 'Thêm quyết toán'}><div className="-m-4">{form}</div></Sheet>
      <KeyHelp title="Tăng, Giảm, Thay thế tổng nghĩa là gì">Tăng / Giảm cộng trừ vào giá trị hợp đồng; Thay thế tổng = số nhập là tổng giá trị mới.{seeReceivable ? ' Lợi nhuận vẫn tính theo tiền thực thu − thực chi; quyết toán chỉ đổi “Giá trị HĐ” và “Còn phải thu”.' : ''}</KeyHelp>
      {dialogs}
    </>
  );
}
