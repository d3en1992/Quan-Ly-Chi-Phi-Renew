// SỬA 1 BẢNG QUYẾT TOÁN như sửa trên tờ giấy. Tự lưu sau khi ngừng gõ; người khác sửa cùng bản thì báo, không ghi đè.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAccess } from '@/app/auth';
import { pathOfSub } from '@/app/nav';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm';
import { Segmented, signedMoney } from '@/components/ui/data';
import { DropdownContent, DropdownItem, DropdownMenu, DropdownTrigger } from '@/components/ui/dropdown';
import { Checkbox, Field, Input, MoneyInput } from '@/components/ui/input';
import { Card, CardHeader, Note, PageHeader, Pill, KeyHelp } from '@/components/ui/misc';
import { PhoneAction, PhoneHeaderActions, usePhoneTitle } from '@/components/ui/phone';
import { Sheet } from '@/components/ui/sheet';
import { SheetKeysHint } from '@/components/ui/sheet-grid';
import { useToast } from '@/components/ui/toast';
import {
  applyChanges, buildRepairLines, diffFromCosts, docAdvance, docGroup, docItem, docLinesTotal, docProfit, docTotals, insertIntoGroup, mainContractTotal,
  type DocChange, type DocLine, type DocNames, type DocSection,
} from '@/lib/calc';
import { formatMoney } from '@/lib/format';
import { hasLevel, moneyView } from '@/lib/permissions';
import { cn } from '@/lib/utils';
import { canEditRow } from '@/features/payments/shared';
import type { ReportData } from '@/features/reports/api';
import type { RevData } from '@/features/revenue/api';
import { ConflictError, saveDoc, useCreateDoc, useDeleteDoc, useDocCache, fetchDoc } from './api';
import { CostPicker, type PickTab } from './CostPicker';
import { ProjectFilesSheet } from '@/features/project-files/ProjectFiles';
import { DocGrid } from './DocGrid';
import { advanceKnown, docFileName, DOC_TITLE, DOWN_TITLE, KIND_NAME, docNoFor, docOverhead, lastLaborPrices, moneyOf, priceHints, toCustomerDoc, UP_TITLE, withDocDate } from './model';
import { Paper, PrintCopy, printDoc } from './Paper';
import { PhoneLines } from './PhoneLines';
import type { DocDraft, DocHeader, SettlementDoc } from './schema';

const AUTOSAVE_MS = 2000;
const INTERNAL_KEY = 'qlcp-qt-noi-bo';
const draftOf = ({ id: _i, updated_at: _u, created_by: _c, total_amount: _t, ...d }: SettlementDoc): DocDraft => d;
type SaveState = 'saved' | 'dirty' | 'saving' | 'error' | 'conflict';

