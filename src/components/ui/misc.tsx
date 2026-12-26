// Các mảnh giao diện nhỏ theo mẫu: thẻ, nhãn (pill), tiêu đề trang, subtab, ghi chú, trạng thái tải / trống / lỗi
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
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
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[12px] font-semibold whitespace-nowrap',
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
    <header className="flex flex-wrap items-center min-h-[52px] gap-2 border-b border-line-soft px-4 py-2 max-sm:min-h-0 max-sm:py-3 max-sm:gap-x-2 max-sm:gap-y-1 max-sm:px-3.5">
      <h3 className="m-0 text-[16px] font-semibold">{title}</h3>
      {sub ? <small className="text-[13px] text-muted">{sub}</small> : null}
      <div className="flex-1" />
      {actions}
    </header>
  );
}

/** Khung tab có tab con (TabbedPage) đặt tên tab + chỗ để nút ở hàng đầu, dải tab con ngay dưới. Trang bên trong gửi nút lên đây. */
export const PageHeadSlot = createContext<{ el: HTMLElement | null } | null>(null);

/** Hàng đầu trang: tên bên trái, nút bên phải — cùng một chỗ ở mọi trang (≥640) */
export function PageHead({ title, sub, onBack, children }: { title: ReactNode; sub?: ReactNode; onBack?: () => void; children?: ReactNode }) {
  return (
    <div className="grid shrink-0 gap-1.5" data-page-head="">
      <div className="flex min-h-9 flex-wrap items-center gap-2 max-lg:min-h-11">
        {onBack ? <Button size="icon" variant="ghost" className="-ml-2 text-fg" aria-label="Quay lại" onClick={onBack}><Icon name="arrow_back" /></Button> : null}
        <h2 className="m-0 mr-auto min-w-0 text-[22px] leading-tight font-bold">{title}</h2>
        {children}
      </div>
      {sub ? <div data-page-sub="" className="text-[14px] text-muted">{sub}</div> : null}
    </div>
  );
}

/**
 * Tiêu đề trang + nút. Nằm trong khung có tab con thì tên tab đã ở hàng đầu: chỉ đưa nút lên đó, không lặp tiêu đề.
 * `own` = trang con có tên riêng (vd đang mở 1 bảng quyết toán): giữ hàng tiêu đề của mình.
 * Điện thoại: tên trang đã nằm trên đầu trang nên ở đây chỉ còn nút (nếu có).
 */
export function PageHeader({ title, sub, actions, own = false, onBack }: { title: string; sub?: ReactNode; actions?: ReactNode; own?: boolean; onBack?: () => void }) {
  const head = useContext(PageHeadSlot);
  if (head && !own) return actions && head.el ? createPortal(actions, head.el) : null;
  // Điện thoại (<640): chỉ còn hàng nút, không có nút thì ẩn cả khối
  return (
    <div className={cn('contents', actions ? 'max-sm:[&_h2]:hidden max-sm:[&_[data-page-sub]]:hidden max-sm:[&_[aria-label="Quay lại"]]:hidden' : 'max-sm:hidden')}>
      <PageHead title={own ? title : pageLabel(title)} sub={sub} onBack={onBack}>{actions}</PageHead>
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

/**
 * Tab con. Điện thoại: dải trắng tràn 2 mép, dính trên cùng khi cuộn, vuốt ngang nếu nhiều tab. Tên viết thường; tên đầy đủ vẫn ở aria-label.
 * `seg` = tab nằm BÊN TRONG một tab con (Danh bạ: Khách hàng / Công nhân…): vẽ thành nút chọn, để không có 2 dải tab chồng nhau.
 */
export function SubTabs<T extends string>({ tabs, value, onChange, seg = false }: {
  tabs: { key: T; label: string; short?: string }[];
  value: T;
  onChange: (v: T) => void;
  seg?: boolean;
}) {
  // Tab đang mở nằm ngoài mép (điện thoại): cuộn ngang dải tab cho thấy, không cuộn trang
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = box.current, el = b?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (b && el && (el.offsetLeft < b.scrollLeft || el.offsetLeft + el.offsetWidth > b.scrollLeft + b.clientWidth)) b.scrollLeft = el.offsetLeft - 40;
  }, [value]);
  return (
    <div ref={box} role="tablist" className={cn('no-scrollbar flex shrink-0 gap-0.5 overflow-x-auto border-b border-line max-sm:sticky max-sm:-top-3 max-sm:z-20 max-sm:-mx-4 max-sm:bg-surface max-sm:px-2 max-sm:first:-mt-3',
      seg ? 'sm:h-9 sm:w-fit sm:max-w-full sm:rounded-lg sm:border-0 sm:bg-surface-2 sm:p-0.5 sm:max-lg:h-11' : 'sm:-mt-2 sm:gap-1')}>
      {tabs.map((t) => (
        <button
          key={t.key}
          role="tab"
          type="button"
          aria-selected={value === t.key}
          aria-label={t.label}
          onClick={() => onChange(t.key)}
          className={cn('-mb-px h-11 shrink-0 sm:mb-0 border-b-2 border-transparent px-3 text-[14.5px] font-medium whitespace-nowrap text-muted aria-selected:border-accent aria-selected:font-semibold aria-selected:text-accent sm:text-[14px]',
            seg && 'sm:h-full sm:rounded-md sm:border-0 sm:aria-selected:bg-surface sm:aria-selected:text-fg sm:aria-selected:shadow-sm')}
        >
          <span className="sm:hidden">{sentenceCase(t.short ?? t.label)}</span>
          <span className="hidden sm:inline">{sentenceCase(t.label)}</span>
        </button>
      ))}
    </div>
  );
}

export function Note({ children, icon = 'info' }: { children: ReactNode; icon?: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-accent-soft px-3.5 py-2.5 text-[13px] text-fg">
      <Icon name={icon} className="text-[18px] text-accent" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Phím tắt / cách nhập: cất gọn thành một dòng, bấm mới xổ ra */
export function KeyHelp({ title = 'Phím tắt trong bảng', children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <details className={cn('shrink-0 text-[13px] text-muted [&_kbd]:rounded-[5px] [&_kbd]:border [&_kbd]:border-line [&_kbd]:bg-surface [&_kbd]:px-1.5 [&_kbd]:font-[inherit] [&_kbd]:text-[12px] [&_kbd]:font-semibold [&_kbd]:text-fg', className)}>
      <summary className="w-fit cursor-pointer py-1 select-none hover:text-fg">{title}</summary>
      <div className="pt-1.5 leading-relaxed">{children}</div>
    </details>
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
      <b className="text-[16px] font-semibold">{title}</b>
      {children ? <div className="grid min-w-0 justify-items-center gap-1 text-[14px] text-muted">{children}</div> : null}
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
