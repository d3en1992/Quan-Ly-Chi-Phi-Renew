// Tab CHI TRẢ TP/NCC (PAGES.nhapung / MP.ung, đổi tên từ "Ứng TP/NCC" — mục 4L): nhập nhiều phiếu chi một lần
// (Trả thầu phụ · Trả nợ NCC), hiện "còn nợ" ngay khi chọn đối tác, lịch sử phiếu chi (Copy Zalo từng phiếu).
import { AttachmentsButton } from '@/features/attachments/Attachments';
import { useMemo, useState } from 'react';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { useYears } from '@/app/year';
import { Button, Icon } from '@/components/ui/button';
import { FilterBar, FilterSelect, MobileCard, MobileRow, Pager, PhoneFilters, PhoneKpis, SearchBox, usePaged } from '@/components/ui/data';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, PageHeader, Pill } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { MobileList, PhoneAction } from '@/components/ui/phone';
import { allocatedByPayment, inYearLoose, sumOf, toYearFilter } from '@/lib/calc';
import { formatDate, formatMoney, formatShortMoney } from '@/lib/format';
import { hasLevel } from '@/lib/permissions';
import { copyText } from '@/lib/clipboard';
import { matchesSearch } from '@/features/reports/shared';
import { KIND_LABEL, MODE_LABEL, usePayData, type Payment } from './api';
import { EntryGrid } from './EntryGrid';
import { blankPayDraft, projectFilterOptions, canEditRow, draftOfPayment, PaymentSheet, paymentZalo, usePayCalc, type PayDraft } from './shared';

