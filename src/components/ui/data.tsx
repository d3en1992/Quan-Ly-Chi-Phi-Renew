// Mảnh giao diện dùng chung cho các màn có số liệu (chốt ở GĐ3, các giai đoạn sau chỉ dùng lại):
// dải số tổng (KpiStrip), thanh lọc (FilterBar + FilterSelect + SearchBox), thanh ngang (HBar),
// nhãn lãi / lỗ (ProfitPill), ô tiền (Money), phân trang (Pager), thẻ dòng trên điện thoại (MobileCard), cặp số lớn (PhoneKpis),
// bảng con trên điện thoại (MiniList — thay bảng nhiều cột bị bó).
import { useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { useSearchIntent } from '@/app/search-intent';
import { formatMoney, formatShortMoney } from '@/lib/format';
import { Button, Icon } from './button';
import { Pill, type Tone } from './misc';
import { selectArrow } from './input';
import { InMobileList } from './phone';
import { Sheet } from './sheet';

export type KpiTone = 'pos' | 'neg' | '';
export type Kpi = { label: string; value: ReactNode; sub?: ReactNode; tone?: KpiTone };

const toneText = (t?: KpiTone) => (t === 'pos' ? 'text-good' : t === 'neg' ? 'text-bad' : '');

/** Dải số tổng (.kpis của mẫu): máy tính dàn ngang, hẹp thì tự xuống hàng, điện thoại 2 cột */
export function KpiStrip({ items }: { items: (Kpi | null | false)[] }) {
  const list = items.filter(Boolean) as Kpi[];
  return (
    <div className="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-[var(--r)] border border-line bg-line sm:grid-flow-col sm:auto-cols-fr sm:grid-cols-none">
      {list.map((k) => (
        <div key={k.label} className="min-w-0 max-sm:last:odd:col-span-2 bg-surface px-3 py-3 max-sm:px-3.5 max-sm:py-2.5 lg:px-3.5">
          <small className="block truncate text-[11.5px] font-medium text-muted max-sm:text-[13px] max-sm:font-normal">{k.label}</small>
          <b className={cn('num block truncate text-[16px] leading-tight font-bold max-sm:text-[clamp(14.5px,4.35vw,17px)] max-sm:leading-snug lg:text-[19px]', toneText(k.tone))}>{k.value}</b>
          <span className="block min-h-[16px] truncate text-[11.5px] text-faint max-sm:whitespace-normal max-sm:min-h-0 max-sm:text-[12.5px] max-sm:text-muted">{k.sub}</span>
        </div>
      ))}
    </div>
  );
}

export type KpiLine = { label: string; value: ReactNode; tone?: KpiTone; strong?: boolean };
/** Dải số có ô gom nhiều dòng (nhãn trái, số phải): tự xuống hàng theo bề rộng, dùng cho cả 3 khổ */
export function KpiBoard({ items }: { items: (Kpi | { key: string; lines: KpiLine[] } | null | false)[] }) {
  return (
    <div className="flex shrink-0 flex-wrap gap-px overflow-hidden rounded-[var(--r)] border border-line bg-line">
      {items.map((k) => {
        if (!k) return null;
        if ('lines' in k) return (
          <dl key={k.key} className="m-0 grid min-w-0 flex-[1.5_1_230px] content-center gap-1 bg-surface px-3 py-2.5 lg:px-3.5">
            {k.lines.map((l) => (
              <div key={l.label} className="flex items-baseline justify-between gap-2">
                <dt className={cn('truncate text-[12px] text-muted', l.strong && 'font-semibold text-fg')}>{l.label}</dt>
                <dd className={cn('num m-0 shrink-0 text-[14px] font-semibold', l.strong && 'font-bold', toneText(l.tone))}>{l.value}</dd>
              </div>
            ))}
          </dl>
        );
        return (
          <div key={k.label} className="min-w-0 flex-[1_1_150px] bg-surface px-3 py-3 xl:px-3.5">
            <small className="block truncate text-[11.5px] font-medium text-muted">{k.label}</small>
            {/* Đủ chỗ cho số hàng tỷ (13 ký tự) khi 5 ô nằm chung 1 hàng ở màn 1024–1366 */}
            <b className={cn('num block truncate text-[16px] leading-tight font-bold xl:text-[17px] 2xl:text-[19px]', toneText(k.tone))}>{k.value}</b>
            <span className="block min-h-[16px] truncate text-[11.5px] text-faint">{k.sub}</span>
          </div>
        );
      })}
    </div>
  );
}

/** Thanh lọc (.filters của mẫu) */
export function FilterBar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-wrap items-center gap-2', className)}>{children}</div>;
}

