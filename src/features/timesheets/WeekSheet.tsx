// SỔ CHẤM CÔNG (PAGES.chamcong sub 0 + MP.cc của mẫu): tuần CN → T7, chọn công trình, bảng công nhân,
// Copy / Dán tuần, Phiếu lương Zalo (chỉ máy tính), Lưu tuần (mỗi công trình mỗi tuần 1 bản ghi). Điện thoại: mỗi thợ một thẻ.
import { flushSync } from 'react-dom';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button, Icon } from '@/components/ui/button';
import { Combo } from '@/components/ui/combo';
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from '@/components/ui/dropdown';
import { MobileList, PhoneAction, PhoneHeaderActions } from '@/components/ui/phone';
import { ConfirmDialog } from '@/components/ui/confirm';
import { FilterBar, FilterSelect, KpiStrip, Money, PhoneKpis } from '@/components/ui/data';
import { Input, MoneyInput } from '@/components/ui/input';
import { Card, EmptyState, Note, PageHeader, KeyHelp } from '@/components/ui/misc';
import { useToast } from '@/components/ui/toast';
import { calcSheetRow, cycleDayUnit, isOddUnit, payslipData, payslipsText, sheetTotals, shiftWeek, weekEnd, weekRangeLabel, weekStartOf, type PayrollIndex } from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import { cn } from '@/lib/utils';
import { findByName } from '@/features/expenses/logic';
import { AttachReceiptButton, ReceiptPhotoButton } from '@/features/scan/ReceiptPhoto';
import { useCreateWorker, useDeleteWeek, useSaveWeek, useSetWeekImage, type TimesheetData } from './api';
import { useProjectIdsInYear } from '@/features/reports/api';
import { blankRow, checkSheet, copyRows, pasteRows, rowsFromWeek, sameRows, toCalcRow, type DraftRow } from './sheet-model';
import { cDay, DAY_LABELS, DayCell, dayText, PayslipSheet, PhoneDayInput, RoleTag } from './shared';

const CLIP_KEY = 'qlcp-cc-clipboard';
function loadClip(): DraftRow[] | null {
  try { const raw = localStorage.getItem(CLIP_KEY); return raw ? (JSON.parse(raw) as DraftRow[]) : null; } catch { return null; }
}
/** Nhớ trong máy: có hiện 3 cột Phụ cấp, HĐ mua lẻ, Nội dung không (mặc định ẩn — GĐ99) */
const EXTRAS_KEY = 'qlcp-cc-extras';
function loadExtras(): boolean {
  try { return localStorage.getItem(EXTRAS_KEY) === '1'; } catch { return false; }
}

/** Khoản của dòng đang bị ẩn (cột tắt) hoặc không còn cột (Trừ nợ cũ) — để hiện dấu nhỏ ở Thực lãnh */
function hiddenParts(r: DraftRow, extrasShown: boolean): string[] {
  const out: string[] = [];
  if (!extrasShown) {
    if (r.allowance) out.push(`Phụ cấp ${formatMoney(r.allowance)}`);
    if (r.retail) out.push(`HĐ mua lẻ ${formatMoney(r.retail)}`);
    if (r.note.trim()) out.push(`Nội dung: ${r.note.trim()}`);
  }
  if (r.deduction) out.push(`Trừ nợ ${formatMoney(r.deduction)} (ghi ở Tạm ứng lương)`);
  return out;
}

type Props = {
  data: TimesheetData;
  ix: PayrollIndex;
  weekStart: string;
  projectId: string;
  /** Đổi tuần / công trình (đã hỏi xác nhận nếu còn thay đổi chưa lưu) */
  onNavigate: (next: { weekStart?: string; projectId?: string }) => void;
  canAdd: boolean;
  phone: boolean;
  dirtyRef: { current: boolean };
};

