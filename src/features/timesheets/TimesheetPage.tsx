// Tab CHẤM CÔNG (PAGES.chamcong / MP.cc của mẫu): SỔ CHẤM CÔNG · TỔNG LƯƠNG & LỊCH SỬ · TẠM ỨNG LƯƠNG.
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { useSearchIntent } from '@/app/search-intent';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { ConfirmDialog } from '@/components/ui/confirm';
import { Card, ErrorState, LoadingState, PageHead, PageHeadSlot, SubTabs } from '@/components/ui/misc';
import { buildPayrollIndex, toYearFilter, weekStartOf } from '@/lib/calc';
import { hasLevel } from '@/lib/permissions';
import { todayIso } from '@/features/reports/shared';
import { useYears } from '@/app/year';
import { useProjectIdsInYear } from '@/features/reports/api';
import { useTimesheetData } from './api';
import { AdvancesTab } from './AdvancesTab';
import { PayrollTab } from './PayrollTab';
import { WeekSheet } from './WeekSheet';

type Tab = 'sheet' | 'payroll' | 'advances';
const TABS: { key: Tab; label: string; short: string }[] = [{ key: 'sheet', label: 'SỔ CHẤM CÔNG', short: 'SỔ CHẤM CÔNG' }, { key: 'payroll', label: 'TỔNG LƯƠNG & LỊCH SỬ', short: 'TỔNG LƯƠNG' }, { key: 'advances', label: 'TẠM ỨNG LƯƠNG', short: 'TẠM ỨNG' }];
const PROJECT_KEY = 'qlcp-cc-project';

export function TimesheetPage() {
  const phone = useLayoutMode() === 'phone';
  const access = useAccess();
  const canAdd = hasLevel(access.permissions, 'timesheets', 'add');
  const { years: yearSel, label } = useYears();
  const years = useMemo(() => toYearFilter(yearSel), [yearSel]);
  const yearLabel = yearSel === 'all' ? 'Tất cả năm' : `Năm ${label}`;
  const query = useTimesheetData();
  const [tab, setTab] = useState<Tab>('sheet');
  const [head, setHead] = useState<HTMLElement | null>(null);
  const [pendingTab, setPendingTab] = useState<Tab | null>(null);
  const [weekStart, setWeekStart] = useState(() => weekStartOf(todayIso()));
  const [projectPick, setProjectPick] = useState<string>(() => { try { return localStorage.getItem(PROJECT_KEY) ?? ''; } catch { return ''; } });
  const dirtyRef = useRef(false);
  // Ô tìm chung → mở đúng sổ chấm công (công trình + tuần)
  useSearchIntent((i) => {
    if (i.params?.project) setProject(i.params.project);
    if (i.params?.week) setWeekStart(weekStartOf(i.params.week));
    if (i.params?.project || i.params?.week) setTab('sheet');
  });
  const data = query.data;
  const ix = useMemo(() => (data ? buildPayrollIndex(data.weeks, data.lines, data.advances) : null), [data]);

  // Công trình mặc định: lần chọn trước (nếu còn), không thì công trình đầu danh sách
  const yearIds = useProjectIdsInYear();
  const projectId = data && (data.projects.some((p) => p.id === projectPick) ? projectPick
    : (data.projectOptions.find((p) => !yearIds || yearIds.has(p.id)) ?? data.projectOptions[0])?.id) || '';
  const setProject = (id: string) => { setProjectPick(id); try { localStorage.setItem(PROJECT_KEY, id); } catch { /* bỏ qua */ } };
  const changeTab = (t: Tab) => { if (tab === 'sheet' && t !== 'sheet' && dirtyRef.current) setPendingTab(t); else setTab(t); };
  const tabs = <SubTabs tabs={TABS} value={tab} onChange={changeTab} />;
  // Máy tính, máy tính bảng: tên trang + nút của tab đang mở nằm cùng hàng, dải tab ngay dưới (như TabbedPage)
  const frame = (body: ReactNode) => (
    <PageHeadSlot.Provider value={phone ? null : { el: head }}>
      {phone ? null : <PageHead title="Chấm công"><div ref={setHead} className="flex flex-wrap items-center gap-2 empty:hidden" data-testid="page-actions" /></PageHead>}
      {tabs}
      {body}
    </PageHeadSlot.Provider>
  );

  if (query.isPending) return frame(<Card><LoadingState label="Đang tải chấm công…" /></Card>);
  if (query.isError || !data || !ix) return frame(<Card><ErrorState error={query.error ?? 'Không tải được chấm công'} onRetry={() => void query.refetch()} /></Card>);

  const confirmTab = (
    <ConfirmDialog open={!!pendingTab} onOpenChange={(o) => { if (!o) setPendingTab(null); }} title="Bỏ thay đổi chưa lưu?" danger confirmLabel="Bỏ thay đổi"
      message="Sổ chấm công còn thay đổi chưa lưu. Chuyển tab sẽ mất các thay đổi đó." onConfirm={() => { const t = pendingTab; setPendingTab(null); dirtyRef.current = false; if (t) setTab(t); }} />
  );

  return frame(
    <>
      {tab === 'sheet' ? (
        <WeekSheet data={data} ix={ix} weekStart={weekStart} projectId={projectId} canAdd={canAdd} phone={phone} dirtyRef={dirtyRef}
          onNavigate={(n) => { if (n.weekStart) setWeekStart(n.weekStart); if (n.projectId) setProject(n.projectId); }} />
      ) : tab === 'payroll' ? (
        <PayrollTab data={data} ix={ix} years={years} yearLabel={yearLabel} phone={phone}
          onOpenWeek={(w, p) => { setWeekStart(w); setProject(p); setTab('sheet'); }} />
      ) : (
        <AdvancesTab data={data} ix={ix} years={years} yearLabel={yearLabel} phone={phone} canAdd={canAdd} />
      )}
      {confirmTab}
    </>,
  );
}
