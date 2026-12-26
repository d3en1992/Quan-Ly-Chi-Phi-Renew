// Tab CÔNG TRÌNH: thẻ công trình theo loại (CT / SC / SN-Khác), CÔNG TY ở cuối. Tên khách ghi trên thẻ (bỏ xem theo khách 26/12/2026).
// Số trên thẻ = số tab Lợi Nhuận (cùng hàm profitReport, xem numbers.ts).
import { useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { FilterBar, FilterSelect, HBar, PhoneFilters, SearchBox } from '@/components/ui/data';
import { MobileList, PhoneAction } from '@/components/ui/phone';
import { Card, EmptyState, ErrorState, LoadingState, PageHeader, Pill } from '@/components/ui/misc';
import { projectIdsInYear, percentOf } from '@/lib/calc';
import { formatDate, formatShortMoney } from '@/lib/format';
import { hasLevel, moneyView, type MoneyView } from '@/lib/permissions';
import { matchesSearch, useReport } from '@/features/reports/shared';
import { useReportData } from '@/features/reports/api';
import { ProjectDetailPage } from './ProjectDetailPage';
import { ProjectFormSheet } from './ProjectFormSheet';
import { PROJECT_STATUS_OPTIONS, STATUS_LABEL, STATUS_TONE } from './labels';
import { useCustomersLite, useProjectsFull, type ProjectFull } from './api';
import { projectNumbers } from './numbers';
import { cn } from '@/lib/utils';

const KIND_GROUPS: { key: string; label: string }[] = [
  { key: 'new_build', label: 'Công trình (CT)' },
  { key: 'renovation', label: 'Sửa chữa, cải tạo (SC)' },
  { key: 'small_repair', label: 'Sửa nhỏ (SN) / Khác' },
];

const k2s = (k: number | null) => String(k ?? 1).replace('.', ',');

export function ProjectsRoute() {
  const { projectId } = useParams();
  return projectId ? <ProjectDetailPage projectId={projectId} /> : <ProjectsPage />;
}

type CardNums = { spent: number; supplierDebt: number; received: number; receivable: number; profit: number; contractValue: number; B: number };
type CardCell = { label: string; short: string; value: string; cls?: string; testId?: string; note?: string };

/**
 * Các ô số trên thẻ theo quyền: luôn ra đúng 4 hoặc 2 ô nên thẻ không bao giờ lệch hàng.
 * Thiếu ô vì bị ẩn thì lấp bằng số chi phí (nợ NCC, thầu phụ) mà ai xem công trình cũng thấy được.
 */
function cardCells(n: CardNums, see: MoneyView): CardCell[] {
  const main: CardCell[] = [
    { label: 'Tổng đã chi', short: 'Đã chi', value: formatShortMoney(n.spent), testId: 'card-spent' },
    ...(see.contract && !(see.received && see.profit) ? [{ label: 'Giá trị hợp đồng', short: 'Hợp đồng', value: n.contractValue > 0 ? formatShortMoney(n.contractValue) : '—', testId: 'card-contract' }] : []),
    ...(see.received ? [{ label: 'Đã thu', short: 'Đã thu', value: formatShortMoney(n.received), testId: 'card-received' }] : []),
    ...(see.receivable ? [{ label: 'Còn phải thu', short: 'Còn thu', value: n.receivable > 0 ? formatShortMoney(n.receivable) : '0' }] : []),
    ...(see.profit ? [{ label: 'Lãi / lỗ', short: 'Lãi / lỗ', value: formatShortMoney(n.profit), cls: Math.round(n.profit) >= 0 ? 'text-good' : 'text-bad', testId: 'card-profit' }] : []),
  ];
  const size = main.length > 1 ? 4 : 2;
  const fill: CardCell[] = [
    { label: 'Thầu phụ đã ứng', short: 'TP đã ứng', value: formatShortMoney(n.B) },
    { label: 'Nợ nhà cung cấp', short: 'Nợ NCC', value: formatShortMoney(n.supplierDebt), testId: 'card-supplier-debt' },
  ];
  const cells = [...main, ...fill].slice(0, size);
  // Nợ NCC chưa có ô riêng thì ghi nhỏ dưới "Đã chi"
  if (!cells.some((c) => c.testId === 'card-supplier-debt') && n.supplierDebt >= 500_000) cells[0]!.note = `nợ NCC ${formatShortMoney(n.supplierDebt)}`;
  return cells;
}
type CardProps = { p: ProjectFull; see: MoneyView; onOpen: () => void; customer: string; nums: CardNums };

/** Thẻ gọn trên điện thoại: tên (+ trạng thái nếu khác "Đang thi công"), khách · ngày, thanh Đã thu, các số trên một hàng */
function PhoneProjectCard({ p, see, onOpen, customer, nums }: CardProps) {
  const pct = percentOf(nums.received, nums.contractValue);
  const cells = cardCells(nums, see);
  return (
    <button type="button" data-testid="project-card" data-project-id={p.id} onClick={onOpen}
      className="grid w-full min-w-0 gap-2 px-3.5 py-3 text-left active:bg-surface-2">
      <div className="flex min-w-0 items-start gap-2">
        <b className="line-clamp-2 min-w-0 flex-1 text-[16px] leading-snug font-semibold" data-testid="project-name">{p.name}</b>
        {p.status !== 'active' ? <Pill tone={STATUS_TONE[p.status] ?? 'neutral'}>{STATUS_LABEL[p.status] ?? p.status}</Pill> : null}
      </div>
      <div className="flex min-w-0 items-center gap-2 text-[13px] text-muted">
        <span className="min-w-0 truncate">{customer || p.owner_name || 'Chưa gắn khách'} · {formatDate(p.start_date)}</span>
        {see.receivable ? <><span className="min-w-[40px] flex-1"><HBar percent={pct ?? 0} tone="good" /></span><span className="num shrink-0">thu {pct ?? 0}%</span></> : null}
      </div>
      <dl className={cn('m-0 grid gap-2', cells.length === 4 ? 'grid-cols-4' : 'grid-cols-2')}>
        {cells.map((c) => (
          <div key={c.label} className="min-w-0" data-card-cell>
            <dt className="truncate text-[12.5px] text-muted">{c.short}</dt>
            <dd data-testid={c.testId} className={cn('num m-0 truncate text-[15px] font-semibold', c.cls)}>{c.value}</dd>
            {c.note ? <dd className="m-0 text-[12px] leading-tight whitespace-nowrap text-muted">{c.note}</dd> : null}
          </div>
        ))}
      </dl>
    </button>
  );
}

function ProjectCard({ p, see, onOpen, customer, nums }: CardProps) {
  const pct = percentOf(nums.received, nums.contractValue);
  return (
    <button type="button" data-testid="project-card" data-project-id={p.id} onClick={onOpen}
      className="grid min-w-0 content-start gap-2 rounded-[var(--r)] border border-line bg-surface p-3.5 text-left hover:border-accent">
      <div className="flex items-start justify-between gap-2">
        <b className="min-w-0 break-words text-[14px]" data-testid="project-name">{p.name}</b>
        <Pill tone={STATUS_TONE[p.status] ?? 'neutral'}>{STATUS_LABEL[p.status] ?? p.status}</Pill>
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1"><Icon name="person" className="!text-[15px]" />{customer || p.owner_name || 'Chưa gắn khách'}</span>
        <span className="inline-flex items-center gap-1"><Icon name="event" className="!text-[15px]" />{formatDate(p.start_date)}</span>
        <span className="inline-flex items-center gap-1"><Icon name="tune" className="!text-[15px]" />k = {k2s(p.cost_weight_k)}</span>
      </div>
      {see.receivable ? (
        <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2 text-[12px] text-muted">
          <span>Đã thu</span><HBar percent={pct ?? 0} tone="good" /><span className="num">{pct ?? 0}%</span>
        </div>
      ) : null}
      <dl className="m-0 grid grid-cols-2 gap-2">
        {cardCells(nums, see).map((c) => (
          <div key={c.label} className="min-w-0" data-card-cell>
            <dt className="truncate text-[11.5px] text-muted">{c.label}</dt>
            <dd data-testid={c.testId} className={cn('num m-0 font-bold', c.cls)}>{c.value}</dd>
            {c.note ? <dd className="m-0 text-[11px] text-faint">{c.note}</dd> : null}
          </div>
        ))}
      </dl>
    </button>
  );
}

function ProjectsPage() {
  const navigate = useNavigate();
  const access = useAccess();
  const mode = useLayoutMode();
  const see = moneyView(access.permissions);
  const canAdd = hasLevel(access.permissions, 'projects', 'add');
  const { years, yearLabel } = useReport();
  const reportQ = useReportData();
  const projectsQ = useProjectsFull();
  const customersQ = useCustomersLite();

  const [status, setStatus] = useState('live');
  const [search, setSearch] = useState('');
  const [adding, setAdding] = useState(false);

  const ready = reportQ.data && projectsQ.data && customersQ.data;
  const view = useMemo(() => {
    if (!reportQ.data || !projectsQ.data || !customersQ.data) return null;
    const data = reportQ.data;
    const customerName = new Map(customersQ.data.map((c) => [c.id, c.name]));
    const nums = projectNumbers(data, years, data.loadedAt);
    const inYear = projectIdsInYear(data.projects, years, data);
    const real = projectsQ.data.filter((p) => !p.is_company_overhead);
    const listed = real.filter((p) => {
      if (!inYear.has(p.id)) return false;
      if (status === 'live' ? !(p.status === 'active' || p.status === 'completed' || p.status === 'planning') : status && p.status !== status) return false;
      return matchesSearch(search, p.name, customerName.get(p.customer_id ?? ''), p.owner_name, p.address);
    });
    const rows = listed.map((p) => ({ p, n: nums.of(p), customer: customerName.get(p.customer_id ?? '') ?? '' }));
    const company = projectsQ.data.find((p) => p.is_company_overhead);
    return { rows, nums, company, customerCount: new Set(rows.map((r) => r.p.customer_id).filter(Boolean)).size, totalAll: real.length };
  }, [reportQ.data, projectsQ.data, customersQ.data, years, status, search]);

  if (reportQ.isError || projectsQ.isError || customersQ.isError) {
    return <Card><ErrorState error={reportQ.error ?? projectsQ.error ?? customersQ.error} onRetry={() => { void reportQ.refetch(); void projectsQ.refetch(); void customersQ.refetch(); }} /></Card>;
  }
  if (!ready || !view) return <Card><LoadingState label="Đang tải công trình…" /></Card>;

  const { rows, nums } = view;
  const active = rows.filter((r) => r.p.status === 'active').length;

  const groups = KIND_GROUPS.map((g) => [g.label, rows.filter((x) => (x.p.kind ?? 'small_repair') === g.key)] as [string, typeof rows]);

  const Card_ = mode === 'phone' ? PhoneProjectCard : ProjectCard;
  const cardOf = (r: (typeof rows)[number]) => (
    <Card_ key={r.p.id} p={r.p} see={see} customer={r.customer} onOpen={() => navigate(`/cong-trinh/${r.p.id}`)}
      nums={{ spent: r.n.spent, supplierDebt: r.n.supplierDebt, received: r.n.received, receivable: r.n.revenue.receivable, profit: r.n.profit, contractValue: r.n.revenue.contractValue, B: r.n.B }} />
  );

  const company = view.company;
  const companyCard = company ? (
    <div className="grid min-w-0 gap-2 rounded-[var(--r)] border border-line bg-surface p-3.5 max-sm:rounded-xl" data-testid="company-card">
      <div className="flex items-start justify-between gap-2"><b className="text-[14px] max-sm:text-[16px]">{company.name}</b><Pill>Chi phí chung</Pill></div>
      <div className="text-[12px] text-muted max-sm:text-[13px]">Lương văn phòng, bảo hiểm, thuế phí, sửa máy…</div>
      <dl className="m-0 grid grid-cols-3 gap-2">
        <div><dt className="text-[11.5px] text-muted max-sm:text-[12.5px]">Tổng chi {yearLabel.replace('Năm ', '')}</dt><dd className="num m-0 font-bold">{formatShortMoney(nums.report.overheadTotal)}</dd></div>
        <div><dt className="text-[11.5px] text-muted max-sm:text-[12.5px]">Đã phân bổ</dt><dd className="num m-0 font-bold">{nums.report.overheadTotal > 0 ? '100%' : '—'}</dd></div>
        <div><dt className="text-[11.5px] text-muted max-sm:text-[12.5px]">CT gánh</dt><dd className="num m-0 font-bold">{nums.overheadBearers}</dd></div>
      </dl>
    </div>
  ) : null;

  const filters = (
    <FilterBar>
      <FilterSelect label="Trạng thái" value={status} onChange={setStatus} allLabel="Tất cả" options={[{ value: 'live', label: 'Đang chạy + Hoàn thành' }, ...PROJECT_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))]} />
      <SearchBox value={search} onChange={setSearch} placeholder="Tìm tên công trình, khách hàng…" />
    </FilterBar>
  );

  const phoneFilters = (
    <PhoneFilters active={status === 'live' ? 0 : 1} onClear={() => setStatus('live')} search={<SearchBox value={search} onChange={setSearch} placeholder="Tìm công trình" />}>
      <FilterSelect label="Trạng thái" value={status} onChange={setStatus} allLabel="Tất cả"
        options={[{ value: 'live', label: 'Đang chạy + Hoàn thành' }, ...PROJECT_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))]} />
    </PhoneFilters>
  );

  const body = rows.length === 0 ? (
    <Card>
      <EmptyState icon="construction" title={view.totalAll === 0 ? 'Chưa có công trình nào' : 'Không có công trình nào khớp'}>
        {view.totalAll === 0 ? 'Bấm "Thêm công trình" để bắt đầu.' : `${yearLabel}: thử đổi năm ở ô chọn năm phía trên, hoặc đổi bộ lọc trạng thái.`}
      </EmptyState>
    </Card>
  ) : (
    groups.filter(([, list]) => list.length > 0).map(([label, list]) => (mode === 'phone' ? (
      <MobileList key={label} title={label} count={list.length}>{list.map(cardOf)}</MobileList>
    ) : (
      <section key={label} className="grid gap-2.5">
        <div className="flex items-baseline gap-2"><h3 className="m-0 text-sm font-bold">{label}</h3><span className="text-[12px] text-muted">{list.length} công trình</span></div>
        <div className="grid grid-cols-1 gap-2 sm:gap-3 md:grid-cols-2 xl:grid-cols-3">{list.map(cardOf)}</div>
      </section>
    )))
  );

  const tail = companyCard && mode === 'phone' ? <div className="grid">{companyCard}</div> : companyCard ? (
    <section className="grid gap-2.5">
      <div className="flex items-baseline gap-2"><h3 className="m-0 text-sm font-bold">Công ty</h3><span className="text-[12px] text-muted">chi phí chung, phân bổ theo số ngày thi công × hệ số k</span></div>
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">{companyCard}</div>
    </section>
  ) : null;

  const addButton = canAdd ? <Button variant="primary" onClick={() => setAdding(true)}><Icon name="add" />Thêm công trình</Button> : null;

  return (
    <>
      {/* Số tổng (đã chi, đã thu, phải thu, lãi) xem trong từng công trình, tab Lợi Nhuận — ở đây chỉ đếm công trình */}
      {mode === 'phone' ? null : (
        <>
          <PageHeader title="Công Trình" sub={<span data-testid="ct-summary">{yearLabel} · {rows.length} công trình · {active} đang thi công · {view.customerCount} khách hàng</span>} actions={addButton} />
          {filters}
        </>
      )}
      {mode === 'phone' ? (
        <>
          {phoneFilters}
          <div className="text-[13px] text-muted" data-testid="ct-summary">{rows.length} công trình · {active} đang thi công</div>
          {canAdd ? <PhoneAction><Button variant="primary" onClick={() => setAdding(true)}><Icon name="add" />Thêm công trình</Button></PhoneAction> : null}
        </>
      ) : null}
      {body}
      {tail}
      <ProjectFormSheet open={adding} onClose={() => setAdding(false)} project={null} onSaved={(id) => navigate(`/cong-trinh/${id}`)} />
    </>
  );
}
