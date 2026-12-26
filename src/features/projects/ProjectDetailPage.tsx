// CHI TIẾT CÔNG TRÌNH: tab Tổng hợp (dải số, cấu thành A / B / C) · Hóa đơn · Chấm công · Thầu phụ · Thiết bị · Thu tiền.
// Dải số chỉ ở tab Tổng hợp, tab khác ghi tổng riêng ở đầu khung (anh chốt 26/12/2026). Tab nào không có quyền thì không hiện.
// Mọi số lấy từ src/lib/calc (projectNumbers = cùng hàm với tab Lợi Nhuận).
import { AttachmentsButton } from '@/features/attachments/Attachments';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';
import { useAccess } from '@/app/auth';
import { findSub, pathOfSub } from '@/app/nav';
import { ProjectFilesSheet } from '@/features/project-files/ProjectFiles';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { Money, HBarList, KpiBoard, MiniList, PhoneKpis, signedMoney } from '@/components/ui/data';
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from '@/components/ui/dropdown';
import { Field, Input } from '@/components/ui/input';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, Note, PageHeader, Pill, SubTabs } from '@/components/ui/misc';
import { PhoneHeaderActions, usePhoneTitle } from '@/components/ui/phone';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { ALL_YEARS, collapseBreakdown, inYear, inYearLoose, percentOf, projectCostByType, projectCostSummary, projectDays, projectK, projectSubcontracts, projectUncontractedPayments, projectWeeks, weekEnd, type YearFilter } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import { hasLevel, moneyView } from '@/lib/permissions';
import { setSearchIntent } from '@/app/search-intent';
import { ProjectEquipment } from '@/features/equipment/EquipmentPage';
import { supabase } from '@/lib/supabase';
import { EditExpenseById } from '@/features/expenses/EditExpenseSheet';
import { buildRows, DetailSheet, PaidPill, SOURCE_LABEL, type Row } from '@/features/reports/ExpenseStatsPage';
import { useReportData, type ReportData } from '@/features/reports/api';
import { todayIso, useReport } from '@/features/reports/shared';
import { useCustomersLite, useDeleteProject, useProjectsFull, useUpdateProject, type ProjectFull } from './api';
import { STATUS_LABEL, STATUS_TONE } from './labels';
import { ProjectFormSheet } from './ProjectFormSheet';
import { projectNumbers } from './numbers';
import { ScheduleLine } from '@/features/schedule/ScheduleLine';

type TabKey = 'summary' | 'invoices' | 'timesheets' | 'subs' | 'equipment' | 'receipts';
const RECEIPT_KIND: Record<string, string> = { advance: 'Tạm ứng', stage: 'Giai đoạn', settlement: 'Quyết toán', other: 'Khác' };

const receiptSchema = z.object({ id: z.string(), date: z.string(), amount: z.coerce.number(), kind: z.string(), note: z.string().nullable(), created_by: z.string().nullable(), attachment_paths: z.array(z.string()).nullable() });

function useReceipts(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['project-receipts', projectId],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('receipts').select('id,date,amount,kind,note,created_by,attachment_paths').eq('project_id', projectId).is('deleted_at', null).order('date', { ascending: false });
      if (error) throw new Error(`Không đọc được phiếu thu: ${error.message}`);
      return z.array(receiptSchema).parse(data ?? []);
    },
  });
}

/** Hộp nhập 1 ngày (Hoàn thành / Quyết toán) */
function DateSheet({ open, title, label, onClose, onSubmit, busy }: { open: boolean; title: string; label: string; onClose: () => void; onSubmit: (date: string) => void; busy: boolean }) {
  const [date, setDate] = useState(todayIso());
  useEffect(() => { if (open) setDate(todayIso()); }, [open]);
  return (
    <Sheet open={open} onOpenChange={(o) => { if (!o) onClose(); }} title={title}
      footer={<><Button variant="primary" className="flex-1" disabled={busy || !date} onClick={() => onSubmit(date)}>Xác nhận</Button><Button onClick={onClose}>Hủy</Button></>}>
      <Field label={label}><Input type="date" aria-label={label} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
    </Sheet>
  );
}

