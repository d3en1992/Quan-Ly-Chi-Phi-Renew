// TỔNG LƯƠNG & LỊCH SỬ (PAGES.chamcong sub 1): tổng lương tuần theo công nhân (mọi công trình), tick để cộng nhanh,
// xuất CSV, phiếu lương Zalo cho người đã tick; lịch sử tuần, bấm để mở lại tuần trong Sổ chấm công.
import { useMemo, useState } from 'react';
import { Button, Icon } from '@/components/ui/button';
import { FilterBar, KpiStrip, FilterSelect, MobileCard, MobileRow, Money, Pager, PhoneFilters, PhoneKpis, usePaged } from '@/components/ui/data';
import { Card, CardHeader, EmptyState, PageHeader } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { MobileList, PhoneAction } from '@/components/ui/phone';
import {
  inYear, payslipData, payslipsText, sumNetPay, weekEnd, weekHistory, weekLabel, weekRangeLabel, weeklyPayroll,
  type PayrollIndex, type PayrollRow, type YearFilter,
} from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import type { TimesheetData } from './api';
import { cDay, PayslipSheet, RoleTag } from './shared';
import { workedPairs } from './sheet-model';


type Props = {
  data: TimesheetData; ix: PayrollIndex; years: YearFilter; yearLabel: string; phone: boolean;
  onOpenWeek: (weekStart: string, projectId: string) => void;
};