/** `group`: tên nhóm (optgroup) — mục không có nhóm hiện trước, các nhóm theo thứ tự xuất hiện */
export type Option = { value: string; label: string; group?: string };

function renderOptions(options: Option[]) {
  const plain = options.filter((o) => !o.group);
  const groups = [...new Set(options.filter((o) => o.group).map((o) => o.group!))];
  return (
    <>
      {plain.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      {groups.map((g) => (
        <optgroup key={g} label={g}>
          {options.filter((o) => o.group === g).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </optgroup>
      ))}
    </>
  );
}

/** Ô lọc có nhãn nhỏ bên trái (.f của mẫu). Giá trị '' = "Tất cả". */
export function FilterSelect({
  label, value, onChange, options, allLabel = 'Tất cả', className, selectClassName,
}: { label: string; value: string; onChange: (v: string) => void; options: Option[]; allLabel?: string | null; className?: string; selectClassName?: string }) {
  return (
    <label className={cn('inline-flex h-9 max-w-full min-w-0 items-center gap-1.5 rounded-lg border border-line bg-surface pl-2.5 text-[13px] max-sm:flex max-sm:h-11 max-sm:w-full max-sm:pl-3 max-sm:text-[16px]', className)}>
      <small className="shrink-0 text-[11.5px] text-muted max-sm:text-[13px]">{label}</small>
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        // Giãn hết phần còn lại của ô → mũi tên luôn ở mép phải (trước 26/12/2026 bị khóa 220px nên mũi tên nằm giữa ô)
        className={cn('h-full min-w-0 max-sm:flex-1 sm:max-w-[150px] lg:max-w-[220px] rounded-lg bg-transparent pr-7 font-medium text-fg focus:outline-none max-sm:pr-9', selectArrow, selectClassName)}
      >
        {allLabel !== null ? <option value="">{allLabel}</option> : null}
        {renderOptions(options)}
      </select>
    </label>
  );
}

/** Ô tìm (.f.q của mẫu) */
export function SearchBox({ value, onChange, placeholder = 'Tìm…', className }: { value: string; onChange: (v: string) => void; placeholder?: string; className?: string }) {
  // Bấm kết quả ở ô tìm chung → ô lọc của trang đích tự điền chữ (app/search-intent.ts)
  useSearchIntent((i) => { if (i.seed !== undefined) onChange(i.seed); });
  return (
    <label className={cn('inline-flex h-9 min-w-[180px] flex-1 items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 text-[13px] max-sm:h-11 max-sm:min-w-0 max-sm:px-3 max-sm:text-[16px] sm:max-w-[320px] sm:min-w-[140px] lg:min-w-[180px]', className)}>
      <Icon name="search" className="text-[18px] text-faint" />
      <input
        type="search"
        aria-label={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="h-full w-full min-w-0 flex-1 bg-transparent text-fg placeholder:text-faint focus:outline-none"
      />
    </label>
  );
}

/** Thanh ngang tỉ lệ (.bar của mẫu) */
export function HBar({ percent, tone = 'accent' }: { percent: number; tone?: 'accent' | 'good' | 'bad' }) {
  const color = tone === 'good' ? 'bg-good' : tone === 'bad' ? 'bg-bad' : 'bg-accent';
  return (
    <div className="h-2 min-w-0 overflow-hidden rounded-full bg-surface-2">
      <i className={cn('block h-full rounded-full', color)} style={{ width: `${Math.max(0, Math.min(100, percent))}%` }} />
    </div>
  );
}

/** Danh sách "tên — thanh — số" (.hb của mẫu) */
export function HBarList({ items, tone, empty = 'Không có' }: { items: { key: string; label: string; value: number; display: ReactNode }[]; tone?: 'accent' | 'good' | 'bad'; empty?: string }) {
  if (items.length === 0) return <div className="px-4 py-6 text-center text-[13px] text-muted">{empty}</div>;
  const max = Math.max(...items.map((i) => Math.abs(i.value))) || 1;
  return (
    <div className="grid grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)_auto] items-center gap-x-3 gap-y-2.5 px-4 py-3.5 text-[13px] max-sm:px-3.5 max-sm:text-[14px]">
      {items.map((i) => (
        <div key={i.key} className="contents">
          <span className="truncate max-sm:leading-snug max-sm:break-words max-sm:whitespace-normal" title={i.label}>{i.label}</span>
          <HBar percent={(Math.abs(i.value) / max) * 100} tone={tone} />
          <b className={cn('num text-right', tone === 'good' ? 'text-good' : tone === 'bad' ? 'text-bad' : '')}>{i.display}</b>
        </div>
      ))}
    </div>
  );
}

/** Nhãn "Lãi 120 tr" / "Lỗ −35 tr" (lnPill của mẫu) */
export function ProfitPill({ value }: { value: number }) {
  const n = Math.round(value);
  return <Pill tone={n >= 0 ? 'good' : 'bad'}>{(n >= 0 ? 'Lãi ' : 'Lỗ ') + formatShortMoney(n)}</Pill>;
}

/** "+1.234" / "−1.234" */
export function signedMoney(n: number): string {
  const r = Math.round(n);
  return (r > 0 ? '+' : r < 0 ? '−' : '') + formatMoney(Math.abs(r));
}

/** Ô số tiền trong bảng: 0 → gạch ngang mờ */
export function Money({ value, signed = false, className }: { value: number; signed?: boolean; className?: string }) {
  const r = Math.round(value);
  if (!r) return <span className="text-faint">—</span>;
  return <span className={cn('num', className)}>{signed ? signedMoney(r) : r < 0 ? '−' + formatMoney(-r) : formatMoney(r)}</span>;
}

/** Chia trang phía trình duyệt cho một danh sách đã lọc */
export function usePaged<T>(rows: readonly T[], pageSize: number, resetKey: unknown) {
  const [page, setPage] = useState(0);
  useEffect(() => setPage(0), [resetKey]);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages - 1);
  const slice = useMemo(() => rows.slice(current * pageSize, (current + 1) * pageSize), [rows, current, pageSize]);
  return { page: current, pages, setPage, slice, from: rows.length ? current * pageSize + 1 : 0, to: Math.min(rows.length, (current + 1) * pageSize), total: rows.length };
}

export function Pager({ from, to, total, page, pages, setPage }: { from: number; to: number; total: number; page: number; pages: number; setPage: (p: number) => void }) {
  return (
    <div className="flex items-center justify-end gap-2">
      <span className="num text-[12.5px] text-muted">{from}–{to} / {total}</span>
      <Button size="sm" aria-label="Trang trước" disabled={page <= 0} onClick={() => setPage(page - 1)}><Icon name="chevron_left" /></Button>
      <Button size="sm" aria-label="Trang sau" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}><Icon name="chevron_right" /></Button>
    </div>
  );
}

/** Thẻ một dòng dữ liệu trên điện thoại (.mcard của mẫu) */
export function MobileCard({ children, onClick }: { children: ReactNode; onClick?: () => void }) {
  const inList = useContext(InMobileList); // trong MobileList: cả danh sách chung một khung, thẻ không viền riêng
  return (
    <div
      data-mobile-card=""
      className={cn('grid gap-1 bg-surface px-3.5 py-2.5 text-[15px]', !inList && 'rounded-[var(--r)] border border-line', onClick && 'cursor-pointer active:bg-surface-2')}
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (e) => { if (e.key === 'Enter') onClick(); } : undefined}
    >
      {children}
    </div>
  );
}
export function MobileRow({ children, meta = false }: { children: ReactNode; meta?: boolean }) {
  return <div className={cn('flex min-h-6 min-w-0 items-center justify-between gap-3 [&>b]:font-semibold', meta && 'text-[13px] text-muted')}>{children}</div>;
}

