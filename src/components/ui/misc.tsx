// Các mảnh giao diện nhỏ theo mẫu: thẻ, nhãn (pill), tiêu đề trang, subtab, ghi chú, trạng thái tải / trống / lỗi
import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import { Button, Icon } from './button';

export type Tone = 'good' | 'bad' | 'warn' | 'accent' | 'neutral';
const toneClass: Record<Tone, string> = {
  good: 'bg-good-soft text-good',
  bad: 'bg-bad-soft text-bad',
  warn: 'bg-warn-soft text-warn',
  accent: 'bg-accent-soft text-accent',
  neutral: 'bg-surface-2 text-muted',
};

export function Pill({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap max-sm:px-2.5 max-sm:text-[12px]',
        toneClass[tone],
      )}
    >
      {children}
    </span>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <section className={cn('min-w-0 rounded-[var(--r)] border border-line bg-surface', className)}>{children}</section>;
}

export function CardHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center gap-2.5 border-b border-line-soft px-4 py-3 max-sm:gap-x-2 max-sm:gap-y-1 max-sm:px-3.5">
      <h3 className="m-0 text-sm font-bold max-sm:text-[16px] max-sm:font-semibold">{title}</h3>
      {sub ? <small className="text-muted">{sub}</small> : null}
      <div className="flex-1" />
      {actions}
    </header>
  );
}

/** Tiêu đề trang. Điện thoại: tên trang đã nằm trên đầu trang nên ở đây ẩn, chỉ còn nút (nếu có) */
export function PageHeader({ title, sub, actions }: { title: string; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className={cn('flex flex-wrap items-end gap-x-4 gap-y-3', !actions && 'max-sm:hidden')}>
      <div className="min-w-0 max-sm:hidden">
        <h2 className="m-0 text-[21px] font-bold tracking-[-.015em]">{title}</h2>
        {sub ? <p className="mt-0.5 mb-0 text-[13px] text-muted">{sub}</p> : null}
      </div>
      <div className="flex-1 max-sm:hidden" />
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

const KEEP_UPPER = /^(NCC|HĐ|QT|TP|CN|AI|CT|ĐVT|CP|KL)$/;
/** "SỔ CHẤM CÔNG" → "Sổ chấm công", giữ chữ viết tắt (điện thoại: tên tab viết thường dễ đọc hơn) */
export function sentenceCase(label: string): string {
  if (label !== label.toLocaleUpperCase('vi')) return label;
  return label.split(' ').map((w, i) => (KEEP_UPPER.test(w) ? w : i ? w.toLocaleLowerCase('vi') : w.charAt(0) + w.slice(1).toLocaleLowerCase('vi'))).join(' ');
}

/** "Thầu Phụ & NCC" → "Thầu phụ & NCC" (tên trang trên điện thoại). Chữ sau dấu & giữ hoa. */
export function pageLabel(label: string): string {
  const words = label.split(' ');
  return words.map((w, i) => (i && words[i - 1] !== '&' && !KEEP_UPPER.test(w) ? w.charAt(0).toLocaleLowerCase('vi') + w.slice(1) : w)).join(' ');
}

/** Tab con. Điện thoại: dải trắng tràn 2 mép, dính trên cùng khi cuộn, vuốt ngang nếu nhiều tab, tên viết thường; tên đầy đủ vẫn ở aria-label. */
export function SubTabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { key: T; label: string; short?: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  // Tab đang mở nằm ngoài mép (điện thoại): cuộn ngang dải tab cho thấy, không cuộn trang
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current, el = b?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (b && el && (el.offsetLeft < b.scrollLeft || el.offsetLeft + el.offsetWidth > b.scrollLeft + b.clientWidth)) b.scrollLeft = el.offsetLeft - 40;
  }, [value]);
  return (
    <div ref={box} role="tablist" className="no-scrollbar flex shrink-0 gap-0.5 overflow-x-auto border-b border-line max-sm:sticky max-sm:-top-3 max-sm:z-20 max-sm:-mx-4 max-sm:bg-surface max-sm:px-2 max-sm:first:-mt-3 sm:flex-wrap sm:gap-1 sm:overflow-visible">
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          type="button"
          aria-selected={value === t.key}
          aria-label={t.label}
          onClick={() => onChange(t.key)}
          className="-mb-px h-11 shrink-0 border-b-2 border-transparent px-3 text-[14.5px] font-medium whitespace-nowrap text-muted aria-selected:border-accent aria-selected:font-semibold aria-selected:text-accent sm:h-auto sm:py-2 sm:text-[13px] sm:font-semibold sm:tracking-[.02em]"
        >
          <span className="sm:hidden">{sentenceCase(t.short ?? t.label)}</span>
          <span className="hidden sm:inline">{t.label}</span>
        </button>
      ))}
    </div>
  );
}

export function Note({ children, icon = 'info' }: { children: ReactNode; icon?: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-accent-soft px-3 py-2.5 text-[12.5px] text-fg max-sm:text-[13px]">
      <Icon name={icon} className="text-[18px] text-accent" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function LoadingState({ label = 'Đang tải…' }: { label?: string }) {
  return (
    <div role="status" className="flex items-center justify-center gap-2 p-8 text-[13px] text-muted">
      <span className="size-4 animate-spin rounded-full border-2 border-line border-t-accent" />
      {label}
    </div>
  );
}

export function EmptyState({ icon = 'inbox', title, children }: { icon?: string; title: string; children?: ReactNode }) {
  return (
    <div className="grid min-w-0 justify-items-center gap-1 p-8 text-center max-sm:px-4">
      <Icon name={icon} className="text-[32px] text-faint" />
      <b className="text-sm max-sm:text-[16px] max-sm:font-semibold">{title}</b>
      {children ? <div className="grid min-w-0 justify-items-center gap-1 text-[13px] text-muted max-sm:text-[14px]">{children}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    <div role="alert" className="grid justify-items-center gap-2 p-8 text-center">
      <Icon name="error" className="text-[32px] text-bad" />
      <b className="text-sm">Có lỗi khi tải dữ liệu</b>
      <div className="max-w-md text-[13px] break-words text-muted">{msg}</div>
      {onRetry ? (
        <Button size="sm" onClick={onRetry}>
          <Icon name="refresh" />
          Thử lại
        </Button>
      ) : null}
    </div>
  );
}