export function ProjectDetailPage({ projectId }: { projectId: string }) {
  const reportQ = useReportData();
  const projectsQ = useProjectsFull();
  const customersQ = useCustomersLite();
  if (reportQ.isError || projectsQ.isError) return <Card><ErrorState error={reportQ.error ?? projectsQ.error} onRetry={() => { void reportQ.refetch(); void projectsQ.refetch(); }} /></Card>;
  if (!reportQ.data || !projectsQ.data) return <Card><LoadingState label="Đang tải công trình…" /></Card>;
  const project = projectsQ.data.find((p) => p.id === projectId);
  if (!project) return <Card><EmptyState icon="construction" title="Không tìm thấy công trình"><Link to="/cong-trinh" className="text-accent">Về danh sách công trình</Link></EmptyState></Card>;
  const customer = customersQ.data?.find((c) => c.id === project.customer_id)?.name ?? project.owner_name ?? '';
  return <Detail data={reportQ.data} project={project} customer={customer} />;
}

function Detail({ data, project, customer }: { data: ReportData; project: ProjectFull; customer: string }) {
  const navigate = useNavigate();
  const toast = useToast();
  const access = useAccess();
  const mode = useLayoutMode();
  const { years, yearLabel } = useReport();
  const see = moneyView(access.permissions);
  const canEdit = hasLevel(access.permissions, 'projects', 'add');
  const canDelete = hasLevel(access.permissions, 'projects', 'full');
  const [tabPick, setTab] = useState<TabKey>('summary');
  const [filesOpen, setFilesOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [dateAction, setDateAction] = useState<'complete' | 'close' | null>(null);
  const [deleting, setDeleting] = useState(false);
  const update = useUpdateProject();
  const del = useDeleteProject();
  const [open, setOpen] = useState<Row | null>(null);
  const [editExpenseId, setEditExpenseId] = useState<string | null>(null);
  const canEditExpense = hasLevel(access.permissions, 'expenses', 'add');

  const nums = useMemo(() => projectNumbers(data, years, data.loadedAt), [data, years]);
  const n = nums.of(project);
  const row = nums.report.rows.find((r) => r.projectId === project.id);
  // Công trình hạch toán vào 1 năm (≥ 80%) hoặc chưa có dòng: số là TOÀN VÒNG ĐỜI → các tab con cũng xem toàn vòng đời
  const scope: YearFilter = row?.mode === 'split' ? years : ALL_YEARS;
  const typeName = (id: string | null | undefined) => (id ? data.catalogName.get(id) ?? '' : '');

  const byType = useMemo(() => collapseBreakdown(projectCostByType(project.id, data, scope, typeName), 8), [data, project.id, scope]); // eslint-disable-line react-hooks/exhaustive-deps
  const subs = useMemo(() => projectSubcontracts(project.id, data.subcontracts, data.payments, scope), [data, project.id, scope]);
  const subsNoContract = useMemo(() => projectUncontractedPayments(project.id, data.subcontracts, data.payments, scope), [data, project.id, scope]);
  const cost = projectCostSummary(n, subs);
  const days = projectDays(project, years, data.loadedAt);
  const k = projectK(project);
  const pct = percentOf(n.received, n.revenue.contractValue);

  const tabs: { key: TabKey; label: string; short?: string }[] = [
    { key: 'summary', label: 'TỔNG HỢP CHI PHÍ', short: 'TỔNG HỢP' }, { key: 'invoices', label: 'HÓA ĐƠN' },
    ...(hasLevel(access.permissions, 'timesheets') ? [{ key: 'timesheets' as TabKey, label: 'CHẤM CÔNG' }] : []),
    { key: 'subs', label: 'THẦU PHỤ' },
    ...(hasLevel(access.permissions, 'equipment') ? [{ key: 'equipment' as TabKey, label: 'THIẾT BỊ' }] : []),
    ...(see.received ? [{ key: 'receipts' as TabKey, label: 'THU TIỀN' }] : []),
  ];
  const tab = tabs.some((t) => t.key === tabPick) ? tabPick : 'summary'; // quyền vừa bị tắt lúc đang mở tab đó

  const setStatus = async (kind: 'complete' | 'close', date: string) => {
    try {
      await update.mutateAsync(kind === 'complete'
        ? { id: project.id, patch: { status: 'completed', end_date: date, completed_date: date } }
        : { id: project.id, patch: { status: 'closed', closed_date: date } });
      toast(kind === 'complete' ? `Đã hoàn thành: ${project.name}` : `Đã quyết toán: ${project.name}`);
      setDateAction(null);
    } catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); }
  };
  const doDelete = async () => {
    try { await del.mutateAsync(project.id); toast(`Đã xóa: ${project.name}`); navigate('/cong-trinh'); }
    catch (e) { toast(e instanceof Error ? e.message : String(e), 'error'); setDeleting(false); }
  };

  const canDoc = hasLevel(access.permissions, 'settlements', 'add') && !project.is_company_overhead;
  usePhoneTitle(mode === 'phone' ? project.name : null);
  const canFiles = (hasLevel(access.permissions, 'revenue', 'view') || canDoc) && !project.is_company_overhead;
  const statusItems = (
    <>
      {project.status !== 'completed' && project.status !== 'closed' ? <DropdownItem onSelect={() => setDateAction('complete')}><Icon name="check_circle" />Hoàn thành</DropdownItem> : null}
      {project.status !== 'closed' ? <DropdownItem onSelect={() => setDateAction('close')}><Icon name="lock" />Quyết toán (đóng)</DropdownItem> : null}
      {canDelete ? <DropdownItem danger onSelect={() => setDeleting(true)}><Icon name="delete" />Xóa công trình</DropdownItem> : null}
    </>
  );
  // Điện thoại: mọi thao tác nằm trong nút ⋮ trên đầu trang
  const phoneMenu = mode === 'phone' && (canEdit || canFiles) ? (
    <PhoneHeaderActions>
      <DropdownMenu>
        <DropdownTrigger asChild><Button size="icon" aria-label="Thao tác công trình" data-testid="project-menu" className="border-transparent bg-transparent text-fg"><Icon name="more_vert" className="!text-[22px]" /></Button></DropdownTrigger>
        <DropdownContent>
          {canFiles ? <DropdownItem onSelect={() => setFilesOpen(true)}><Icon name="folder_open" />Hồ sơ</DropdownItem> : null}
          {canEdit ? <DropdownItem onSelect={() => setEditing(true)}><Icon name="edit" />Sửa công trình</DropdownItem> : null}
          {canEdit ? statusItems : null}
        </DropdownContent>
      </DropdownMenu>
    </PhoneHeaderActions>
  ) : null;
  const actions = canEdit || canDoc || canFiles ? (
    <>
      {canFiles ? <Button data-testid="open-files" onClick={() => setFilesOpen(true)}><Icon name="folder_open" />Hồ sơ</Button> : null}
      {canDoc && mode !== 'phone' ? <Button onClick={() => navigate(`${pathOfSub('bangqt')}?moi=${project.id}`)}><Icon name="request_quote" />Lập quyết toán</Button> : null}
      {canEdit ? <>
      <Button onClick={() => setEditing(true)}><Icon name="edit" />Sửa công trình</Button>
      <DropdownMenu>
        <DropdownTrigger asChild><Button aria-label="Thêm thao tác"><Icon name="more_horiz" />Khác</Button></DropdownTrigger>
        <DropdownContent>
          {statusItems}
        </DropdownContent>
      </DropdownMenu>
      </> : null}
    </>
  ) : null;

  const sub = `Khách hàng: ${customer || '—'} · Bắt đầu ${formatDate(project.start_date)} · ${STATUS_LABEL[project.status] ?? project.status} · ${yearLabel}`;
  const crumb = (
    <div className="flex items-center gap-1 text-[12.5px] text-muted">
      <Link to="/cong-trinh" className="text-accent">Công Trình</Link><Icon name="chevron_right" className="!text-[16px]" />Chi tiết
    </div>
  );

  const pctSpent = see.received ? percentOf(n.spent, n.received) : null;
  const kpis = [
    // Một mình giá trị hợp đồng thì thành ô thường, không để khối 3 dòng còn trống 2
    see.contract && !see.received ? { label: 'Giá trị hợp đồng', value: <span data-testid="kpi-contract">{n.revenue.contractValue > 0 ? formatMoney(n.revenue.contractValue) : 'Chưa có HĐ'}</span>, sub: n.revenue.hasSettlement ? 'sau quyết toán' : 'theo hợp đồng chính' } : null,
    see.received && { key: 'revenue', lines: [
      ...(see.contract ? [{ label: 'Giá trị hợp đồng', value: formatMoney(n.revenue.contractValue), strong: true }] : []),
      { label: pct === null || !see.contract ? 'Đã thu' : `Đã thu (${pct}%)`, value: formatMoney(n.received), tone: 'pos' as const },
      ...(see.receivable ? [{ label: 'Còn phải thu', value: formatMoney(n.revenue.receivable), tone: (n.revenue.receivable > 0 ? 'neg' : '') as 'neg' | '' }] : []),
    ] },
    { label: 'Tổng chi phí', value: <span data-testid="kpi-total-cost">{formatMoney(cost.totalCost)}</span>, sub: 'đã chi + còn phải trả' },
    { label: 'Tổng đã chi', value: formatMoney(n.spent), sub: pctSpent === null ? 'A + B + C' : `${pctSpent}% đã thu` },
    { key: 'payable', lines: [
      { label: 'Thầu phụ còn phải trả', value: formatMoney(cost.subcontractDebt) },
      { label: 'NCC còn phải trả', value: formatMoney(n.supplierDebt) },
      { label: 'Tổng còn phải trả', value: formatMoney(cost.payable), strong: true },
    ] },
    see.profit && { label: 'Lãi / lỗ', value: signedMoney(n.profit), sub: 'đã thu − đã chi', tone: (Math.round(n.profit) >= 0 ? 'pos' : 'neg') as 'pos' | 'neg' },
  ];

  const phoneKpis = [
    ...(see.contract ? [{ label: 'Giá trị hợp đồng', value: <span data-testid="kpi-contract">{n.revenue.contractValue > 0 ? formatMoney(n.revenue.contractValue) : 'Chưa có HĐ'}</span> }] : []),
    ...(see.received ? [{ label: 'Đã thu', value: formatMoney(n.received), sub: see.contract && pct !== null ? `${pct}% hợp đồng` : undefined, tone: 'pos' as const }] : []),
    ...(see.receivable ? [{ label: 'Còn phải thu', value: formatMoney(n.revenue.receivable), tone: (n.revenue.receivable > 0 ? 'neg' : '') as 'neg' | '' }] : []),
    { label: 'Đã chi', value: formatMoney(n.spent), sub: pctSpent === null ? undefined : `${pctSpent}% đã thu` },
    { label: 'Còn phải trả', value: formatMoney(cost.payable), sub: 'thầu phụ và NCC' },
    { label: 'Tổng chi phí', value: <span data-testid="kpi-total-cost">{formatMoney(cost.totalCost)}</span>, sub: 'đã chi + còn phải trả' },
    ...(see.profit ? [{ label: 'Lãi / lỗ', value: signedMoney(n.profit), sub: 'đã thu − đã chi', tone: (Math.round(n.profit) >= 0 ? 'pos' : 'neg') as 'pos' | 'neg', wide: true }] : []),
  ];

  return (
    <>
      {phoneMenu}
      {filesOpen ? <ProjectFilesSheet projectId={project.id} projectName={project.name} onClose={() => setFilesOpen(false)} /> : null}
      {mode === 'phone' ? (
        <div className="grid gap-1 text-[14px]">
          <div className="flex min-w-0 items-center gap-2"><span className="min-w-0 truncate"><span className="text-muted">Khách hàng:</span> <b className="font-semibold">{customer || 'chưa gắn'}</b></span><Pill tone={STATUS_TONE[project.status] ?? 'neutral'}>{STATUS_LABEL[project.status] ?? project.status}</Pill></div>
          <span className="text-[13px] text-muted">Bắt đầu {formatDate(project.start_date)} · {yearLabel}</span>
        </div>
      ) : (
        <PageHeader title={project.name} sub={sub} actions={actions} />
      )}
      {mode !== 'phone' ? crumb : null}
      {/* Tiến độ đang ẩn khỏi menu thì ở đây cũng không hiện (nav.ts) */}
      {findSub('tiendo')?.sub.hidden ? null : <Note icon="view_timeline"><ScheduleLine projectId={project.id} /></Note>}
      <SubTabs tabs={tabs} value={tab} onChange={setTab} />
      {tab === 'summary' ? (mode === 'phone' ? <PhoneKpis items={phoneKpis} /> : <KpiBoard items={kpis} />) : null}

      {tab === 'summary' ? (
        <div className="grid items-start gap-3.5 lg:grid-cols-2">
          <Card>
            <CardHeader title="Chi theo loại chi phí (A)" sub={`${formatMoney(n.A)} đ`} />
            <HBarList items={byType.map((b) => ({ key: b.label, label: b.label, value: b.amount, display: formatMoney(b.amount) }))} empty="Chưa có chi phí" />
          </Card>
          <Card>
            <CardHeader title="Cấu thành tổng chi" />
            <div className="tbl tbl-kv">
              <table>
                <tbody>
                  <tr><td>A · Hóa đơn đã thanh toán + trả NCC + nhân công</td><td className="text-right"><Money value={n.A} /></td></tr>
                  <tr><td>B · Đã ứng thầu phụ</td><td className="text-right"><Money value={n.B} /></td></tr>
                  <tr><td>C · Phân bổ chi phí chung <span className="text-faint">({days} ngày × k {String(k).replace('.', ',')})</span></td><td className="text-right"><Money value={n.C} /></td></tr>
                </tbody>
                <tfoot>
                  <tr className="font-bold"><td>Tổng đã chi{see.profit ? <span className="font-normal text-faint"> (tính lãi / lỗ)</span> : null}</td><td className="num text-right" data-testid="detail-spent">{formatMoney(n.spent)}</td></tr>
                  <tr><td>+ Nợ nhà cung cấp chưa trả</td><td className="text-right"><Money value={n.supplierDebt} /></td></tr>
                  <tr><td>+ Nợ thầu phụ <span className="text-faint">(hợp đồng − đã ứng)</span></td><td className="text-right"><Money value={cost.subcontractDebt} /></td></tr>
                  <tr className="font-bold"><td>Tổng chi phí <span className="font-normal text-faint">(đã chi + nợ NCC + nợ thầu phụ)</span></td><td className="num text-right" data-testid="detail-total-cost">{formatMoney(cost.totalCost)}</td></tr>
                </tfoot>
              </table>
            </div>
            {see.contract || see.received || see.profit ? (
              <div className="tbl tbl-kv border-t border-line">
                <table>
                  <tbody>
                    {see.contract ? <>
                      <tr className="text-muted"><td>X · Hợp đồng gốc (tham chiếu)</td><td className="text-right"><Money value={n.revenue.baseContract} /></td></tr>
                      <tr className="text-muted"><td>Y · Quyết toán (tham chiếu)</td><td className="text-right"><Money value={n.revenue.settlement} signed /></td></tr>
                    </> : null}
                    {see.received ? <tr><td>Tổng đã thu</td><td className="num text-right">{formatMoney(n.received)}</td></tr> : null}
                  </tbody>
                  {see.profit ? <tfoot>
                    <tr className="font-bold"><td>Lợi nhuận = Đã thu − Đã chi</td><td className={`num text-right ${Math.round(n.profit) >= 0 ? 'text-good' : 'text-bad'}`} data-testid="detail-profit">{signedMoney(n.profit)}</td></tr>
                  </tfoot> : null}
                </table>
              </div>
            ) : null}
          </Card>
        </div>
      ) : null}
      {tab === 'invoices' ? <InvoicesTab data={data} projectId={project.id} years={scope} onOpen={setOpen} /> : null}
      {tab === 'timesheets' ? <WeeksTab data={data} projectId={project.id} years={scope} /> : null}
      {tab === 'equipment' ? <ProjectEquipment projectId={project.id} /> : null}
      {tab === 'subs' ? <SubsTab data={data} rows={subs} extra={subsNoContract} /> : null}
      {tab === 'receipts' ? <ReceiptsTab projectId={project.id} years={scope} /> : null}

      <ProjectFormSheet open={editing} onClose={() => setEditing(false)} project={project} />
      <DateSheet open={dateAction === 'complete'} title="Hoàn thành công trình" label="Ngày hoàn thành" busy={update.isPending} onClose={() => setDateAction(null)} onSubmit={(d) => void setStatus('complete', d)} />
      <DateSheet open={dateAction === 'close'} title="Quyết toán công trình" label="Ngày quyết toán" busy={update.isPending} onClose={() => setDateAction(null)} onSubmit={(d) => void setStatus('close', d)} />
      <ConfirmDialog open={deleting} onOpenChange={setDeleting} title="Xóa công trình?" danger busy={del.isPending} confirmLabel="Xóa"
        message={<>Xóa công trình <b>{project.name}</b>? Chỉ xóa được khi công trình không còn dữ liệu (hóa đơn, chấm công, phiếu chi, thu…). Công trình bị xóa vào Thùng Rác.</>} onConfirm={() => void doDelete()} />
      <DetailSheet row={open} onClose={() => setOpen(null)} onEdit={canEditExpense ? (id) => { setOpen(null); setEditExpenseId(id); } : undefined} />
      <EditExpenseById id={editExpenseId} onClose={() => setEditExpenseId(null)} />
    </>
  );
}

