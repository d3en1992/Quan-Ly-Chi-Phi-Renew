// Quyết Toán › BẢNG QUYẾT TOÁN: danh sách + lập tờ quyết toán gửi khách từ chi phí thật.
// ?doc=<id> mở 1 bảng · ?moi=<id công trình> mở ô lập mới (nút "Lập quyết toán" ở Chi tiết công trình).
import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { useYears } from '@/app/year';
import { Button, Icon } from '@/components/ui/button';
import { FilterBar, FilterSelect, MobileCard, MobileRow, PhoneFilters, SearchBox, Segmented, signedMoney } from '@/components/ui/data';
import { Field, MoneyInput, Select } from '@/components/ui/input';
import { Card, EmptyState, ErrorState, LoadingState, Note, PageHeader, Pill } from '@/components/ui/misc';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { MobileList } from '@/components/ui/phone';
import { buildRepairLines, docAdvance, docTotals, DOC_DEFAULTS, docItem, inYearLoose, ledgerCheck, mainContractTotal, toYearFilter, type DocKind, type DocNames, type LedgerCheck } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import { hasLevel, moneyView } from '@/lib/permissions';
import { PhoneViewOnlyNote } from '@/features/placeholder/pages';
import { useCustomersLite, useProjectsFull, type CustomerLite, type ProjectFull } from '@/features/projects/api';
import { useProjectIdsInYear, useReportData, type ReportData } from '@/features/reports/api';
import { matchesSearch, todayIso } from '@/features/reports/shared';
import { useRevData, type RevData } from '@/features/revenue/api';
import { useCreateDoc, useSettlementDocs, useWorkerRoles } from './api';
import { DocEditor } from './DocEditor';
import { advanceKnown, COMPANY_TITLE, DOC_TITLE, KIND_NAME, lastLaborPrices, contractBasis, docNoFor, docOverhead, moneyOf } from './model';
import type { DocDraft, SettlementDoc } from './schema';

type Loaded = { docs: SettlementDoc[]; report: ReportData; rev: RevData; projects: ProjectFull[]; customers: CustomerLite[]; names: DocNames };

export function SettlementDocsPage() {
  const docsQ = useSettlementDocs(), reportQ = useReportData(), revQ = useRevData(), projectsQ = useProjectsFull(), customersQ = useCustomersLite(), rolesQ = useWorkerRoles();
  const header = <PageHeader title="Bảng quyết toán" />;
  const qs = [docsQ, reportQ, revQ, projectsQ, rolesQ];
  const failed = qs.find((q) => q.isError);
  const report = reportQ.data, roles = rolesQ.data;
  const names = useMemo<DocNames | null>(() => (report && roles ? {
    expenseType: (id) => (id ? report.catalogName.get(id) ?? '' : ''), subcontractor: (id) => report.subcontractorName.get(id) ?? 'Thầu phụ',
    workerRole: (id) => (id ? roles.get(id) ?? '' : ''), worker: (id) => (id ? report.workerName.get(id) ?? '' : ''),
  } : null), [report, roles]);
  if (failed) return <>{header}<Card><ErrorState error={failed.error} onRetry={() => qs.forEach((q) => { if (q.isError) void q.refetch(); })} /></Card></>;
  if (!docsQ.data || !report || !revQ.data || !projectsQ.data || !names) return <>{header}<Card><LoadingState label="Đang tải bảng quyết toán…" /></Card></>;
  return <LoadedView docs={docsQ.data} report={report} rev={revQ.data} projects={projectsQ.data} customers={customersQ.data ?? []} names={names} />;
}

function LoadedView(p: Loaded) {
  const [params, setParams] = useSearchParams();
  const id = params.get('doc');
  const cur = id ? p.docs.find((d) => d.id === id) : undefined;
  if (cur) return <DocEditor key={cur.id} server={cur} docs={p.docs} report={p.report} rev={p.rev} names={p.names} onOpen={(x) => setParams({ doc: x })} onClose={() => setParams({})} />;
  if (id) return <Card><EmptyState icon="request_quote" title="Bảng quyết toán này không còn"><button type="button" className="text-accent" onClick={() => setParams({})}>Về danh sách</button></EmptyState></Card>;
  return <DocList {...p} startWith={params.get('moi')} open={(x) => setParams({ doc: x })} clearStart={() => setParams({}, { replace: true })} />;
}