/** Giữ bản đang sửa + tự lưu. Rời trang giữa chừng thì lưu nốt. */
function useAutosave(server: SettlementDoc, onError: (m: string) => void) {
  const put = useDocCache();
  const [doc, setDocState] = useState<DocDraft>(() => draftOf(server));
  const [state, setState] = useState<SaveState>('saved');
  const latest = useRef(doc), saved = useRef(JSON.stringify(doc)), version = useRef(server.updated_at), busy = useRef<Promise<boolean> | null>(null);
  const alive = useRef(true), fail = useRef(onError);
  fail.current = onError;
  const setDoc = useCallback((fn: (d: DocDraft) => DocDraft) => {
    latest.current = fn(latest.current);
    setDocState(latest.current);
    setState((s) => (s === 'conflict' ? s : JSON.stringify(latest.current) === saved.current ? 'saved' : 'dirty'));
  }, []);
  /** true = mọi thay đổi đã nằm trong kho */
  const flush = useCallback((): Promise<boolean> => {
    if (busy.current) return busy.current;
    const run = async () => {
      try {
        while (JSON.stringify(latest.current) !== saved.current) {
          if (alive.current) setState('saving');
          const snap = JSON.stringify(latest.current);
          const row = await saveDoc(server.id, version.current, JSON.parse(snap) as DocDraft);
          saved.current = snap;
          version.current = row.updated_at;
          put(row);
        }
        if (alive.current) setState('saved');
        return true;
      } catch (e) {
        if (alive.current) setState(e instanceof ConflictError ? 'conflict' : 'error');
        fail.current(e instanceof Error ? e.message : String(e));
        return false;
      }
    };
    // Gỡ cờ SAU khi đã gán (không có gì để lưu thì run() xong ngay lập tức)
    const p = run();
    busy.current = p;
    void p.finally(() => { busy.current = null; });
    return p;
  }, [put, server.id]);
  // Máy khác lưu bản này: mình chưa sửa gì thì nạp theo, đang sửa dở thì để lúc lưu báo
  useEffect(() => {
    if (server.updated_at <= version.current || busy.current || JSON.stringify(latest.current) !== saved.current) return;
    version.current = server.updated_at;
    latest.current = draftOf(server);
    saved.current = JSON.stringify(latest.current);
    setDocState(latest.current);
    setState('saved');
  }, [server]);
  useEffect(() => {
    if (state !== 'dirty') return;
    const t = setTimeout(() => void flush(), AUTOSAVE_MS);
    return () => clearTimeout(t);
  }, [doc, state, flush]);
  useEffect(() => {
    if (state === 'saved') return;
    const h = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [state]);
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => { alive.current = true; return () => { alive.current = false; void flushRef.current(); }; }, []);
  /** Bỏ phần đang sửa, lấy bản mới nhất TỪ KHO (bản trong bộ nhớ có thể còn cũ → xung đột lặp mãi). false = bản đã bị xóa */
  const reload = async (): Promise<boolean> => {
    const row = await fetchDoc(server.id);
    if (!row) return false;
    version.current = row.updated_at; latest.current = draftOf(row); saved.current = JSON.stringify(latest.current);
    setDocState(latest.current); setState('saved'); put(row);
    return true;
  };
  /** Coi như không còn gì để lưu (sắp xóa bảng / bỏ phần đang sửa); gọi hàm trả về để quay lại */
  const discard = () => {
    const old = saved.current, st = state;
    saved.current = JSON.stringify(latest.current);
    return () => { saved.current = old; setState(st === 'saved' ? 'saved' : 'dirty'); };
  };
  return { doc, setDoc, state, flush, reload, discard };
}

const SAVE_TEXT: Record<SaveState, string> = { saved: 'Đã lưu', dirty: 'Đang sửa…', saving: 'Đang lưu…', error: 'Chưa lưu được', conflict: 'Bản này đã đổi ở máy khác' };

type MetaChange = { key: 'advance' | 'contract'; label: string; before: number; after: number };