function InvoicesTab({ data, projectId, years, onOpen }: { data: ReportData; projectId: string; years: YearFilter; onOpen: (r: Row) => void }) {
  const rows = useMemo(
    () => buildRows(data).filter((r) => r.projectId === projectId && (years.length === 0 || inYear(r.date, years))).sort((a, b) => ((a.date ?? '') < (b.date ?? '') ? 1 : -1)),
    [data, projectId, years],
  );
  const total = rows.reduce((s, r) => s + r.amount, 0);
  const phone = useLayoutMode() === 'phone';
  if (rows.length === 0) return <Card><EmptyState icon="receipt_long" title="Chưa có hóa đơn nào" /></Card>;
  if (phone) return (
    <MiniList testId="detail-invoices-list" items={rows.map((r) => ({
      key: r.id, title: r.type || 'Chưa phân loại', onClick: () => onOpen(r), value: formatMoney(r.amount),
      sub: [formatDate(r.date), r.description, r.supplier].filter(Boolean).join(' · '),
      valueSub: r.paid ? undefined : <span className="text-warn">mua nợ</span>,
    }))} footer={{ label: `Tổng ${rows.length} hóa đơn`, value: formatMoney(total) }} />
  );
  return (
    <Card>
      <CardHeader title="Hóa đơn" sub={`${rows.length} khoản · ${formatMoney(total)} đ`} />
      <div className="tbl">
        <table data-testid="detail-invoices">
          <thead><tr><th>Ngày</th><th>Loại chi phí</th><th>Nội dung</th><th>Người lập phiếu</th><th>Nhà cung cấp</th><th>Thanh toán</th><th>Nguồn</th><th className="!text-right">Số tiền</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="cursor-pointer" onClick={() => onOpen(r)}>
                <td className="num">{formatDate(r.date)}</td><td className="whitespace-nowrap">{r.type}</td>
                <td className="max-w-[260px] min-w-[140px] truncate text-muted" title={r.description}>{r.description}</td>
                <td className="whitespace-nowrap">{r.buyer}</td><td className="whitespace-nowrap">{r.supplier}</td>
                <td><PaidPill paid={r.paid} /></td><td className="whitespace-nowrap text-muted">{SOURCE_LABEL[r.source] ?? r.source}</td>
                <td className="text-right"><Money value={r.amount} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="font-bold [&>td]:border-t [&>td]:border-line [&>td]:bg-surface-2"><td colSpan={7}>Tổng {rows.length} hóa đơn</td><td className="num text-right">{formatMoney(total)}</td></tr></tfoot>
        </table>
      </div>
    </Card>
  );
}