export function WeekSheet({ data, ix, weekStart, projectId, onNavigate, canAdd, phone, dirtyRef }: Props) {
  const toast = useToast();
  const save = useSaveWeek();
  const del = useDeleteWeek();
  const createWorker = useCreateWorker();
  const week = useMemo(() => data.weeks.find((w) => w.project_id === projectId && w.week_start === weekStart) ?? null, [data.weeks, projectId, weekStart]);
  const saved = useMemo(() => rowsFromWeek(week, data.lines, data.advances, data.workerName, (id) => data.workerById.get(id)?.role), [week, data.lines, data.advances, data.workerName, data.workerById]);
  const [rows, setRows] = useState<DraftRow[]>(saved);
  const [bad, setBad] = useState<string[]>([]);
  const [clip, setClip] = useState<DraftRow[] | null>(loadClip);
  const [pending, setPending] = useState<{ weekStart?: string; projectId?: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [slip, setSlip] = useState<string | null>(null);
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [extras, setExtras] = useState<boolean>(loadExtras);
  const [phoneExtras, setPhoneExtras] = useState<string | null>(null);
  const toggleExtras = () => setExtras((v) => { try { localStorage.setItem(EXTRAS_KEY, v ? '0' : '1'); } catch { /* bỏ qua */ } return !v; });
  /** Điện thoại: ô đang có công lẻ (1,3 · 0,75) → mở ô gõ số của ngày đó, không nhảy về ½ làm mất số. flushSync để bàn phím bật ngay trong cú chạm. */
  const typeDay = (key: string, day: number) => {
    flushSync(() => setOpenRow(key));
    const el = document.querySelector<HTMLInputElement>(`[data-row="${CSS.escape(key)}"] [data-day-input="${day}"]`);
    el?.focus();
    el?.select();
  };
  const focusKey = useRef<string | null>(null);

  // Nạp lại bảng khi đổi tuần / công trình hoặc sau khi lưu (updated_at đổi); tải lại dữ liệu y nguyên thì giữ bảng đang sửa.
  // Máy khác vừa lưu CÙNG tuần này trong lúc mình đang sửa dở (dữ liệu tự làm mới) → giữ bảng đang sửa, báo cho người dùng.
  // Khóa KHÔNG gồm mã tuần: tuần mới đang gõ mà máy khác lưu trước thì mã từ trống thành có, vẫn là cùng một bảng (H-11)
  const sheetKey = `${weekStart}|${projectId}`;
  const loadKey = `${sheetKey}|${week?.id ?? ''}|${week?.updated_at ?? ''}`;
  const lastSheet = useRef(sheetKey);
  const [otherSaved, setOtherSaved] = useState(false);
  useEffect(() => {
    const sameSheet = lastSheet.current === sheetKey;
    lastSheet.current = sheetKey;
    // Mình vừa lưu xong thì bảng đang có = dữ liệu mới → nạp bình thường; khác nhau mới là người khác lưu chen vào
    if (sameSheet && dirtyRef.current && !sameRows(rows, saved)) { setOtherSaved(true); return; }
    setRows(saved); setBad([]); setOtherSaved(false);
  }, [loadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = !sameRows(rows, saved);
  useEffect(() => { dirtyRef.current = dirty; }, [dirty, dirtyRef]);
  useEffect(() => () => { dirtyRef.current = false; }, [dirtyRef]);
  useEffect(() => {
    if (!dirty) return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [dirty]);

  useEffect(() => {
    if (!focusKey.current) return;
    document.querySelector<HTMLInputElement>(`[data-row="${focusKey.current}"] input[role="combobox"]`)?.focus();
    focusKey.current = null;
  });

  const go = (next: { weekStart?: string; projectId?: string }) => { if (dirty) setPending(next); else onNavigate(next); };
  const workers = useMemo(() => data.workers.filter((w) => !w.archived), [data.workers]);
  const totals = sheetTotals(rows.map(toCalcRow));
  // Công trình đã quyết toán: vẫn chọn được để xem lại chấm công cũ, nhưng chỉ xem (27/11/2026)
  const closed = data.projects.find((p) => p.id === projectId)?.status === 'closed';
  const readOnly = !canAdd || closed;
  /** Các tuần đã chấm của công trình đang chọn, mới nhất trước */
  const projectWeeks = useMemo(() => data.weeks.filter((w) => w.project_id === projectId).sort((a, b) => b.week_start.localeCompare(a.week_start)), [data.weeks, projectId]);
  // Tuần cũ đã lưu (nhập tay): nút lưu ảnh phiếu chấm công giấy để đối chiếu sau — gắn ngay, không cần bấm Lưu tuần
  const setWeekImage = useSetWeekImage();
  const attachPhoto = !readOnly && week ? {
    date: week.week_start, hasPhoto: !!week.sheet_image_path, label: 'Lưu ảnh phiếu',
    onAttach: (path: string) => setWeekImage.mutateAsync({ weekId: week.id, path }),
  } : null;

  const setRow = (key: string, patch: Partial<DraftRow>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setName = (key: string, name: string) => {
    const w = findByName(name, workers);
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, name, role: w ? w.role : r.role } : r)));
  };
  const addRow = () => { const r = blankRow(); focusKey.current = r.key; setRows((rs) => [...rs, r]); if (phone) setOpenRow(r.key); };
  const createName = async (text: string) => {
    try { const w = await createWorker.mutateAsync(text); toast(`Đã thêm công nhân ${w.name} vào Danh Bạ`); return w.name; }
    catch (e) { toast(`Chưa thêm được công nhân: ${(e as Error).message}`, 'error'); return undefined; }
  };

  const doSave = () => {
    if (save.isPending || readOnly) return;
    if (!projectId) { toast('Chọn công trình!', 'error'); return; }
    const check = checkSheet(rows, data.workers);
    if (!check.ok) { setBad(check.badKeys); toast(check.message, 'error'); return; }
    setBad([]);
    save.mutate({ projectId, weekStart, lines: check.lines }, {
      onSuccess: () => {
        const hd = check.lines.filter((l) => l.retail_purchase > 0).length;
        toast(`Đã lưu ${weekRangeLabel(weekStart)} [${data.projectName(projectId)}]${hd ? ` · ${hd} HĐ lẻ` : ''}`);
      },
      onError: (e) => toast(`Chưa lưu được: ${e.message}`, 'error'),
    });
  };
  const doCopy = () => {
    const c = copyRows(rows);
    if (!c.length) { toast('Bảng trống, chưa có gì để copy!', 'error'); return; }
    setClip(c);
    try { localStorage.setItem(CLIP_KEY, JSON.stringify(c)); } catch { /* bỏ qua */ }
    toast(`Đã copy ${c.length} công nhân (${cDay(c.reduce((s, r) => s + r.days.reduce((a, v) => a + v, 0), 0))} công) — bấm Dán tuần để áp dụng`);
  };
  const doPaste = () => {
    if (!clip?.length) { toast('Chưa copy tuần nào!', 'error'); return; }
    setRows(pasteRows(clip));
    toast(`Đã dán ${clip.length} công nhân đầy đủ ngày công — nhớ bấm Lưu tuần`);
  };
  const doSlip = () => {
    if (!week) { toast('Tuần này chưa lưu — lưu tuần trước rồi mới in phiếu lương', 'error'); return; }
    if (dirty) { toast('Còn thay đổi chưa lưu — lưu tuần trước để phiếu lương đúng số', 'error'); return; }
    const sat = weekEnd(weekStart);
    const ids = [...new Set(data.lines.filter((l) => l.week_id === week.id).sort((a, b) => a.position - b.position).map((l) => l.worker_id))];
    setSlip(payslipsText(ids.map((id) => ({ slip: payslipData(ix, id, weekStart, sat), workerName: data.workerName(id) })), data.projectName));
  };
  const doDelete = () => {
    if (!week) return;
    del.mutate(week.id, {
      onSuccess: () => { dirtyRef.current = false; setRows([]); setConfirmDelete(false); toast('Đã xóa tuần — vào Thùng rác'); },
      onError: (e) => { setConfirmDelete(false); toast(`Chưa xóa được: ${e.message}`, 'error'); },
    });
  };

  // Tuần chấm gần nhất của từng công trình — để xếp + nhảy thẳng tới khi mở công trình đã quyết toán
  const lastWeekOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const w of data.weeks) if ((m.get(w.project_id) ?? '') < w.week_start) m.set(w.project_id, w.week_start);
    return m;
  }, [data.weeks]);
  // Chỉ công trình của năm đang chọn (28/11/2026); đã quyết toán ghi "· QT" cạnh tên, không còn nhóm riêng (gọn trên điện thoại)
  const yearIds = useProjectIdsInYear();
  const projectOpts = useMemo(() => {
    const keep = (p: { id: string; is_company_overhead?: boolean }) => !yearIds || yearIds.has(p.id) || p.is_company_overhead || p.id === projectId;
    const open = data.projectOptions.filter(keep).map((p) => ({ value: p.id, label: p.name }));
    const inOpen = new Set(data.projectOptions.map((p) => p.id));
    const old = data.projects.filter((p) => !inOpen.has(p.id) && keep(p) && (lastWeekOf.has(p.id) || p.id === projectId))
      .sort((a, b) => (lastWeekOf.get(b.id) ?? '').localeCompare(lastWeekOf.get(a.id) ?? '') || a.name.localeCompare(b.name, 'vi'))
      .map((p) => ({ value: p.id, label: `${p.name} · QT` }));
    return [...open, ...old];
  }, [data.projectOptions, data.projects, projectId, lastWeekOf, yearIds]);
  const pickProject = (id: string) => {
    const p = data.projects.find((x) => x.id === id);
    const last = lastWeekOf.get(id);
    // Công trình cũ thường không có chấm công ở tuần đang xem → nhảy tới tuần chấm gần nhất
    const hasThisWeek = data.weeks.some((w) => w.project_id === id && w.week_start === weekStart);
    go(p?.status === 'closed' && last && !hasThisWeek ? { projectId: id, weekStart: last } : { projectId: id });
  };
  // Mở lại trang / đổi khổ màn hình mà đang chọn CT đã quyết toán, tuần đang xem trống → nhảy tới tuần chấm cuối
  useEffect(() => {
    const last = lastWeekOf.get(projectId);
    if (closed && !week && last && !dirtyRef.current) onNavigate({ weekStart: last });
  }, [projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  /** Mũi tên đổi tuần. Công trình đã quyết toán (chỉ xem): nhảy thẳng giữa các tuần CÓ chấm, khỏi bấm qua tuần trống */
  const step = (dir: -1 | 1) => {
    const known = closed ? (dir < 0 ? projectWeeks.find((w) => w.week_start < weekStart) : [...projectWeeks].reverse().find((w) => w.week_start > weekStart)) : null;
    if (closed && projectWeeks.length) { if (known) go({ weekStart: known.week_start }); return; }
    go({ weekStart: shiftWeek(weekStart, dir) });
  };
  /** Tuần đang xem trống: cho nhảy tới tuần chấm gần nhất của công trình (thay ô "Tuần đã chấm", bỏ 26/12/2026) */
  const lastWeek = projectWeeks[0]?.week_start;
  const jumpLast = !week && !rows.length && lastWeek && lastWeek !== weekStart ? (
    <Button variant="ghost" className="h-auto min-h-9 text-accent max-sm:min-h-11 max-sm:whitespace-normal" data-testid="cc-last-week" onClick={() => go({ weekStart: lastWeek })}><Icon name="history" />Xem tuần chấm gần nhất: {weekRangeLabel(lastWeek)}</Button>
  ) : null;

  const weekNav = (
    <span className="inline-flex h-9 items-center rounded-lg border border-line bg-surface max-lg:h-11 max-sm:flex max-sm:justify-between">
      <button type="button" aria-label="Tuần trước" className="grid h-full w-9 place-items-center text-muted hover:text-fg max-lg:w-11 max-sm:w-14" onClick={() => step(-1)}><Icon name="chevron_left" /></button>
      <label className="relative cursor-pointer max-sm:grid max-sm:h-full max-sm:flex-1 max-sm:place-items-center">
        <b className="num px-1.5 text-[14px] font-semibold whitespace-nowrap max-sm:text-[16px]" data-testid="cc-week">{weekRangeLabel(weekStart)}</b>
        <input type="date" aria-label="Chọn ngày trong tuần" className="absolute inset-0 cursor-pointer text-[16px] opacity-0" value={weekStart}
          onChange={(e) => { if (e.target.value) go({ weekStart: weekStartOf(e.target.value) }); }} />
      </label>
      <button type="button" aria-label="Tuần sau" className="grid h-full w-9 place-items-center text-muted hover:text-fg max-lg:w-11 max-sm:w-14" onClick={() => step(1)}><Icon name="chevron_right" /></button>
    </span>
  );
  const projectSel = <FilterSelect label="Công trình" value={projectId} onChange={pickProject} options={projectOpts} allLabel={projectId ? null : 'Chọn công trình'} className="max-w-full" selectClassName="sm:max-lg:max-w-[150px]" />;

  const actions = (
    <>
      <Button onClick={doCopy} aria-label="Copy tuần" title="Copy tuần"><Icon name="content_copy" /><span className="max-lg:hidden">Copy tuần</span></Button>
      <Button onClick={doPaste} disabled={readOnly || !clip?.length} aria-label="Dán tuần" title="Dán tuần"><Icon name="content_paste" /><span className="max-lg:hidden">Dán tuần</span></Button>
      <Button onClick={doSlip}><Icon name="chat" />Phiếu lương Zalo</Button>
      <Button variant="primary" data-testid="cc-save" onClick={doSave} disabled={readOnly || save.isPending}><Icon name="save" />{save.isPending ? 'Đang lưu…' : 'Lưu tuần'}</Button>
    </>
  );

  const dialogs = (
    <>
      <ConfirmDialog open={!!pending} onOpenChange={(o) => { if (!o) setPending(null); }} title="Bỏ thay đổi chưa lưu?"
        message="Bảng chấm công tuần này còn thay đổi chưa lưu. Chuyển đi sẽ mất các thay đổi đó." confirmLabel="Bỏ thay đổi" danger
        onConfirm={() => { const p = pending; setPending(null); if (p) onNavigate(p); }} />
      <ConfirmDialog open={confirmDelete} onOpenChange={setConfirmDelete} title="Xóa tuần chấm công?" danger busy={del.isPending} confirmLabel="Xóa tuần"
        message={<>Xóa {weekRangeLabel(weekStart)} của <b>{data.projectName(projectId)}</b> ({saved.length} công nhân). Dòng “Trả” gắn với tuần này (từ cột Trừ nợ trước đây, nếu có) cũng bị xóa. Tuần vào Thùng rác, khôi phục được.</>}
        onConfirm={doDelete} />
      <PayslipSheet text={slip} title={`Phiếu lương ${weekRangeLabel(weekStart)}`} onClose={() => setSlip(null)} />
    </>
  );

  const status = (
    <>
      {!canAdd ? <Note icon="lock">Tài khoản chỉ được xem chấm công.</Note> : null}
      {canAdd && closed ? (
        <Note icon="lock">Công trình đã quyết toán — <b>chỉ xem</b>
{projectWeeks.length ? <>. Bấm mũi tên để xem {projectWeeks.length} tuần đã chấm</> : null}. Cần sửa thì đổi trạng thái về “Hoàn thành”.</Note>
      ) : null}
      {phone || (!week && saved.length === 0 && rows.length === 0) ? null : !week ? <Note icon="edit_note">Tuần này của công trình chưa lưu — bấm <b>Lưu tuần</b> để ghi.</Note> : null}
      {!phone && dirty && week ? <Note icon="edit_note">Có thay đổi chưa lưu.</Note> : null}
      {otherSaved && dirty ? <Note icon="sync_problem">Tuần này vừa được người khác lưu trên máy khác. Bảng vẫn giữ phần đang sửa — bấm <b>Lưu tuần</b> sẽ ghi đè bản của họ; muốn xem bản mới thì đổi sang tuần khác rồi quay lại (bỏ phần đang sửa).</Note> : null}
    </>
  );

  if (phone) {
    const people = rows.filter((r) => r.name.trim()).length;
    const canPaste = !readOnly && !!clip?.length;
    return (
      <>
        {rows.length || canPaste || week?.sheet_image_path || attachPhoto ? (
          <PhoneHeaderActions>
            <DropdownMenu>
              <DropdownTrigger asChild><Button size="icon" aria-label="Thao tác tuần" data-testid="cc-menu" className="border-transparent bg-transparent text-fg"><Icon name="more_vert" className="!text-[22px]" /></Button></DropdownTrigger>
              <DropdownContent>
                {rows.length ? <DropdownItem onSelect={doCopy}><Icon name="content_copy" />Copy tuần</DropdownItem> : null}
                {canPaste ? <DropdownItem onSelect={doPaste}><Icon name="content_paste" />Dán tuần</DropdownItem> : null}
                {week && !dirty ? <DropdownItem onSelect={doSlip}><Icon name="chat" />Phiếu lương Zalo</DropdownItem> : null}
              </DropdownContent>
            </DropdownMenu>
          </PhoneHeaderActions>
        ) : null}
        {weekNav}
        {projectSel}
        {status}
        <span hidden data-testid="cc-net-total">{formatMoney(totals.netPay)}</span>
        {rows.length ? <PhoneKpis items={[{ label: 'Tổng công', value: cDay(totals.dayUnits), sub: `${people} công nhân` }, { label: 'Thực lãnh', value: formatMoney(totals.netPay), tone: 'pos', sub: totals.allowance + totals.retail ? `gồm phụ cấp, HĐ lẻ ${formatMoney(totals.allowance + totals.retail)}` : undefined }]} /> : null}
        <MobileList>
          {rows.length === 0 ? (
            <EmptyState icon="calendar_month" title="Tuần này chưa chấm công">
              {jumpLast}
              {canPaste ? <Button className="mt-2" onClick={doPaste}><Icon name="content_paste" />Dán tuần đã copy</Button> : null}
            </EmptyState>
          ) : null}
          {rows.map((r) => {
            const c = calcSheetRow(toCalcRow(r));
            const open = openRow === r.key;
            return (
              <div key={r.key} data-row={r.key} className={cn('grid gap-2 px-3.5 py-3', bad.includes(r.key) && 'bg-bad-soft')}>
                <div className="flex min-w-0 items-center gap-2">
                  {r.name && !open ? <b className="min-w-0 flex-1 truncate text-[16px] font-semibold">{r.name}</b> : (
                    <div className="min-w-0 flex-1"><Combo aria-label="Tên công nhân" placeholder="Tên công nhân…" value={r.name} onChange={(v) => setName(r.key, v)} items={workers} groupLabel="Công nhân" onCreate={canAdd ? createName : undefined} disabled={readOnly} /></div>
                  )}
                  <RoleTag role={r.role} />
                  {open ? null : <b className="num text-[15px] font-semibold">{formatMoney(c.netPay)}</b>}
                  <button type="button" aria-label="Sửa chi tiết" aria-expanded={open} className="-mr-2 grid h-10 w-9 shrink-0 place-items-center text-muted" onClick={() => setOpenRow(open ? null : r.key)}><Icon name={open ? 'expand_less' : 'expand_more'} className="!text-[22px]" /></button>
                </div>
                <div className="grid grid-cols-7 gap-1.5">
                  {r.days.map((v, i) => (
                    <button key={i} type="button" disabled={readOnly} aria-label={`${DAY_LABELS[i]} ${r.name}`} className="grid min-w-0 gap-1 text-center"
                      onClick={() => { if (isOddUnit(v)) typeDay(r.key, i); else setRow(r.key, { days: r.days.map((x, j) => (j === i ? cycleDayUnit(x) : x)) }); }}>
                      <small className="text-[12px] text-muted">{DAY_LABELS[i]}</small>
                      <span className={cn('grid h-11 place-items-center rounded-lg border text-[15px] font-semibold',
                        v === 1 ? 'border-accent bg-accent text-accent-fg' : isOddUnit(v) ? 'border-warn bg-warn-soft text-warn' : v > 0 ? 'border-accent bg-accent-soft text-accent' : 'border-line font-normal text-faint')}>{v ? dayText(v) : '–'}</span>
                    </button>
                  ))}
                </div>
                {open ? (
                  <div className="grid grid-cols-2 gap-2.5 text-[13px] text-muted">
                    <div className="col-span-2 grid gap-1">Gõ số công (được số lẻ: 1,3 · 0,75)
                      <div className="grid grid-cols-7 gap-1.5">
                        {r.days.map((v, d) => (
                          <PhoneDayInput key={d} day={d} label={`Số công ${DAY_LABELS[d]} ${r.name}`} value={v} disabled={readOnly}
                            onChange={(nv) => setRow(r.key, { days: r.days.map((x, j) => (j === d ? nv : x)) })} />
                        ))}
                      </div>
                    </div>
                    <label className="col-span-2 grid gap-1">Lương/ngày<MoneyInput aria-label="Lương/ngày" value={r.wage} onChange={(v) => setRow(r.key, { wage: v })} disabled={readOnly} /></label>
                    {phoneExtras === r.key || r.allowance || r.retail || r.note.trim() ? (
                      <>
                        <label className="grid gap-1">Phụ cấp<MoneyInput aria-label="Phụ cấp" value={r.allowance} onChange={(v) => setRow(r.key, { allowance: v })} disabled={readOnly} /></label>
                        <label className="grid gap-1">HĐ mua lẻ<MoneyInput aria-label="HĐ mua lẻ" value={r.retail} onChange={(v) => setRow(r.key, { retail: v })} disabled={readOnly} /></label>
                        <label className="col-span-2 grid gap-1">Nội dung<Input aria-label="Nội dung" value={r.note} onChange={(e) => setRow(r.key, { note: e.target.value })} disabled={readOnly} /></label>
                      </>
                    ) : null}
                    {!readOnly ? (
                      <div className="col-span-2 flex flex-wrap justify-between gap-2">
                        {phoneExtras === r.key || r.allowance || r.retail || r.note.trim() ? <span /> : <Button variant="ghost" size="sm" className="-ml-2 text-accent" onClick={() => setPhoneExtras(r.key)}><Icon name="add" />Phụ cấp, HĐ lẻ, nội dung</Button>}
                        <Button variant="ghost-danger" size="sm" className="-mr-2" onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Icon name="delete" />Bỏ khỏi tuần</Button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                <div className="flex items-center justify-between text-[13px] text-muted">
                  <span>{cDay(c.dayUnits)} công × {formatMoney(r.wage)}{r.deduction ? ` · trừ ${formatMoney(r.deduction)}` : ''}{r.allowance || r.retail ? ` · +${formatMoney(r.allowance + r.retail)}` : ''}</span>
                  {open ? <b className="num text-[15px] font-semibold text-fg">{formatMoney(c.netPay)}</b> : null}
                </div>
              </div>
            );
          })}
          {!readOnly ? <button type="button" aria-label="Thêm công nhân" onClick={addRow} className="flex h-12 w-full items-center gap-2 px-3.5 text-[15px] font-medium text-accent active:bg-surface-2"><Icon name="person_add" className="!text-[22px]" />Thêm công nhân</button> : null}
        </MobileList>
        {week?.sheet_image_path ? <ReceiptPhotoButton path={week.sheet_image_path} label="Xem ảnh phiếu chấm công" className="w-full justify-center border border-line" /> : null}
        {attachPhoto ? <AttachReceiptButton block {...attachPhoto} className="w-full justify-center border border-line" /> : null}
        {!readOnly && (rows.length || week) ? (
          <PhoneAction note={dirty ? 'Có thay đổi chưa lưu' : undefined}>
            <Button variant="primary" data-testid="cc-save-phone" disabled={save.isPending} onClick={doSave}><Icon name="save" />{save.isPending ? 'Đang lưu…' : 'Lưu tuần'}</Button>
          </PhoneAction>
        ) : null}
        {dialogs}
      </>
    );
  }

  const num = 'num text-right whitespace-nowrap';
  // Cột tiền canh giữa; mọi cột co sát nội dung (w-[1%]), phần ngang còn dư dồn cho cột Thực lãnh (14/11/2026)
  const mid = 'num !text-center whitespace-nowrap';
  const fit = 'w-[1%]';
  return (
    <>
      <PageHeader title="Chấm công" actions={actions} />
      <FilterBar>
        {weekNav}
        {projectSel}
        <ReceiptPhotoButton path={week?.sheet_image_path} />
        {attachPhoto ? <AttachReceiptButton {...attachPhoto} /> : null}
        <div className="flex-1" />
        <label className="inline-flex cursor-pointer items-center gap-2 text-[14px]"><input type="checkbox" className="size-[18px] accent-[var(--accent)]" data-testid="cc-extras" checked={extras} onChange={toggleExtras} />Hiện phụ cấp, HĐ lẻ</label>
        {!readOnly && week ? <Button variant="ghost-danger" onClick={() => setConfirmDelete(true)}><Icon name="delete" />Xóa tuần</Button> : null}
      </FilterBar>
      <KpiStrip items={[
        { label: 'Tổng công', value: cDay(totals.dayUnits), sub: `${rows.filter((r) => r.name.trim()).length} công nhân` },
        { label: 'Tổng lương', value: formatMoney(totals.wage) },
        { label: 'Phụ cấp, HĐ lẻ', value: formatMoney(totals.allowance + totals.retail) },
        ...(totals.deduction ? [{ label: 'Trừ nợ ứng (tuần cũ)', value: formatMoney(totals.deduction) }] : []),
        { label: 'Thực lãnh', value: <span data-testid="cc-net-total">{formatMoney(totals.netPay)}</span>, tone: 'pos' },
      ]} />
      {status}
      <Card>
        {rows.length === 0 ? (
          <EmptyState icon="calendar_month" title="Tuần này chưa có chấm công">{readOnly ? 'Chọn tuần / công trình khác.' : 'Bấm “Thêm công nhân” hoặc “Dán tuần” (sau khi Copy tuần trước).'}{jumpLast ? <div className="pt-2">{jumpLast}</div> : null}</EmptyState>
        ) : (
          <div className="tbl cc-grid">
            <table data-testid="cc-table">
              <thead>
                <tr>
                  <th className={`${fit} col-pc`}>#</th><th className="cc-name w-[240px]">Công nhân</th><th className={`${fit} !text-center col-pc`}>Loại</th>
                  {DAY_LABELS.map((d) => <th key={d} className="w-[56px] !px-0.5 !text-center ">{d}</th>)}
                  <th className={`${fit} !text-right`}>Tổng công</th><th className={`${fit} !text-center`}>Lương ngày</th><th className={`${fit} !text-center col-pc`}>Tiền công</th>
                  {extras ? <><th className={`${fit} !text-center`}>Phụ cấp</th><th className={`${fit} !text-center`}>HĐ mua lẻ</th><th className="min-w-[240px]">Nội dung</th></> : null}
                  <th className="!text-center">Thực lãnh</th><th className={fit} />
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => {
                  const c = calcSheetRow(toCalcRow(r));
                  const hid = hiddenParts(r, extras);
                  return (
                    <tr key={r.key} data-row={r.key} className={bad.includes(r.key) ? '[&>td]:bg-bad-soft' : undefined}>
                      <td className="text-muted col-pc">{i + 1}</td>
                      <td className="cc-name"><Combo aria-label={`Tên công nhân dòng ${i + 1}`} placeholder="Tên…" value={r.name} onChange={(v) => setName(r.key, v)} items={workers} groupLabel="Công nhân" onCreate={canAdd ? createName : undefined} disabled={readOnly} className="min-w-[120px]" /></td>
                      <td className="col-pc text-center"><RoleTag role={r.role} /></td>
                      {r.days.map((v, d) => (
                        <td key={d} className="!px-0.5 text-center"><DayCell value={v} disabled={readOnly} label={`${DAY_LABELS[d]} dòng ${i + 1}`} onChange={(nv) => setRow(r.key, { days: r.days.map((x, j) => (j === d ? nv : x)) })} /></td>
                      ))}
                      <td className={num}>{cDay(c.dayUnits)}</td>
                      <td><MoneyInput aria-label={`Lương/ngày dòng ${i + 1}`} value={r.wage} onChange={(v) => setRow(r.key, { wage: v })} disabled={readOnly} className="money-cell cc-wage" /></td>
                      <td className={`${mid} col-pc`}><Money value={c.wage} /></td>
                      {extras ? (
                        <>
                          <td className="!px-2"><MoneyInput aria-label={`Phụ cấp dòng ${i + 1}`} value={r.allowance} onChange={(v) => setRow(r.key, { allowance: v })} disabled={readOnly} className="money-cell" /></td>
                          <td className="!px-2"><MoneyInput aria-label={`HĐ mua lẻ dòng ${i + 1}`} value={r.retail} onChange={(v) => setRow(r.key, { retail: v })} disabled={readOnly} className="money-cell" /></td>
                          <td><Input aria-label={`Nội dung dòng ${i + 1}`} value={r.note} title={r.note || undefined} onChange={(e) => setRow(r.key, { note: e.target.value })} disabled={readOnly} className="w-full min-w-[230px]" placeholder="Nội dung…" /></td>
                        </>
                      ) : null}
                      <td className={mid}>
                        {hid.length ? <span className="mr-1 inline-block size-[7px] rounded-full bg-warn align-middle" title={`Có khoản không hiện trên bảng:\n${hid.join('\n')}`} aria-label={`Có khoản ẩn: ${hid.join('; ')}`} data-testid="cc-hidden-mark" /> : null}
                        <b className={c.netPay < 0 ? 'text-bad' : ''}>{c.netPay ? (c.netPay < 0 ? `(${formatMoney(-c.netPay)})` : formatMoney(c.netPay)) : '—'}</b>
                      </td>
                      <td>{!readOnly ? <Button size="icon" variant="ghost" className="max-lg:w-8" aria-label={`Bỏ dòng ${i + 1}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Icon name="close" /></Button> : null}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="font-bold [&>td]:bg-surface-2">
                  <td className="col-pc" /><td className="cc-name">Tổng tuần</td><td className="col-pc" />
                  {totals.days.map((v, i) => <td key={i} className="num text-center">{v ? cDay(v) : ''}</td>)}
                  <td className={num}>{cDay(totals.dayUnits)}</td><td />
                  <td className={`${mid} col-pc`}>{formatMoney(totals.wage)}</td>
                  {extras ? <><td className={mid}>{formatMoney(totals.allowance)}</td><td className={mid}>{formatMoney(totals.retail)}</td><td /></> : null}
                  <td className={mid} data-testid="cc-foot-net">{formatMoney(totals.netPay)}</td><td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {!readOnly ? (
          <div className="border-t border-line-soft px-3 py-2">
            <Button variant="ghost" onClick={addRow} data-testid="cc-add"><Icon name="person_add" />Thêm công nhân</Button>
          </div>
        ) : null}
      </Card>
      <KeyHelp title="Cách nhập ô ngày">Ô ngày: bấm để đổi 1 → ½ → 0, hoặc gõ số rồi Enter / mũi tên — được số lẻ dấu chấm hoặc phẩy (1,3 · 0.75 · 2). Gõ <b>H</b> = nửa công. Phụ cấp / HĐ mua lẻ / nội dung đang ẩn vẫn tính vào Thực lãnh (dòng có khoản ẩn có chấm cam ở Thực lãnh). Trả nợ ứng lương ghi ở tab <b>Tạm ứng lương</b>.</KeyHelp>
      {dialogs}
    </>
  );
}