export type MiniItem = {
  key: string;
  /** Dòng chính bên trái (đậm): ngày, tên… */
  title: ReactNode;
  /** Dòng phụ bên trái (nhỏ, xám, tối đa 2 dòng): nội dung, công trình… */
  sub?: ReactNode;
  /** Số bên phải (đậm) */
  value?: ReactNode;
  /** Dòng phụ bên phải (nhỏ): "còn nợ …", nhãn… */
  valueSub?: ReactNode;
  /** Ô đầu dòng (ô tích) */
  lead?: ReactNode;
  /** Nút cuối dòng (sửa / xóa) */
  trail?: ReactNode;
  onClick?: () => void;
};

/**
 * BẢNG CON TRÊN ĐIỆN THOẠI: thay cho <table> nhiều cột (bị bó, phải kéo ngang) bằng danh sách 2 cột —
 * trái là tên / ngày + dòng phụ, phải là số tiền. Luôn giãn đủ chiều ngang, chữ dài tự xuống dòng.
 * Dùng: `phone ? <MiniList items={…} /> : <div className="tbl"><table>…`.
 */
export function MiniList({ items, footer, className, testId }: {
  items: MiniItem[]; footer?: { label: ReactNode; value: ReactNode }; className?: string; testId?: string;
}) {
  return (
    <div data-testid={testId} className={cn('w-full min-w-0 overflow-hidden rounded-lg border border-line-soft bg-surface max-sm:rounded-xl max-sm:border-line', className)}>
      {items.map((it) => (
        <div
          key={it.key}
          data-mini-row=""
          className={cn('flex items-center gap-2.5 border-b border-line-soft px-3 py-2 last:border-b-0 max-sm:px-3.5 max-sm:py-2.5', it.onClick && 'cursor-pointer active:bg-surface-2')}
          onClick={it.onClick}
          role={it.onClick ? 'button' : undefined}
          tabIndex={it.onClick ? 0 : undefined}
          onKeyDown={it.onClick ? (e) => { if (e.key === 'Enter') it.onClick!(); } : undefined}
        >
          {it.lead ? <div className="shrink-0">{it.lead}</div> : null}
          <div className="min-w-0 flex-1">
            <div className="text-[13.5px] leading-snug font-semibold break-words max-sm:text-[15px]">{it.title}</div>
            {it.sub ? <div className="line-clamp-2 text-[12px] leading-snug break-words text-muted max-sm:mt-0.5 max-sm:text-[13px]">{it.sub}</div> : null}
          </div>
          {it.value !== undefined || it.valueSub ? (
            <div className="shrink-0 text-right">
              {it.value !== undefined ? <div className="num text-[13.5px] leading-snug font-semibold whitespace-nowrap max-sm:text-[15px]">{it.value}</div> : null}
              {it.valueSub ? <div className="text-[11.5px] leading-snug whitespace-nowrap text-muted max-sm:mt-0.5 max-sm:text-[13px]">{it.valueSub}</div> : null}
            </div>
          ) : null}
          {it.trail ? <div className="flex shrink-0 items-center">{it.trail}</div> : null}
        </div>
      ))}
      {footer ? (
        <div className="flex items-center justify-between gap-3 border-t border-line bg-surface-2 px-3 py-2 text-[13px] font-bold max-sm:px-3.5 max-sm:py-2.5 max-sm:text-[14.5px] max-sm:font-semibold">
          <span className="min-w-0">{footer.label}</span><span className="num shrink-0">{footer.value}</span>
        </div>
      ) : null}
    </div>
  );
}