/** Các tuần đã chấm công ở công trình này; bấm 1 tuần → mở đúng sổ tuần đó ở tab Chấm Công */
function WeeksTab({ data, projectId, years }: { data: ReportData; projectId: string; years: YearFilter }) {
  const navigate = useNavigate();
  const phone = useLayoutMode() === 'phone';
  const rows = useMemo(() => projectWeeks(projectId, data, years), [data, projectId, years]);
  if (rows.length === 0) return <Card><EmptyState icon="calendar_month" title="Chưa chấm công tuần nào" /></Card>;
  const open = (week: string) => { setSearchIntent({ params: { project: projectId, week } }); navigate('/cham-cong'); };
  const units = (n: number) => n.toLocaleString('vi-VN', { maximumFractionDigits: 2 });
  const range = (w: string) => `${formatDate(w).slice(0, 5)} – ${formatDate(weekEnd(w))}`;
  const total = rows.reduce((s, r) => s + r.amount, 0), days = rows.reduce((s, r) => s + r.dayUnits, 0);
  if (phone) return (
    <MiniList testId="detail-weeks-list" items={rows.map((r) => ({ key: r.weekId, title: range(r.weekStart), sub: `${r.workers} người · ${units(r.dayUnits)} công`, value: formatMoney(r.amount), onClick: () => open(r.weekStart) }))}
      footer={{ label: `Tổng ${rows.length} tuần · ${units(days)} công`, value: formatMoney(total) }} />
  );
  return (
    <Card>
      <CardHeader title="Chấm công" sub={`${rows.length} tuần · ${units(days)} công · ${formatMoney(total)} đ`} />
      <div className="tbl">
        <table data-testid="detail-weeks">
          <thead><tr><th>Tuần</th><th className="!text-right">Số người</th><th className="!text-right">Số công</th><th className="!text-right">Tiền công</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.weekId} className="cursor-pointer" tabIndex={0} title="Mở sổ chấm công tuần này" onClick={() => open(r.weekStart)} onKeyDown={(e) => { if (e.key === 'Enter') open(r.weekStart); }}>
                <td className="num whitespace-nowrap">{range(r.weekStart)}</td><td className="num text-right">{r.workers}</td><td className="num text-right">{units(r.dayUnits)}</td><td className="text-right"><Money value={r.amount} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function SubsTab({ data, rows, extra }: { data: ReportData; rows: ReturnType<typeof projectSubcontracts>; extra: ReturnType<typeof projectUncontractedPayments> }) {
  const phone = useLayoutMode() === 'phone';
  if (rows.length === 0 && extra.length === 0) return <Card><EmptyState icon="engineering" title="Chưa có hợp đồng thầu phụ" /></Card>;
  const name = (id: string) => data.subcontractorName.get(id) ?? '—';
  // Thầu phụ được chi mà không có HĐ (việc nhỏ trả theo phiếu): không có nợ, chỉ hiện số đã trả
  const noContract = <Pill tone="neutral">Không HĐ</Pill>;
  const paidNote = (count: number, last: string | null) => `${count} phiếu chi · gần nhất ${formatDate(last)}`;
  if (phone) return (
    <MiniList items={[
      ...rows.map((r) => ({
        key: r.id, title: name(r.subcontractorId),
        sub: `HĐ ${formatDate(r.date)} · ${formatMoney(r.total)}`,
        value: Math.round(r.debt) > 0 ? <span className="text-bad">{formatMoney(r.debt)}</span> : <Pill tone="good">Đã trả đủ</Pill>,
        valueSub: `đã trả ${formatMoney(r.paid)}`,
      })),
      ...extra.map((r) => ({
        key: `nc-${r.subcontractorId}`, title: name(r.subcontractorId),
        sub: `Không hợp đồng · ${paidNote(r.count, r.lastDate)}`,
        value: formatMoney(r.paid), valueSub: 'đã trả',
      })),
    ]} />
  );
  return (
    <Card>
      <CardHeader title="Thầu phụ" sub={`${rows.length} hợp đồng · còn phải trả ${formatMoney(projectCostSummary({ spent: 0, supplierDebt: 0 }, rows).subcontractDebt)} đ`} />
      <div className="tbl">
        <table data-testid="detail-subs">
          <thead><tr><th>Thầu phụ</th><th>Ngày HĐ</th><th className="!text-right">Giá trị HĐ</th><th className="!text-right">Đã trả</th><th className="!text-right">Còn phải trả</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="font-semibold">{name(r.subcontractorId)}</td><td className="num">{formatDate(r.date)}</td>
                <td className="text-right"><Money value={r.total} /></td><td className="text-right"><Money value={r.paid} /></td>
                <td className="text-right">{Math.round(r.debt) > 0 ? <Money value={r.debt} className="text-bad" /> : <Pill tone="good">Đã trả đủ</Pill>}</td>
              </tr>
            ))}
            {extra.map((r) => (
              <tr key={`nc-${r.subcontractorId}`} data-testid="detail-subs-nocontract">
                <td className="font-semibold">{name(r.subcontractorId)}<div className="text-[11.5px] font-normal text-muted">{paidNote(r.count, r.lastDate)}</div></td>
                <td>{noContract}</td>
                <td className="text-right text-faint">—</td><td className="text-right"><Money value={r.paid} /></td>
                <td className="text-right text-faint">—</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function ReceiptsTab({ projectId, years }: { projectId: string; years: YearFilter }) {
  const q0 = useReceipts(projectId, true);
  const phone = useLayoutMode() === 'phone';
  const q = { ...q0, data: q0.data?.filter((r) => inYearLoose(r.date, years)) ?? [] };
  if (q0.isPending) return <Card><LoadingState /></Card>;
  if (q0.isError) return <Card><ErrorState error={q0.error} onRetry={() => void q0.refetch()} /></Card>;
  if (q.data.length === 0) return <Card><EmptyState icon="attach_money" title="Chưa thu tiền lần nào" /></Card>;
  const total = q.data.reduce((s, r) => s + r.amount, 0);
  if (phone) return (
    <MiniList items={q.data.map((r) => ({
      key: r.id, title: <span className="num">{formatDate(r.date)}</span>,
      sub: [RECEIPT_KIND[r.kind] ?? r.kind, r.note].filter(Boolean).join(' · '),
      trail: <AttachmentsButton target={{ bucket: 'documents', table: 'receipts', id: r.id }} paths={r.attachment_paths} canEdit={false} label="Ảnh / tệp phiếu thu" />,
      value: formatMoney(r.amount),
    }))} footer={{ label: `Tổng ${q.data.length} lần thu`, value: formatMoney(total) }} />
  );
  return (
    <Card>
      <CardHeader title="Thu tiền" sub={`${q.data.length} lần · ${formatMoney(total)} đ`} />
      <div className="tbl">
        <table>
          <thead><tr><th>Ngày</th><th>Loại thu</th><th>Nội dung</th><th className="!text-right">Số tiền</th></tr></thead>
          <tbody>
            {q.data.map((r) => (
              <tr key={r.id}>
                <td className="num">{formatDate(r.date)}</td><td><Pill tone={r.kind === 'advance' ? 'warn' : r.kind === 'settlement' ? 'accent' : 'good'}>{RECEIPT_KIND[r.kind] ?? r.kind}</Pill></td>
                <td className="text-muted">{r.note}</td><td className="text-right whitespace-nowrap"><AttachmentsButton target={{ bucket: 'documents', table: 'receipts', id: r.id }} paths={r.attachment_paths} canEdit={false} label="Ảnh / tệp phiếu thu" /><Money value={r.amount} /></td>
              </tr>
            ))}
          </tbody>
          <tfoot><tr className="font-bold [&>td]:border-t [&>td]:border-line [&>td]:bg-surface-2"><td colSpan={3}>Tổng {q.data.length} lần thu</td><td className="num text-right">{formatMoney(total)}</td></tr></tfoot>
        </table>
      </div>
    </Card>
  );
}