export function DocEditor({ server, docs, report, rev, names, onOpen, onClose }: {
  server: SettlementDoc; docs: SettlementDoc[]; report: ReportData; rev: RevData; names: DocNames; onOpen: (id: string) => void; onClose: () => void;
}) {
  const access = useAccess();
  const phone = useLayoutMode() === 'phone';
  const toast = useToast();
  const navigate = useNavigate();
  const create = useCreateDoc(), del = useDeleteDoc();
  const { doc, setDoc, state, flush, reload, discard } = useAutosave(server, (m) => toast(`Chưa lưu được: ${m}`, 'error'));
  const [view, setView] = useState<'edit' | 'paper'>('edit');
  const seeProfit = hasLevel(access.permissions, 'profit');
  // Không có quyền Thu tiền (Quản lý): không lấy số từ phiếu thu, chỉ gõ tay số giám đốc cho biết
  const seeReceived = moneyView(access.permissions).received;
  const [internalOn, setInternalOn] = useState(() => { try { return localStorage.getItem(INTERNAL_KEY) !== '0'; } catch { return true; } });
  const internal = seeProfit && internalOn;
  const [pick, setPick] = useState<PickTab | null>(null);
  const [refresh, setRefresh] = useState<{ lines: DocChange[]; meta: MetaChange[]; on: Set<string> } | null>(null);
  const [asking, setAsking] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);

  // Điện thoại chỉ xem (anh chốt 25/12/2026). Đang sửa dở mà gập máy lại thì phần đã gõ vẫn tự lưu nốt.
  const canWrite = hasLevel(access.permissions, 'settlements', 'add') && !phone;
  const editable = canWrite && canEditRow(access, 'settlements', server.created_by);
  const locked = !editable || doc.status === 'sent';
  const projectName = report.projectById.get(doc.project_id)?.name ?? '—';
  usePhoneTitle(projectName);
  const projectKind = report.projectById.get(doc.project_id)?.kind;
  const others = useMemo(() => docs.filter((d) => d.id !== server.id), [docs, server.id]);
  const hints = useMemo(() => priceHints(others), [others]);
  const prices = useMemo(() => lastLaborPrices([{ ...server, ...doc }], lastLaborPrices(others, { tho: 700_000, phu: 550_000 })), [server, doc, others]);
  const used = useMemo(() => new Set([...doc.lines.up, ...doc.lines.down].map((l) => l.key).filter(Boolean)), [doc.lines]);
  const totals = docTotals(moneyOf(doc)), gain = docProfit(moneyOf(doc));
  const showAdvance = advanceKnown(doc, seeReceived);
  const paper = useMemo(() => toCustomerDoc(doc, showAdvance), [doc, showAdvance]);
  const setAdvance = (v: number) => setDoc((d) => ({ ...d, advance_amount: v, header: seeReceived ? d.header : { ...d.header, advanceFrom: 'hand' } }));
  const fileName = docFileName(doc, projectName);

  const set = <K extends keyof DocDraft>(k: K, v: DocDraft[K]) => setDoc((d) => ({ ...d, [k]: v }));
  const setHeader = (p: Partial<DocHeader>) => setDoc((d) => ({ ...d, header: { ...d.header, ...p } }));
  const setLines = (s: DocSection, v: DocLine[]) => setDoc((d) => ({ ...d, lines: { ...d.lines, [s]: v } }));
  const rounding = doc.header.rounding;

  const openRefresh = () => {
    const lines = doc.kind === 'repair' ? diffFromCosts(doc.lines.up, buildRepairLines(doc.project_id, report, prices, names, docOverhead(report, doc.project_id)).lines) : [];
    const meta: MetaChange[] = [];
    const adv = docAdvance(rev.receipts, doc.project_id);
    if (seeReceived && adv !== doc.advance_amount) meta.push({ key: 'advance', label: 'Tiền đã ứng (theo phiếu thu)', before: doc.advance_amount, after: adv });
    const c = rev.contractOf(doc.project_id);
    if (doc.kind === 'contract' && c && mainContractTotal(c) !== doc.contract_value) meta.push({ key: 'contract', label: 'Giá trị hợp đồng', before: doc.contract_value, after: mainContractTotal(c) });
    if (!lines.length && !meta.length) { toast('Số trong bảng đang khớp với chi phí trong app'); return; }
    // Dòng đã sửa tay và dòng "không còn" thì không tích sẵn
    setRefresh({ lines, meta, on: new Set([...meta.map((m) => m.key), ...lines.filter((l) => !l.edited && l.kind !== 'gone').map((l) => l.key)]) });
  };
  const applyRefresh = () => {
    if (!refresh) return;
    const { on } = refresh;
    const takeAdvance = refresh.meta.some((m) => m.key === 'advance' && on.has(m.key));
    setDoc((d) => ({
      ...d, header: takeAdvance ? { ...d.header, advanceFrom: 'app' } : d.header, lines: { ...d.lines, up: applyChanges(d.lines.up, refresh.lines.filter((l) => on.has(l.key))) },
      advance_amount: refresh.meta.find((m) => m.key === 'advance' && on.has(m.key))?.after ?? d.advance_amount,
      contract_value: refresh.meta.find((m) => m.key === 'contract' && on.has(m.key))?.after ?? d.contract_value,
    }));
    setRefresh(null);
  };
  const download = async () => {
    try { const { downloadDocExcel } = await import('./export-excel'); await downloadDocExcel(paper, fileName); toast(`Đã tải ${fileName}.xlsx`); }
    catch (e) { toast(`Chưa tạo được file: ${e instanceof Error ? e.message : String(e)}`, 'error'); }
  };
  const duplicate = async () => { if (create.isPending || !(await flush())) return; create.mutate({ ...doc, status: 'draft', doc_no: docNoFor(projectKind, doc.date) }, { onSuccess: (r) => { toast('Đã nhân bản, đang mở bản mới'); onOpen(r.id); }, onError: (e) => toast(e.message, 'error') }); };
  const toLedger = async () => {
    if (!(await flush())) return;
    const p = new URLSearchParams({ ct: doc.project_id, tong: String(totals.total), ngay: doc.date, nd: `Theo bảng quyết toán ${doc.doc_no}`.trim(), bh: doc.warranty_amount > 0 ? '1' : '0' });
    navigate(`${pathOfSub('quyettoan')}?${p.toString()}`);
  };
  const reloadDoc = () => void reload().then((ok) => { if (!ok) { discard(); toast('Bảng này đã bị xóa ở máy khác', 'error'); onClose(); } }).catch((e: Error) => toast(`Chưa tải được bản mới: ${e.message}`, 'error'));
  const remove = () => { const undo = discard(); del.mutate(server.id, { onSuccess: () => { toast('Đã chuyển vào Thùng rác'); onClose(); }, onError: (e) => { undo(); setAsking(false); toast(e.message, 'error'); } }); };

  const field = (label: string, k: 'title' | 'owner' | 'address' | 'scope' | 'basis' | 'place', cls = '', ph = '') => (
    <Field label={label} className={cls}><Input aria-label={label} value={doc.header[k]} placeholder={ph} onChange={(e) => setHeader({ [k]: e.target.value })} /></Field>
  );
  const section = (s: DocSection) => {
    const lines = doc.lines[s];
    if (s === 'down' && !lines.length) {
      return locked ? null : <Button className="justify-self-start" onClick={() => setLines('down', [docItem()])}><Icon name="remove_circle" />Thêm {doc.kind === 'repair' ? 'giảm trừ' : 'phát sinh giảm'}</Button>;
    }
    const props = { lines, onChange: (v: DocLine[]) => setLines(s, v), disabled: locked, hints, testId: `doc-${s}` };
    return (
      <Card>
        <CardHeader title={s === 'up' ? UP_TITLE[doc.kind] : DOWN_TITLE[doc.kind]} sub={formatMoney(docLinesTotal(lines))}
          actions={s === 'up' && seeProfit ? <Checkbox checked={internalOn} label="Hiện số nội bộ" onChange={(v) => { setInternalOn(v); try { localStorage.setItem(INTERNAL_KEY, v ? '1' : '0'); } catch { /* bỏ qua */ } }} /> : undefined} />
        <div className={cn('grid min-w-0 gap-3', phone ? 'p-2' : 'p-3')}>
          {phone ? <PhoneLines {...props} internal={internal && s === 'up'} /> : <DocGrid {...props} internal={internal && s === 'up'} onSave={() => void flush()} />}
          {locked ? null : (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setLines(s, [...lines, docItem()])}><Icon name="add" />Thêm dòng</Button>
              <Button size="sm" onClick={() => setLines(s, [...lines, docGroup(''), docItem()])}><Icon name="playlist_add" />Thêm nhóm</Button>
              {s === 'up' ? (
                <>
                  <Button size="sm" onClick={() => setPick('labor')}><Icon name="engineering" />Nhân công</Button>
                  <Button size="sm" onClick={() => setPick('material')}><Icon name="shopping_cart" />Vật tư mua giúp</Button>
                  <Button size="sm" onClick={() => setPick('sub')}><Icon name="handyman" />Thầu phụ</Button>
                </>
              ) : null}
            </div>
          )}
          {!phone && s === 'up' && !locked ? <KeyHelp><SheetKeysHint /></KeyHelp> : null}
        </div>
      </Card>
    );
  };
  const sumLine = (label: string, value: string, o: { strong?: boolean; tone?: string; id?: string } = {}) => (
    <div className={cn('flex items-center justify-between gap-3 text-[13px]', o.strong && 'border-t border-line pt-2 text-[15px] font-bold')}><span className={o.strong ? '' : 'text-muted'}>{label}</span><b className={cn('num', o.tone)} data-testid={o.id}>{value}</b></div>
  );

  const summary = (
    <Card>
      <CardHeader title="A. TỔNG HỢP" />
      <fieldset disabled={locked} className="grid min-w-0 gap-3 p-4">
        {doc.kind === 'contract' ? <Field label="Giá trị hợp đồng"><MoneyInput aria-label="Giá trị hợp đồng" value={doc.contract_value} onChange={(v) => set('contract_value', v)} /></Field> : null}
        {sumLine(doc.kind === 'contract' ? 'Phát sinh tăng' : 'Giá trị thi công', formatMoney(totals.up))}
        {totals.down ? sumLine(doc.kind === 'contract' ? 'Phát sinh giảm' : 'Giảm trừ', `−${formatMoney(totals.down)}`) : null}
        <div className="grid gap-1 text-xs font-medium text-muted">
          <span>Làm tròn {doc.kind === 'contract' ? 'phát sinh tăng' : 'tổng'}</span>
          <div><Segmented value={rounding.mode} onChange={(mode) => { if (!locked) setHeader({ rounding: { mode, value: mode === 'manual' ? rounding.value || totals.rounded : 0 } }); }}
            options={[{ value: 'none', label: 'Không' }, { value: 'auto', label: '100.000đ' }, { value: 'manual', label: 'Gõ tay' }]} /></div>
          {rounding.mode === 'manual' ? <MoneyInput aria-label="Số làm tròn" value={rounding.value} onChange={(value) => setHeader({ rounding: { mode: 'manual', value } })} /> : null}
        </div>
        {sumLine('TỔNG GIÁ TRỊ', formatMoney(totals.total), { strong: true, id: 'doc-total' })}
        <div className="grid grid-cols-2 gap-3">
          <Field label={seeReceived ? 'Khách đã ứng' : 'Khách đã ứng (gõ tay)'}><MoneyInput aria-label="Khách đã ứng" value={showAdvance ? doc.advance_amount : 0} placeholder={seeReceived ? '0' : 'Hỏi giám đốc'} onChange={setAdvance} /></Field>
          <Field label="Giữ bảo hành"><MoneyInput aria-label="Giữ bảo hành" value={doc.warranty_amount} onChange={(v) => set('warranty_amount', v)} /></Field>
        </div>
        {showAdvance ? sumLine(totals.remaining < 0 ? 'ỨNG DƯ, HOÀN LẠI' : 'CÒN LẠI', formatMoney(Math.abs(totals.remaining)), { strong: true, id: 'doc-remaining', tone: totals.remaining < 0 ? 'text-bad' : 'text-good' })
          : <div data-testid="doc-advance-hidden"><Note>Tiền khách đã ứng đang ẩn với tài khoản này. Chưa gõ thì tờ in dừng ở tổng giá trị; gõ số vào ô trên thì tờ in có thêm dòng đã ứng và còn lại.</Note></div>}
        {internal ? (
          <div className="grid gap-1.5 rounded-lg bg-warn-soft p-3" data-testid="doc-internal">
            <b className="text-[12px] text-warn">NỘI BỘ, KHÔNG IN RA</b>
            {sumLine('Giá gốc', formatMoney(gain.cost))}
            {sumLine(doc.kind === 'contract' ? 'Lời phần phát sinh' : 'Lời dự kiến', signedMoney(gain.profit), { tone: gain.profit < 0 ? 'text-bad' : 'text-good', id: 'doc-profit' })}
            <small className="text-muted">{gain.overhead ? `Đã trừ chi phí chung ${formatMoney(gain.overhead)}.` : 'Chưa trừ chi phí chung.'}{gain.unknown ? ` ${gain.unknown} dòng chưa có giá gốc nên số lời đang cao hơn thật.` : ''}</small>
          </div>
        ) : null}
      </fieldset>
    </Card>
  );

  const excelBtn = <Button variant="primary" data-testid="doc-excel" onClick={() => void download()}><Icon name="table_view" />Tải Excel</Button>;
  const printBtn = <Button onClick={() => printDoc(fileName)}><Icon name="print" />In / PDF</Button>;
  const more = (
      <DropdownMenu>
        <DropdownTrigger asChild>{phone
          ? <Button size="icon" aria-label="Thao tác khác" data-testid="doc-more" className="border-transparent bg-transparent text-fg"><Icon name="more_vert" className="!text-[22px]" /></Button>
          : <Button aria-label="Thao tác khác" data-testid="doc-more"><Icon name="more_horiz" />Khác</Button>}</DropdownTrigger>
        <DropdownContent>
          <DropdownItem onSelect={() => setFilesOpen(true)}><Icon name="folder_open" />Xem hợp đồng, dự toán</DropdownItem>
          {locked ? null : <DropdownItem onSelect={openRefresh}><Icon name="sync" />Lấy lại số từ chi phí</DropdownItem>}
          {editable ? <DropdownItem onSelect={() => set('status', doc.status === 'sent' ? 'draft' : 'sent')}><Icon name={doc.status === 'sent' ? 'lock_open' : 'send'} />{doc.status === 'sent' ? 'Mở khóa để sửa' : 'Đánh dấu đã gửi (khóa)'}</DropdownItem> : null}
          {canWrite ? <DropdownItem onSelect={() => void duplicate()}><Icon name="content_copy" />Nhân bản</DropdownItem> : null}
          {canWrite ? <DropdownItem onSelect={() => void toLedger()}><Icon name="fact_check" />Ghi vào sổ Quyết toán…</DropdownItem> : null}
          {editable ? <DropdownItem danger onSelect={() => setAsking(true)}><Icon name="delete" />Xóa</DropdownItem> : null}
        </DropdownContent>
      </DropdownMenu>
  );
  const status = (
    <span className="inline-flex flex-wrap items-center gap-2">
      {doc.status === 'sent' ? <Pill tone="good">Đã gửi, đang khóa</Pill> : <Pill>Nháp</Pill>}
      <span data-testid="doc-save-state" className={state === 'error' || state === 'conflict' ? 'text-bad' : ''}>{editable || state !== 'saved' ? SAVE_TEXT[state] : 'Chỉ xem'}</span>
      {state === 'error' ? <Button size="sm" onClick={() => void flush()}>Thử lại</Button> : null}
      {state === 'conflict' ? <><Button size="sm" onClick={reloadDoc}>Tải bản mới (bỏ phần đang sửa)</Button><Button size="sm" variant="ghost" onClick={() => { discard(); onClose(); }}>Thoát, bỏ phần đang sửa</Button></> : null}
    </span>
  );

  return (
    <>
      {phone ? <button type="button" className="inline-flex items-center gap-1 justify-self-start text-[12.5px] text-accent max-sm:-my-1 max-sm:min-h-10 max-sm:text-[14px]" onClick={() => void flush().then((ok) => { if (ok) onClose(); })}><Icon name="arrow_back" className="!text-[16px]" />Danh sách bảng quyết toán</button> : null}
      {phone ? (
        <>
          <div className="flex flex-wrap items-center gap-2 text-[14px] text-muted">{KIND_NAME[doc.kind]} · {status}</div>
          <PhoneHeaderActions>{more}</PhoneHeaderActions>
          <PhoneAction>{printBtn}{excelBtn}</PhoneAction>
        </>
      ) : <PageHeader own title={projectName} onBack={() => void flush().then((ok) => { if (ok) onClose(); })} sub={<>{KIND_NAME[doc.kind]} · {status}</>} actions={<>{excelBtn}{printBtn}{more}</>} />}
      <div><Segmented value={view} onChange={setView} options={[{ value: 'edit', label: editable ? 'Sửa' : 'Chi tiết' }, { value: 'paper', label: 'Xem tờ gửi khách' }]} /></div>
      {view === 'paper' ? (
        <div className="overflow-x-auto rounded-[var(--r)] border border-line bg-surface-2 p-3 sm:p-6"><div className="mx-auto w-[210mm] max-sm:[zoom:.6] [&_.qt-page]:mb-4 [&_.qt-page]:shadow-card"><Paper doc={paper} /></div></div>
      ) : (
        <>
          <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
            {/* Điện thoại chỉ xem: số tổng lên trước, thông tin trên tờ xuống sau */}
            <Card className="max-sm:order-last">
              <CardHeader title="Thông tin trên tờ" />
              <fieldset disabled={locked} className="grid min-w-0 grid-cols-2 gap-3 p-4">
                {field('Tiêu đề', 'title', 'col-span-2', DOC_TITLE[doc.kind])}
                <Field label="Số"><Input aria-label="Số" value={doc.doc_no} onChange={(e) => set('doc_no', e.target.value)} /></Field>
                <Field label="Ngày"><Input type="date" aria-label="Ngày" value={doc.date} onChange={(e) => { const v = e.target.value; if (v) setDoc((d) => withDocDate(d, projectKind, v)); }} /></Field>
                {field('Chủ đầu tư', 'owner', 'col-span-2 sm:col-span-1')}
                {field('Hạng mục', 'scope', 'col-span-2 sm:col-span-1')}
                {field('Địa chỉ', 'address', 'col-span-2')}
                {field('Căn cứ hợp đồng', 'basis', 'col-span-2', 'Hợp đồng số 03 - XDHT ngày 08/03/2025')}
              </fieldset>
            </Card>
            {summary}
          </div>
          {section('up')}
          {section('down')}
          <Note>File tải về và bản in chỉ có các cột của khách. Khối lượng, đơn giá sửa ở đây không làm đổi chi phí, chấm công hay lợi nhuận trong app.</Note>
        </>
      )}
      {filesOpen ? <ProjectFilesSheet projectId={doc.project_id} projectName={projectName} onClose={() => setFilesOpen(false)} /> : null}
      <PrintCopy doc={paper} />
      <CostPicker tab={pick} setTab={setPick} data={report} projectId={doc.project_id} names={names} prices={prices} used={used}
        onAdd={(g, items) => setDoc((d) => ({ ...d, lines: { ...d.lines, up: insertIntoGroup(d.lines.up, g, items) } }))} />
      <Sheet open={!!refresh} onOpenChange={(o) => { if (!o) setRefresh(null); }} title="Lấy lại số từ chi phí" wide
        footer={<><Button variant="primary" className="flex-1" disabled={!refresh?.on.size} onClick={applyRefresh}>Áp dụng {refresh?.on.size ?? 0} thay đổi</Button><Button onClick={() => setRefresh(null)}>Hủy</Button></>}>
        <Note>Chỉ dòng được tích mới đổi. Dòng đã sửa tay không tích sẵn.</Note>
        <div className="overflow-hidden rounded-lg border border-line-soft">
          {[...(refresh?.meta ?? []).map((m) => ({ key: m.key as string, title: m.label, tag: '', before: m.before, after: m.after })),
            ...(refresh?.lines ?? []).map((l) => ({ key: l.key, title: l.name, tag: l.kind === 'new' ? 'mới' : l.kind === 'gone' ? 'không còn trong chi phí → xóa dòng' : l.edited ? 'đã sửa tay' : '', before: l.before, after: l.after }))].map((x) => (
            <div key={x.key} className="flex items-center gap-3 border-b border-line-soft px-3 py-2 last:border-b-0">
              <div className="min-w-0 flex-1"><Checkbox checked={!!refresh?.on.has(x.key)} onChange={(v) => setRefresh((r) => { if (!r) return r; const on = new Set(r.on); if (v) on.add(x.key); else on.delete(x.key); return { ...r, on }; })}
                label={<>{x.title}{x.tag ? <small className="block font-normal text-warn">{x.tag}</small> : null}</>} /></div>
              <span className="num shrink-0 text-right text-[12.5px]"><span className="text-muted">{formatMoney(x.before)}</span> → <b>{formatMoney(x.after)}</b></span>
            </div>
          ))}
        </div>
      </Sheet>
      <ConfirmDialog open={asking} onOpenChange={setAsking} title="Xóa bảng quyết toán?" danger busy={del.isPending} confirmLabel="Xóa" message={<>Bảng {doc.doc_no} của {projectName} sẽ vào Thùng rác, khôi phục lại được.</>} onConfirm={remove} />
    </>
  );
}