export function PayrollTab({ data, ix, years, yearLabel, phone, onOpenWeek }: Props) {
  const toast = useToast();
  const [weekPick, setWeek] = useState('');
  const [projectPick, setProject] = useState('');
  // Hai ô lọc theo nhau: chọn tuần thì chỉ còn công trình có người làm tuần đó, và ngược lại. Đổi năm mà lựa chọn cũ không còn thì coi như "Tất cả".
  const pairs = useMemo(() => workedPairs(data.weeks, data.lines).filter((p) => inYear(p.week, years)), [data.weeks, data.lines, years]);
  const week = pairs.some((p) => p.week === weekPick) ? weekPick : '';
  const project = pairs.some((p) => p.projectId === projectPick && (!week || p.week === week)) ? projectPick : '';
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [slip, setSlip] = useState<string | null>(null);

  const weekOpts = useMemo(() => {
    const s = [...new Set(pairs.filter((p) => !project || p.projectId === project).map((p) => p.week))].sort().reverse();
    return s.map((w) => ({ value: w, label: weekRangeLabel(w) }));
  }, [pairs, project]);
  const projOpts = useMemo(() => {
    const ids = new Set(pairs.filter((p) => !week || p.week === week).map((p) => p.projectId));
    return data.projects.filter((p) => ids.has(p.id)).sort((a, b) => a.name.localeCompare(b.name, 'vi')).map((p) => ({ value: p.id, label: p.name }));
  }, [pairs, data.projects, week]);

  const rows = useMemo(() => {
    const all = weeklyPayroll(ix, { years, weekStart: week || null, projectId: project || null });
    return all
      .sort((a, b) => data.workerName(a.workerId).localeCompare(data.workerName(b.workerId), 'vi'));
  }, [ix, years, week, project, data]);
  const history = useMemo(() => weekHistory(data.weeks, data.lines, data.advances, years, project || null).filter((h) => !week || h.weekStart === week), [data, years, project, week]);
  const hp = usePaged(history, 15, `${week}|${project}|${years.join(',')}`);

  const sel = rows.filter((r) => ticked.has(r.key));
  const toggle = (k: string) => setTicked((s) => { const n = new Set(s); if (n.has(k)) n.delete(k); else n.add(k); return n; });
  const names = (r: PayrollRow) => r.projectIds.map((id) => data.projectName(id));

  const slipFor = (weekStart: string, workerIds: string[]) => {
    const to = weekEnd(weekStart);
    setSlip(payslipsText([...new Set(workerIds)].map((id) => ({ slip: payslipData(ix, id, weekStart, to), workerName: data.workerName(id) })), data.projectName));
  };
  const slipTicked = () => {
    if (!week) { toast('Chọn 1 tuần ở ô lọc Tuần trước — phiếu lương tính theo từng tuần', 'error'); return; }
    if (!sel.length) { toast('Tick chọn ít nhất 1 người trong bảng Tổng lương tuần', 'error'); return; }
    slipFor(week, sel.map((r) => r.workerId));
  };
  const slipWeek = (weekStart: string, projectId: string) => {
    const wk = data.weeks.find((w) => w.week_start === weekStart && w.project_id === projectId);
    const ids = data.lines.filter((l) => l.week_id === wk?.id).sort((a, b) => a.position - b.position).map((l) => l.worker_id);
    slipFor(weekStart, ids);
  };

  const grand = rows.reduce((s, r) => s + r.wageWithAllowance, 0);
  const weekSel = <FilterSelect label="Tuần" value={week} onChange={(v) => { setWeek(v); setTicked(new Set()); }} options={weekOpts} allLabel={`Tất cả tuần (${yearLabel})`} />;
  const projSel = <FilterSelect label="Công trình" value={project} onChange={setProject} options={projOpts} />;
  const filters = phone ? (
    <>
      <PhoneFilters active={[week, project].filter(Boolean).length} onClear={() => { setWeek(''); setProject(''); setTicked(new Set()); }}>{weekSel}{projSel}</PhoneFilters>
      <PhoneKpis items={[
        { label: 'Tổng công', value: (Math.round(rows.reduce((s, r) => s + r.dayUnits, 0) * 100) / 100).toLocaleString('vi-VN'), sub: `${rows.length} công nhân` },
        { label: week ? 'Thực lãnh' : 'Tổng lương', value: formatMoney(week ? sumNetPay(rows) : grand), sub: week ? weekLabel(week) : yearLabel, tone: week ? 'pos' : '' },
      ]} />
      {sel.length ? (
        <PhoneAction note={<>{sel.length} người: <b className="num font-semibold text-fg">{formatMoney(week ? sumNetPay(sel) : sel.reduce((s, r) => s + r.wageWithAllowance, 0))}</b></>}>
          <Button variant="primary" onClick={slipTicked}><Icon name="chat" />Phiếu lương Zalo</Button>
        </PhoneAction>
      ) : null}
    </>
  ) : (
    <>
      <PageHeader title="Chấm công" actions={<Button onClick={slipTicked}><Icon name="chat" />Phiếu lương Zalo{sel.length ? ` (${sel.length})` : ''}</Button>} />
      <FilterBar>{weekSel}{projSel}</FilterBar>
      <KpiStrip items={[
        { label: 'Tổng công', value: (Math.round(rows.reduce((s, r) => s + r.dayUnits, 0) * 100) / 100).toLocaleString('vi-VN'), sub: `${rows.length} công nhân` },
        { label: 'Tổng lương', value: formatMoney(grand), sub: week ? weekLabel(week) : yearLabel },
        week ? { label: 'Thực lãnh', value: formatMoney(sumNetPay(rows)), tone: 'pos' } : null,
        sel.length ? { label: `Đang chọn ${sel.length} người`, value: formatMoney(week ? sumNetPay(sel) : sel.reduce((s, r) => s + r.wageWithAllowance, 0)) } : null,
      ]} />
    </>
  );

  const tltBody = rows.length === 0 ? <EmptyState icon="payments" title="Chưa có dữ liệu chấm công">Đổi tuần, công trình hoặc năm trên thanh trên.</EmptyState> : phone ? (
    <MobileList bare>
      {rows.map((r) => (
        <MobileCard key={r.key} onClick={() => toggle(r.key)}>
          <MobileRow>
            <span className="flex min-w-0 items-center gap-2"><input type="checkbox" readOnly checked={ticked.has(r.key)} aria-label={`Chọn ${data.workerName(r.workerId)}`} className="size-[22px] shrink-0 accent-[var(--accent)]" /><b className="truncate font-semibold">{data.workerName(r.workerId)}</b><RoleTag role={data.workerById.get(r.workerId)?.role ?? r.role} /></span>
            <b className="num">{formatMoney(week ? r.netPay : r.wageWithAllowance)}</b>
          </MobileRow>
          <MobileRow meta><span>{cDay(r.dayUnits)} công · TB {formatMoney(r.avgDaily)}/ngày</span>{week && r.deduction ? <span>trừ {formatMoney(r.deduction)}</span> : null}</MobileRow>
          <MobileRow meta><span className="truncate">{names(r).join(' · ')}</span></MobileRow>
        </MobileCard>
      ))}
    </MobileList>
  ) : (
    <div className="tbl tbl-tight">
      <table data-testid="tlt-table">
        <thead>
          <tr>
            <th className="w-8" /><th>Công nhân</th><th className="!text-center">Loại</th><th className="!text-right">Tổng công</th><th className="!text-right">Tổng lương</th><th className="!text-right">Lương ngày</th>
            {week ? <><th className="!text-right">Trừ nợ</th><th className="!text-right">Thực lãnh</th></> : null}<th>Công trình</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="cursor-pointer" onClick={() => toggle(r.key)}>
              <td><input type="checkbox" readOnly checked={ticked.has(r.key)} aria-label={`Chọn ${data.workerName(r.workerId)}`} className="size-[18px] align-middle accent-[var(--accent)]" /></td>
              <td className="cap" title={data.workerName(r.workerId)}><b className="font-semibold">{data.workerName(r.workerId)}</b></td>
              <td className="text-center"><RoleTag role={data.workerById.get(r.workerId)?.role ?? r.role} /></td>
              <td className="num text-right">{cDay(r.dayUnits)}</td>
              <td className="text-right"><Money value={r.wageWithAllowance} /></td>
              <td className="text-right"><Money value={r.avgDaily} /></td>
              {week ? <><td className="text-right">{r.deduction ? <span className="num">−{formatMoney(r.deduction)}</span> : <span className="text-faint">—</span>}</td><td className="text-right"><b><Money value={r.netPay} /></b></td></> : null}
              <td className="w-full max-w-0 text-muted" title={names(r).join(', ')}><span className="flex items-center gap-1"><span className="min-w-0 truncate">{names(r)[0] ?? '—'}</span>{r.projectIds.length > 1 ? <small className="shrink-0 rounded bg-surface-2 px-1">+{r.projectIds.length - 1}</small> : null}</span></td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-bold [&>td]:bg-surface-2">
            <td colSpan={4}>{rows.length} công nhân{sel.length ? ` · đã chọn ${sel.length} người` : ''}</td>
            <td className="num text-right" data-testid="tlt-total">{formatMoney(grand)}</td><td />
            {week ? <><td /><td className="num text-right" data-testid="tlt-selected">{sel.length ? formatMoney(sumNetPay(sel)) : formatMoney(sumNetPay(rows))}</td></> : null}<td />
          </tr>
        </tfoot>
      </table>
    </div>
  );

  const histBody = history.length === 0 ? <EmptyState icon="history" title="Chưa có tuần nào" /> : phone ? (
    <MobileList bare>
      {hp.slice.map((h) => (
        <MobileCard key={h.weekId} onClick={() => onOpenWeek(h.weekStart, h.projectId)}>
          <MobileRow><b className="num">{weekLabel(h.weekStart)}</b><b className="num">{formatMoney(h.netPay)}</b></MobileRow>
          <MobileRow meta><span className="truncate">{data.projectName(h.projectId)}</span><span className="shrink-0">{h.workers} thợ · {cDay(h.dayUnits)} công</span></MobileRow>
        </MobileCard>
      ))}
    </MobileList>
  ) : (
    <div className="tbl tbl-tight">
      <table data-testid="cc-history">
        <thead><tr><th>Tuần</th><th>Công trình</th><th className="!text-right">Thợ</th><th className="!text-right">Công</th><th className="!text-right">Thực lãnh</th><th className="w-[1%]" /></tr></thead>
        <tbody>
          {hp.slice.map((h) => (
            <tr key={h.weekId} className="cursor-pointer" tabIndex={0} onClick={() => onOpenWeek(h.weekStart, h.projectId)} onKeyDown={(e) => { if (e.key === 'Enter') onOpenWeek(h.weekStart, h.projectId); }}>
              <td className="num whitespace-nowrap">{weekLabel(h.weekStart)}</td>
              <td className="w-full min-w-[90px] max-w-0 truncate" title={data.projectName(h.projectId)}>{data.projectName(h.projectId)}</td>
              <td className="num text-right">{h.workers}</td>
              <td className="num text-right">{cDay(h.dayUnits)}</td>
              <td className="text-right"><Money value={h.netPay} /></td>
              <td className="!pr-2 !pl-0"><Button size="icon" variant="ghost" aria-label="Phiếu lương" onClick={(e) => { e.stopPropagation(); slipWeek(h.weekStart, h.projectId); }}><Icon name="chat" /></Button></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      {filters}
      <div className="grid items-start gap-3 min-[1344px]:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title={phone ? 'Theo công nhân' : 'Tổng lương'} sub="tích để cộng nhanh"  />
          {tltBody}
        </Card>
        <Card>
          <CardHeader title="Tuần đã chấm" sub="bấm để mở lại tuần" />
          {histBody}
          {history.length > 15 ? <div className="border-t border-line-soft px-3 py-2"><Pager {...hp} /></div> : null}
        </Card>
      </div>
      <PayslipSheet text={slip} title="Phiếu lương" onClose={() => setSlip(null)} />
    </>
  );
}