export function PaymentsPage() {
  const phone = useLayoutMode() === 'phone';
  const access = useAccess();
  const toast = useToast();
  const canAdd = hasLevel(access.permissions, 'payments', 'add');
  const { years: yearSel } = useYears();
  const years = useMemo(() => toYearFilter(yearSel), [yearSel]);
  const query = usePayData();
  const data = query.data;
  const calc = usePayCalc(data);
  const [kind, setKind] = useState('');
  const [project, setProject] = useState('');
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<PayDraft | null>(null);
  const [nccOnly, setNccOnly] = useState(false);

  const rows = useMemo(() => {
    if (!data) return [];
    return data.payments
      .filter((p) => inYearLoose(p.date, years) && (!kind || (kind === 'tp' ? p.kind !== 'supplier_payment' : p.kind === kind)) && (!project || p.project_id === project
        || (p.kind === 'supplier_payment' && data.allocations.some((a) => a.payment_id === p.id && a.project_id === project)))
        && matchesSearch(q, data.partyName(p), p.note, data.projectName(p.project_id)))
      .sort((a, b) => b.date.localeCompare(a.date) || (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  }, [data, years, kind, project, q]);
  const allocated = useMemo(() => allocatedByPayment(data?.allocations ?? []), [data]);
  const paged = usePaged(rows, 50, `${kind}|${project}|${q}|${yearSel}`);
  const total = sumOf(rows, (r) => r.amount);
  // Tách tổng theo loại: "Tất cả" gộp cả trả thầu phụ (dòng B ở Chi tiết CT) lẫn trả nợ NCC (nằm trong A) → ghi rõ từng phần cho khỏi nhầm
  const subTotal = sumOf(rows.filter((r) => r.kind !== 'supplier_payment'), (r) => r.amount);
  const nccTotal = sumOf(rows.filter((r) => r.kind === 'supplier_payment'), (r) => r.amount);
  const summary = (
    <span data-testid="pay-summary">
      {rows.length} phiếu · {formatShortMoney(total)}
      {subTotal && nccTotal ? <> (thầu phụ <span className="num" data-testid="pay-summary-sub">{formatMoney(subTotal)}</span> · trả nợ NCC <span className="num">{formatMoney(nccTotal)}</span>)</> : null}
    </span>
  );

  if (query.isPending) return <><PageHeader title="Phiếu Chi" /><Card><LoadingState label="Đang tải phiếu chi…" /></Card></>;
  if (query.isError || !data || !calc) return <><PageHeader title="Phiếu Chi" /><Card><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Card></>;

  const projOpts = projectFilterOptions(data, years, project);
  const zalo = async (p: Payment) => { const ok = await copyText(paymentZalo(p, data)); toast(ok ? 'Đã chép — dán vào Zalo' : 'Trình duyệt chặn chép, thử lại', ok ? 'ok' : 'error'); };
  // Chặn cả phím Enter: không thì dòng bên ngoài mở luôn phiếu
  const zaloBtn = (p: Payment) => <Button size="icon" variant="ghost" aria-label="Copy Zalo phiếu chi" title="Copy tin nhắn Zalo" onKeyDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); void zalo(p); }}><Icon name="chat" /></Button>;
  const open = (p: Payment) => setDraft(draftOfPayment(p, data));
  const where = (p: Payment) => {
    if (p.project_id) return data.projectName(p.project_id);
    if (p.kind !== 'supplier_payment') return '—';
    const ids = [...new Set(data.allocations.filter((a) => a.payment_id === p.id).map((a) => a.project_id))];
    return ids.length ? `Theo cục · ${ids.length} công trình` : 'Theo cục';
  };
  const editing = draft?.id ? data.payments.find((p) => p.id === draft.id) : undefined;
  const sheet = draft ? (
    <PaymentSheet draft={draft} setDraft={setDraft} data={data} calc={calc} nccOnly={nccOnly} onClose={() => { setDraft(null); setNccOnly(false); }}
      readOnly={!!editing && !canEditRow(access, 'payments', editing.created_by)} />
  ) : null;
  const kindSel = <FilterSelect label="Loại" value={kind} onChange={setKind} options={[{ value: 'tp', label: KIND_LABEL.advance! }, { value: 'supplier_payment', label: KIND_LABEL.supplier_payment! }]} />;
  const projectSel = <FilterSelect label="Công trình" value={project} onChange={setProject} options={projOpts} />;
  const filters = (
    <FilterBar><SearchBox value={q} onChange={setQ} placeholder="Tìm thầu phụ, NCC, nội dung" />{kindSel}{projectSel}</FilterBar>
  );

  if (phone) {
    return (
      <>
        <PhoneFilters active={[kind, project].filter(Boolean).length} onClear={() => { setKind(''); setProject(''); }} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm thầu phụ, NCC" />}>{kindSel}{projectSel}</PhoneFilters>
        <PhoneKpis items={[
          ...(kind === 'supplier_payment' ? [] : [{ label: 'Trả thầu phụ', value: formatMoney(subTotal) }]),
          ...(kind === 'tp' ? [] : [{ label: 'Trả nhà cung cấp', value: formatMoney(nccTotal) }]),
        ]} />
        {canAdd ? <PhoneAction><Button variant="primary" data-testid="pay-add" onClick={() => setDraft(blankPayDraft())}><Icon name="add" />Ghi phiếu chi</Button></PhoneAction> : null}
        {rows.length === 0 ? <Card><EmptyState icon="account_balance_wallet" title="Chưa có phiếu chi trong kỳ này" /></Card> : (
          <MobileList title="Phiếu chi đã lưu" count={`${rows.length} phiếu`}>
            {paged.slice.map((p) => (
              <MobileCard key={p.id} onClick={() => open(p)}>
                <MobileRow><b className="truncate">{data.partyName(p)}</b><span className="flex items-center gap-1"><AttachmentsButton target={{ bucket: 'documents', table: 'payments', id: p.id }} paths={p.attachment_paths} canEdit={canEditRow(access, 'payments', p.created_by)} label="Ảnh / tệp phiếu chi" />{zaloBtn(p)}<b className="num">{formatMoney(p.amount)}</b></span></MobileRow>
                <MobileRow meta><span className="truncate">{formatDate(p.date)} · {where(p)}</span><Pill tone={p.kind === 'supplier_payment' ? 'neutral' : 'accent'}>{p.kind === 'supplier_payment' ? 'Trả NCC' : 'Trả thầu phụ'}</Pill></MobileRow>
              </MobileCard>
            ))}
          </MobileList>
        )}
        {rows.length > 50 ? <Pager {...paged} /> : null}
        {sheet}
      </>
    );
  }

  return (
    <>
      <PageHeader title="Phiếu chi" actions={canAdd ? (
        <>
          <Button data-testid="pay-add" onClick={() => { setNccOnly(true); setDraft(blankPayDraft({ kind: 'supplier_payment', mode: 'manual' })); }}><Icon name="checklist" />Trả NCC theo hóa đơn</Button>
          <Button variant="primary" data-testid="pay-add-one" onClick={() => setDraft(blankPayDraft())}><Icon name="add" />Thêm phiếu chi</Button>
        </>
      ) : null} />
      {canAdd ? <EntryGrid data={data} calc={calc} /> : null}
      {filters}
      <Card>
        <CardHeader title="Phiếu chi đã lưu" sub={summary} />
        {rows.length === 0 ? <EmptyState icon="account_balance_wallet" title="Chưa có phiếu chi trong kỳ này" /> : (
          <>
            <div className="tbl">
              <table data-testid="pay-history">
                <thead><tr><th>Ngày</th><th className="col-tab">Loại</th><th>Thầu phụ / NCC</th><th className="w-[26%]">Công trình</th><th className="w-[26%] col-pc">Nội dung</th><th className="!text-right">Số tiền</th><th className="w-[1%]" /></tr></thead>
                <tbody>
                  {paged.slice.map((p) => {
                    const ncc = p.kind === 'supplier_payment';
                    const rest = ncc ? p.amount - (allocated.get(p.id) ?? 0) : 0;
                    return (
                      <tr key={p.id} className="cursor-pointer" tabIndex={0} onClick={() => open(p)} onKeyDown={(e) => { if (e.key === 'Enter') open(p); }}>
                        <td className="num whitespace-nowrap">{formatDate(p.date)}</td>
                        <td className="col-tab whitespace-nowrap"><Pill tone={ncc ? 'neutral' : 'accent'}>{ncc ? 'Trả NCC' : KIND_LABEL[p.kind] ?? p.kind}</Pill>{p.closure_id ? <span className="col-wide"> <Pill tone="good">Tất toán</Pill></span> : null}</td>
                        <td className="cap" title={data.partyName(p)}><b className="font-semibold">{data.partyName(p)}</b></td>
                        <td className="max-w-0 truncate" title={ncc ? MODE_LABEL[p.allocation_mode] : undefined}>{where(p)}{rest > 0 ? <small className="ml-1 text-warn">chưa chia {formatMoney(rest)}</small> : null}</td>
                        <td className="col-pc max-w-0 truncate text-muted" title={p.note ?? ''}>{p.note}</td>
                        <td className="num text-right whitespace-nowrap">{formatMoney(p.amount)}</td>
                        <td className="text-right whitespace-nowrap"><AttachmentsButton target={{ bucket: 'documents', table: 'payments', id: p.id }} paths={p.attachment_paths} canEdit={canEditRow(access, 'payments', p.created_by)} label="Ảnh / tệp phiếu chi" />{zaloBtn(p)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {rows.length > 50 ? <div className="border-t border-line-soft px-4 py-2"><Pager {...paged} /></div> : null}
          </>
        )}
      </Card>
      {sheet}
    </>
  );
}
