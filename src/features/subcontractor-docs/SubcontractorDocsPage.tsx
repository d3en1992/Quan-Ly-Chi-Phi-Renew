// Quyết Toán › THẦU PHỤ: bảng quyết toán cuối năm cho từng thầu phụ, dựa vào hợp đồng thầu phụ + phiếu chi. Chỉ đọc, không ghi kho.
// ?tp=<id> mở tờ của 1 người. Năm lấy theo ô chọn năm chung của app.
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAccess } from '@/app/auth';
import { useLayoutMode } from '@/app/useLayoutMode';
import { useYears } from '@/app/year';
import { Button, Icon } from '@/components/ui/button';
import { KpiStrip, MobileCard, MobileRow, SearchBox } from '@/components/ui/data';
import { Checkbox } from '@/components/ui/input';
import { Card, CardHeader, EmptyState, ErrorState, LoadingState, Note, Pill } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { periodOf, subcontractorSettlement, sumOf, toYearFilter, type SubSettlement } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';
import { hasLevel } from '@/lib/permissions';
import { usePayData, type PayData } from '@/features/payments/api';
import { matchesSearch, todayIso } from '@/features/reports/shared';
import { printDoc } from '@/features/settlement-docs/Paper';
import { defaultDone, useDoneMarks } from './done-marks';
import { periodTitle, subDocFileName, toSubDoc, type SubDoc } from './model';
import { mergeSamePerson } from './same-person';
import { SubPaper, SubPrintCopies } from './SubPaper';

type Row = { id: string; name: string; merged: string[]; s: SubSettlement; doc: SubDoc };

const remainCell = (n: number) => (n < 0 ? <Pill tone="warn">Ứng dư {formatMoney(-n)}</Pill> : n > 0 ? <b className="num">{formatMoney(n)}</b> : <span className="num">0</span>);

/** Việc cần xem lại trước khi đưa tờ cho thợ */
function warningsOf(s: SubSettlement, data: PayData): string[] {
  const out: string[] = [];
  for (const g of s.noContract.groups) out.push(`${data.projectName(g.projectId)}: ứng ${formatMoney(g.total)} mà chưa có hợp đồng, chưa trừ vào phần còn phải trả.`);
  for (const p of s.done.projects) if (p.remaining < 0) out.push(`${data.projectName(p.projectId)}: ứng nhiều hơn tiền công ${formatMoney(-p.remaining)}, đang trừ qua công trình khác. Xem có thiếu hợp đồng phát sinh không.`);
  for (const c of s.contracts) if (c.overpaidBefore) out.push(`${data.projectName(c.projectId)}: năm trước trả dư ${formatMoney(c.overpaidBefore)}, chưa trừ vào bảng này.`);
  return out;
}

function Detail({ row, data, mark }: { row: Row; data: PayData; mark: (id: string, done: boolean) => void }) {
  const warnings = warningsOf(row.s, data);
  return (
    <>
      {row.merged.length ? <Note><span data-testid="tp-merged">Đã tính gộp với tên <b>{row.merged.join(', ')}</b> (cùng một người). Danh bạ vẫn để hai tên.</span></Note> : null}
      {warnings.length ? <Note icon="warning"><b>Xem lại trước khi đưa cho thợ:</b><ul className="list-disc pl-5" data-testid="tp-warnings">{warnings.map((w) => <li key={w}>{w}</li>)}</ul></Note> : null}
      {row.s.contracts.length ? (
        <Card>
          <CardHeader title="Hợp đồng đã xong" sub="Bỏ tích thì hợp đồng đó tách riêng, cả tiền công lẫn tiền ứng, không vào phần còn phải trả" />
          <div className="grid gap-2 p-3" data-testid="tp-contracts">
            {row.s.contracts.map((c) => (
              <Checkbox key={c.id} checked={c.done} onChange={(v) => mark(c.id, v)} label={
                <>{data.projectName(c.projectId)} · {c.description || 'Hợp đồng'} <span className="text-muted">({formatDate(c.date)}{c.carried ? ', năm trước chuyển sang' : ''}) · {formatMoney(c.work)}, đã ứng {formatMoney(c.paid)}</span></>
              } />
            ))}
          </div>
        </Card>
      ) : null}
      <div className="overflow-x-auto rounded-[var(--r)] border border-line bg-surface-2 p-3 sm:p-6"><div className="mx-auto w-[210mm] [&_.qt-page]:mb-4 [&_.qt-page]:shadow-card"><SubPaper doc={row.doc} /></div></div>
    </>
  );
}