/** Có hợp đồng chính hoặc nhà xây mới → "Hợp đồng + phát sinh"; còn lại → sửa chữa theo chi phí */
const guessKind = (p: ProjectFull | undefined, rev: RevData): DocKind => {
  const c = p && rev.contractOf(p.id);
  return p?.kind === 'new_build' || (c && mainContractTotal(c) > 0) ? 'contract' : 'repair';
};

const LEDGER_OPTS = [{ value: 'match', label: 'Khớp sổ' }, { value: 'diff', label: 'Lệch' }, { value: 'none', label: 'Chưa ghi sổ' }];

function DocList({ docs, report, rev, projects, customers, names, startWith, open, clearStart }: Loaded & { startWith: string | null; open: (id: string) => void; clearStart: () => void }) {
  const access = useAccess();
  const phone = useLayoutMode() === 'phone';
  const toast = useToast();
  const { years } = useYears();
  const yearIds = useProjectIdsInYear();
  const create = useCreateDoc();
  const canAdd = hasLevel(access.permissions, 'settlements', 'add') && !phone; // điện thoại chỉ xem (anh chốt 25/12/2026)
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [projectId, setProjectId] = useState('');
  const [kind, setKind] = useState<DocKind>('repair');
  const [prices, setPrices] = useState(() => lastLaborPrices(docs, { tho: DOC_DEFAULTS.tho, phu: DOC_DEFAULTS.phu }));

  const project = projects.find((p) => p.id === projectId);
  const choose = (id: string) => { setProjectId(id); setKind(guessKind(projects.find((p) => p.id === id), rev)); };
  useEffect(() => {
    if (!startWith) return;
    if (canAdd) { choose(startWith); setAdding(true); }
    clearStart();
  }, [startWith]); // eslint-disable-line react-hooks/exhaustive-deps

  const overhead = useMemo(() => (projectId && kind === 'repair' ? docOverhead(report, projectId) : null), [projectId, kind, report]);
  const built = useMemo(() => (projectId && kind === 'repair' ? buildRepairLines(projectId, report, prices, names, overhead) : null), [projectId, kind, report, prices, names, overhead]);
  const seeReceived = moneyView(access.permissions).received;
  const advance = projectId && seeReceived ? docAdvance(rev.receipts, projectId) : 0;
  const contract = projectId ? rev.contractOf(projectId) : undefined;
  const draft = (): DocDraft => {
    const date = todayIso();
    const cus = customers.find((c) => c.id === project?.customer_id);
    return {
      project_id: projectId, kind, status: 'draft', doc_no: docNoFor(project?.kind, date), date,
      header: {
        company: COMPANY_TITLE, title: DOC_TITLE[kind], owner: (cus?.full_name || cus?.name || rev.ownerOf(projectId)).toLocaleUpperCase('vi'), address: project?.address || cus?.address || '',
        scope: project?.scope_note || '', basis: kind === 'contract' && contract ? contractBasis(contract) : '', place: 'TP HCM', advanceFrom: seeReceived ? 'app' : 'hand', rounding: { mode: kind === 'repair' ? 'auto' : 'none', value: 0 },
      },
      lines: { up: built?.lines.length ? built.lines : [docItem()], down: [] },
      contract_value: kind === 'contract' && contract ? mainContractTotal(contract) : 0, advance_amount: advance, warranty_amount: kind === 'contract' ? contract?.warranty_amount ?? (project?.kind === 'new_build' ? DOC_DEFAULTS.warranty : 0) : 0,
    };
  };
  const submit = () => create.mutate(draft(), { onSuccess: (r) => { setAdding(false); open(r.id); }, onError: (e) => toast(`Chưa lập được: ${e.message}`, 'error') });

  const rows = useMemo(() => docs.filter((d) => inYearLoose(d.date, toYearFilter(years)) && matchesSearch(q, report.projectById.get(d.project_id)?.name, d.doc_no, d.header.owner))
    .map((d) => {
      const t = docTotals(moneyOf(d)), mine = (r: { project_id: string }) => r.project_id === d.project_id;
      return { d, t, check: ledgerCheck(t.total, rev.contracts.filter(mine), rev.settlements.filter(mine)) };
    }).sort((a, b) => b.d.date.localeCompare(a.d.date) || b.d.updated_at.localeCompare(a.d.updated_at)), [docs, years, q, report, rev]);
  const name = (d: SettlementDoc) => report.projectById.get(d.project_id)?.name ?? '—';
  const pill = (d: SettlementDoc) => (d.status === 'sent' ? <Pill tone="good">Đã gửi</Pill> : <Pill>Nháp</Pill>);
  /** Tờ gửi khách có khớp Sổ quyết toán (số vào Doanh thu, Còn phải thu) không */
  const ledgerPill = (c: LedgerCheck) => (c.status === 'match' ? <Pill tone="good">Khớp sổ</Pill> : c.status === 'none' ? <Pill>Chưa ghi sổ</Pill>
    : <span title={`Sổ quyết toán đang ghi ${formatMoney(c.ledger)}`}><Pill tone="warn">Lệch {signedMoney(c.diff)}</Pill></span>);
  const total = draftTotal(built, advance);
  const [ledger, setLedger] = useState('');
  const shown = rows.filter((r) => !ledger || r.check.status === ledger);
  return (
    <>
      <PageHeader title="Bảng quyết toán"
        actions={canAdd ? <Button variant="primary" data-testid="doc-new" onClick={() => { setProjectId(''); setAdding(true); }}><Icon name="add" />Lập quyết toán</Button> : undefined} />
      {phone ? (
        <>
          <PhoneFilters active={ledger ? 1 : 0} onClear={() => setLedger('')} search={<SearchBox value={q} onChange={setQ} placeholder="Tìm công trình" />}>
            <FilterSelect label="Đối chiếu sổ" value={ledger} onChange={setLedger} options={LEDGER_OPTS} />
          </PhoneFilters>
          <PhoneViewOnlyNote what="bảng quyết toán" />
          {shown.length === 0 ? <Card><EmptyState icon="request_quote" title="Chưa có bảng quyết toán trong kỳ này" /></Card> : (
            <MobileList>
              {shown.map(({ d, t, check }) => (
                <MobileCard key={d.id} onClick={() => open(d.id)}>
                  <MobileRow><b className="truncate">{name(d)}</b><b className="num">{formatMoney(t.total)}</b></MobileRow>
                  <MobileRow meta><span>{formatDate(d.date)} · {d.doc_no}</span>{pill(d)}</MobileRow>
                  <MobileRow meta><span className="flex min-w-0 items-center gap-1.5">{ledgerPill(check)}{advanceKnown(d, seeReceived) ? null : <span className="truncate">{KIND_NAME[d.kind]}</span>}</span>{advanceKnown(d, seeReceived) ? <span className="num">còn lại {formatMoney(t.remaining)}</span> : null}</MobileRow>
                </MobileCard>
              ))}
            </MobileList>
          )}
        </>
      ) : (
        <>
        <FilterBar>
          <SearchBox value={q} onChange={setQ} placeholder="Tìm công trình" />
          <FilterSelect label="Đối chiếu sổ" value={ledger} onChange={setLedger} options={LEDGER_OPTS} />
        </FilterBar>
        <Card>
          {shown.length === 0 ? <EmptyState icon="request_quote" title="Chưa có bảng quyết toán trong kỳ này">Bấm “Lập quyết toán”, chọn công trình là app tự điền công, vật tư, thầu phụ và tiền ứng.</EmptyState> : (
            <div className="tbl">
              <table data-testid="doc-list">
                <thead><tr><th>Ngày</th><th className="col-pc">Số</th><th className="w-[34%]">Công trình</th><th className="col-wide">Kiểu</th><th className="!text-right">Tổng giá trị</th><th className="!text-right col-pc">Đã ứng</th><th className="!text-right">Còn lại</th><th>Đối chiếu sổ</th><th /></tr></thead>
                <tbody>
                  {shown.map(({ d, t, check }) => (
                    <tr key={d.id} className="cursor-pointer" tabIndex={0} onClick={() => open(d.id)} onKeyDown={(e) => { if (e.key === 'Enter') open(d.id); }}>
                      <td className="num">{formatDate(d.date)}</td><td className="col-pc">{d.doc_no}</td><td className="max-w-0 truncate" title={name(d)}><b className="font-semibold">{name(d)}</b></td><td className="col-wide">{KIND_NAME[d.kind]}</td>
                      <td className="num text-right"><b className="font-semibold">{formatMoney(t.total)}</b></td>{advanceKnown(d, seeReceived) ? <><td className="num text-right col-pc">{formatMoney(d.advance_amount)}</td><td className="num text-right">{formatMoney(t.remaining)}</td></> : <><td className="text-right text-muted col-pc">đang ẩn</td><td className="text-right text-muted">đang ẩn</td></>}<td data-testid="doc-ledger">{ledgerPill(check)}</td><td>{pill(d)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        </>
      )}
      <Sheet open={adding} onOpenChange={setAdding} title="Lập quyết toán"
        footer={<><Button variant="primary" className="flex-1" data-testid="doc-create" disabled={!project || create.isPending} onClick={submit}>{create.isPending ? 'Đang lập…' : 'Lập bảng rồi mở để sửa'}</Button><Button onClick={() => setAdding(false)}>Hủy</Button></>}>
        <Field label="Công trình *">
          <Select aria-label="Công trình" value={projectId} onChange={(e) => choose(e.target.value)}>
            <option value="">Chọn công trình</option>
            {projects.filter((p) => !p.is_company_overhead && (!yearIds || yearIds.has(p.id) || p.id === projectId)).map((p) => <option key={p.id} value={p.id}>{p.name}{p.status === 'closed' ? ' · QT' : ''}</option>)}
          </Select>
        </Field>
        <div className="grid gap-1 text-xs font-medium text-muted"><span>Kiểu quyết toán</span><Segmented value={kind} onChange={setKind} options={[{ value: 'repair', label: 'Sửa chữa theo chi phí' }, { value: 'contract', label: 'Hợp đồng + phát sinh' }]} /></div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Giá 1 công thợ"><MoneyInput aria-label="Giá 1 công thợ" value={prices.tho} onChange={(tho) => setPrices((p) => ({ ...p, tho }))} /></Field>
          <Field label="Giá 1 công phụ"><MoneyInput aria-label="Giá 1 công phụ" value={prices.phu} onChange={(phu) => setPrices((p) => ({ ...p, phu }))} /></Field>
        </div>
        {project && kind === 'repair' && built ? (
          <>
            <div className="grid gap-1.5 rounded-lg border border-line-soft p-3 text-[13px]">
              <div className="flex justify-between"><span className="text-muted">Tạm tính</span><b className="num" data-testid="new-total">{formatMoney(total.total)}</b></div>
              {seeReceived ? <>
                <div className="flex justify-between"><span className="text-muted">Khách đã ứng</span><b className="num">{formatMoney(advance)}</b></div>
                <div className="flex justify-between"><span className="text-muted">Còn lại</span><b className="num">{formatMoney(total.remaining)}</b></div>
              </> : <div className="text-muted">Tiền khách đã ứng: gõ tay sau khi lập.</div>}
            </div>
            {!built.lines.length ? <Note icon="warning">Công trình chưa có chi phí nào trong app. Bảng sẽ trống để tự nhập.</Note> : null}
            {overhead === 0 ? <Note icon="warning">Công trình chưa được chia chi phí chung (chưa có ngày bắt đầu, hoặc hệ số k = 0) nên bảng không có dòng chi phí quản lý. Thêm tay nếu cần.</Note> : null}
            {overhead ? <Note icon={project.end_date ? 'info' : 'warning'}>Chi phí quản lý lấy từ chi phí chung {formatMoney(overhead)} × 1,2.{project.end_date ? '' : ' Công trình chưa có ngày kết thúc nên đang tính tới hôm nay. Nhập ngày kết thúc trước rồi lập, kẻo số này cao hơn thật.'}</Note> : null}
            {built.noRole.length ? <Note icon="warning">Chưa có vai trò Thợ / Phụ ở Danh Bạ, đang tính là thợ: {built.noRole.join(', ')}.</Note> : null}
            {built.skipped.length ? <Note>Không đưa vào bảng vì là chi phí nội bộ: {built.skipped.map((s) => `${s.name} ${formatMoney(s.amount)}`).join(', ')}.</Note> : null}
          </>
        ) : null}
        {project && kind === 'contract' ? (
          <Note icon={contract ? 'info' : 'warning'}>{contract ? <>Giá trị hợp đồng {formatMoney(mainContractTotal(contract))}{seeReceived ? `, khách đã ứng ${formatMoney(advance)}` : ''}. </> : 'Công trình chưa có hợp đồng chính trong app, nhập giá trị sau khi lập. '}Phần phát sinh tự thêm trong bảng: gõ tay hoặc chọn từ công, hóa đơn, thầu phụ.</Note>
        ) : null}
      </Sheet>
    </>
  );
}

const draftTotal = (built: ReturnType<typeof buildRepairLines> | null, advance: number) =>
  docTotals({ kind: 'repair', lines: { up: built?.lines ?? [], down: [] }, rounding: { mode: 'auto', value: 0 }, contractValue: 0, advance, warranty: 0 });