/** Số lớn đầu màn điện thoại (.pk của mẫu): một dải liền, 2 cột, gọn để còn chỗ cho danh sách; `wide` = chiếm cả hàng */
export function PhoneKpis({ items }: { items: { label: string; value: ReactNode; sub?: ReactNode; tone?: KpiTone; wide?: boolean }[] }) {
  return (
    <div className="grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-[var(--r)] border border-line bg-line">
      {items.map((k, i) => (
        <div key={k.label} className={cn('min-w-0 bg-surface px-3.5 py-2.5', (k.wide || (i === items.length - 1 && items.length % 2 === 1)) && 'col-span-2')}>
          <small className="block truncate text-[13px] leading-tight text-muted">{k.label}</small>
          <b className={cn('num block truncate text-[clamp(14.5px,4.35vw,17px)] leading-snug font-bold', toneText(k.tone))}>{k.value}</b>
          {k.sub ? <span className="block text-[12.5px] leading-tight text-muted">{k.sub}</span> : null}
        </div>
      ))}
    </div>
  );
}

/**
 * THANH LỌC ĐIỆN THOẠI: 1 ô tìm + nút "Lọc (n)". Bấm Lọc → tấm trượt có đủ các ô lọc, mỗi ô 1 hàng → bấm "Xem kết quả".
 * Mọi trang có lọc đều dùng cái này, đừng bày ô lọc ra trang. `onClear` = bỏ hết lọc.
 */
export function PhoneFilters({ search, active, children, onClear }: { search?: ReactNode; active: number; children?: ReactNode; onClear?: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex min-w-0 shrink-0 items-center gap-2 [&>label]:max-w-none">
      {search ?? <span className="flex-1" />}
      {children ? (
        <Button aria-expanded={open} aria-label="Bộ lọc" onClick={() => setOpen(true)} className={cn('shrink-0', active > 0 && 'border-accent bg-accent-soft text-accent')}>
          <Icon name="tune" />Lọc{active > 0 ? ` (${active})` : ''}
        </Button>
      ) : null}
      <Sheet open={open} onOpenChange={setOpen} title="Lọc"
        footer={<>{active > 0 && onClear ? <Button onClick={onClear}>Bỏ lọc</Button> : null}<Button variant="primary" onClick={() => setOpen(false)}>Xem kết quả</Button></>}>
        <div className="grid gap-3" data-testid="phone-filters">{children}</div>
      </Sheet>
    </div>
  );
}

/** Nút chọn một trong vài mục (.seg của mẫu) */
export function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div className="no-scrollbar inline-flex rounded-lg border border-line bg-surface-2 p-0.5 max-sm:flex max-sm:h-11 max-sm:max-w-full max-sm:overflow-x-auto max-sm:border-transparent">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className="rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap text-muted aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm max-sm:flex-1 max-sm:text-[14px] max-sm:font-medium max-sm:aria-pressed:font-semibold"
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export type { Tone };