export function SubcontractorDocsPage() {
  const phone = useLayoutMode() === 'phone';
  const access = useAccess();
  const toast = useToast();
  const { years } = useYears();
  const period = useMemo(() => periodOf(toYearFilter(years)), [years]);
  const query = usePayData();
  const data = query.data;
  const [marks, mark] = useDoneMarks();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState('');
  /** Người bị bỏ tích; mặc định chọn hết */
  const [off, setOff] = useState<ReadonlySet<string>>(new Set());
  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const status = new Map(data.projects.map((p) => [p.id, p.status]));
    const { people, personId } = mergeSamePerson(data.subcontractors);
    const contracts = data.subcontracts.map((h) => ({ ...h, subcontractor_id: personId(h.subcontractor_id)! }));
    const payments = data.payments.map((p) => ({ ...p, subcontractor_id: personId(p.subcontractor_id) }));
    return people.flatMap((t) => {
      const s = subcontractorSettlement(t.id, contracts, payments, period, (h) => marks[h.id] ?? defaultDone(status.get(h.project_id)));
      return s ? [{ id: t.id, name: t.name, merged: t.merged, s, doc: toSubDoc(s, { name: t.name, projectName: data.projectName, period, today: todayIso() }) }] : [];
    });
  }, [data, period, marks]);

  if (!hasLevel(access.permissions, 'payments', 'view')) return <Card><EmptyState icon="lock" title="Cần quyền xem Phiếu chi">Bảng này trừ tiền đã ứng theo phiếu chi, không xem được phiếu chi thì số còn lại sẽ sai.</EmptyState></Card>;
  if (query.isPending) return <Card><LoadingState label="Đang tải hợp đồng, tiền ứng thầu phụ…" /></Card>;
  if (query.isError || !data) return <Card><ErrorState error={query.error} onRetry={() => void query.refetch()} /></Card>;

  const open = rows.find((r) => r.id === params.get('tp'));
  const shown = rows.filter((r) => matchesSearch(q, r.name, ...r.merged));
  const picked = open ? [open] : shown.filter((r) => !off.has(r.id));
  const fileName = subDocFileName(picked.map((r) => r.name), period);
  const toggle = (id: string, on: boolean) => setOff((old) => { const next = new Set(old); if (on) next.delete(id); else next.add(id); return next; });
  const excel = async () => {
    try { const { downloadSubDocExcel } = await import('./export-excel'); await downloadSubDocExcel(picked.map((r) => r.doc), fileName); toast(`Đã tải ${fileName}.xlsx`); }
    catch (e) { toast(`Chưa xuất được Excel: ${(e as Error).message}`, 'error'); }
  };
  const buttons = (
    <>
      <Button data-testid="tp-excel" disabled={!picked.length} onClick={() => void excel()}><Icon name="download" />Excel{open ? '' : ` (${picked.length} người)`}</Button>
      <Button data-testid="tp-print" disabled={!picked.length} onClick={() => printDoc(fileName)}><Icon name="print" />In / PDF{open ? '' : ` (${picked.length} người)`}</Button>
    </>
  );
  const flag = (r: Row) => { const n = warningsOf(r.s, data).length; return n ? <Pill tone="warn">{n} chỗ cần xem</Pill> : null; };

  return (
    <>
      <SubPrintCopies docs={picked.map((r) => r.doc)} />
      {open ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => setParams({})}><Icon name="arrow_back" />Danh sách</Button>
            <b className="order-last basis-full text-base sm:order-none sm:min-w-0 sm:flex-1 sm:basis-0 sm:truncate">{open.name}</b>
            {buttons}
          </div>
          <Detail row={open} data={data} mark={mark} />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2"><SearchBox value={q} onChange={setQ} placeholder="Tìm thầu phụ…" /><span className="flex-1" />{buttons}</div>
          <KpiStrip items={[
            { label: 'Tiền công đã xong', value: formatMoney(sumOf(picked, (r) => r.s.done.work)), sub: `${picked.length} thầu phụ · ${periodTitle(period).toLocaleLowerCase('vi')}` },
            { label: 'Đã ứng', value: formatMoney(sumOf(picked, (r) => r.s.done.paid)) },
            { label: 'Còn phải trả', value: formatMoney(sumOf(picked, (r) => Math.max(0, r.s.remaining))), tone: 'neg' },
          ]} />
          <Card>
            {!shown.length ? <EmptyState icon="engineering" title="Không có thầu phụ nào trong năm đang chọn" /> : phone ? (
              <div className="grid gap-2 p-2">
                {shown.map((r) => (
                  <div key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-2">
                    <input type="checkbox" className="size-5 accent-[var(--accent)]" aria-label={`Chọn ${r.name}`} checked={!off.has(r.id)} onChange={(e) => toggle(r.id, e.target.checked)} />
                    <MobileCard onClick={() => setParams({ tp: r.id })}>
                      <MobileRow><b className="truncate">{r.name}</b>{remainCell(r.s.remaining)}</MobileRow>
                      <MobileRow meta><span>Công {formatMoney(r.s.done.work)}</span><span>Ứng {formatMoney(r.s.done.paid)}</span></MobileRow>
                      {r.s.open.projects.length ? <MobileRow meta><span>Đang làm {formatMoney(r.s.open.work)}</span><span>Ứng {formatMoney(r.s.open.paid)}</span></MobileRow> : null}
                      {warningsOf(r.s, data).length ? <div>{flag(r)}</div> : null}
                    </MobileCard>
                  </div>
                ))}
              </div>
            ) : (
              <div className="tbl">
                <table data-testid="tp-table">
                  <thead><tr>
                    <th style={{ width: 40 }}><input type="checkbox" className="size-4 accent-[var(--accent)]" aria-label="Chọn tất cả" checked={shown.every((r) => !off.has(r.id))} onChange={(e) => setOff(e.target.checked ? new Set() : new Set(shown.map((r) => r.id)))} /></th>
                    <th>Thầu phụ</th><th className="!text-right">Tiền công đã xong</th><th className="!text-right">Đã ứng</th><th className="!text-right">Còn phải trả</th><th className="!text-right">Đang làm</th><th className="!text-right">Đã ứng (đang làm)</th><th />
                  </tr></thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.id} className="cursor-pointer" tabIndex={0} onClick={() => setParams({ tp: r.id })} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) setParams({ tp: r.id }); }}>
                        <td onClick={(e) => e.stopPropagation()}><input type="checkbox" className="size-4 accent-[var(--accent)]" aria-label={`Chọn ${r.name}`} checked={!off.has(r.id)} onChange={(e) => toggle(r.id, e.target.checked)} /></td>
                        <td className="whitespace-nowrap"><b className="font-semibold">{r.name}</b></td>
                        <td className="num text-right">{formatMoney(r.s.done.work)}</td>
                        <td className="num text-right">{formatMoney(r.s.done.paid)}</td>
                        <td className="whitespace-nowrap text-right">{remainCell(r.s.remaining)}</td>
                        <td className="num text-right text-muted">{r.s.open.work ? formatMoney(r.s.open.work) : '—'}</td>
                        <td className="num text-right text-muted">{r.s.open.paid ? formatMoney(r.s.open.paid) : '—'}</td>
                        <td className="whitespace-nowrap">{flag(r)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          <Note>Bấm vào tên để xem tờ quyết toán và tích hợp đồng nào đã xong. Mặc định, công trình <b>Hoàn thành</b> hoặc <b>Đã quyết toán</b> là đã xong. Dấu tích nhớ trên máy này. Không tính tiền chấm công.</Note>
        </>
      )}
    </>
  );
}
