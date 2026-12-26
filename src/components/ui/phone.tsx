// KHUÔN RIÊNG CỦA ĐIỆN THOẠI (<640px), theo bản mẫu thiet-ke/dong-bo (đưa vào app 26/12/2026). Mọi màn điện thoại đi qua đây để không lệch nhau:
//  • PhoneAction        nút chính của trang, luôn nằm cố định ngay trên thanh dưới
//  • PhoneHeaderActions nút phụ của trang (⋮, hướng dẫn…) nằm ở góc phải đầu trang
//  • usePhoneTitle      trang tự đặt tên trên đầu trang (vd tên công trình)
//  • MobileList         danh sách: MỘT khung, các dòng ngăn bằng kẻ mảnh (MobileCard đặt trong này tự bỏ viền)
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';

type Slots = { action: HTMLElement | null; header: HTMLElement | null; setTitle: (t: string | null) => void };
export const PhoneSlots = createContext<Slots>({ action: null, header: null, setTitle: () => {} });

/** Nút chính của trang. Ngoài khung điện thoại thì không vẽ gì. `note` = 1 dòng nhỏ trên nút (vd "Có thay đổi chưa lưu") */
export function PhoneAction({ children, note }: { children: ReactNode; note?: ReactNode }) {
  const { action } = useContext(PhoneSlots);
  if (!action) return null;
  return createPortal(
    <div data-testid="phone-action" className="grid gap-1.5 border-t border-line bg-surface px-4 pt-2 pb-2">
      {note ? <div className="text-center text-[12.5px] text-muted">{note}</div> : null}
      <div className="flex gap-2 [&>button]:h-12 [&>button]:min-w-0 [&>button]:flex-1 [&>button]:rounded-lg [&>button]:px-2 [&>button]:text-[16px] max-[380px]:[&>button:not(:only-child)]:text-[15px] [&>button]:font-semibold">{children}</div>
    </div>, action);
}

export function PhoneHeaderActions({ children }: { children: ReactNode }) {
  const { header } = useContext(PhoneSlots);
  return header ? createPortal(children, header) : null;
}

export function usePhoneTitle(title: string | null) {
  const { setTitle } = useContext(PhoneSlots);
  useEffect(() => { setTitle(title); return () => setTitle(null); }, [title, setTitle]);
}

export const InMobileList = createContext(false);

/** `bare`: đặt trong thẻ (Card) đã có viền sẵn · `title`: hàng tên nhóm nền xám (vd tên công trình, loại công trình) */
export function MobileList({ children, title, count, bare, className, testId }: { children: ReactNode; title?: ReactNode; count?: ReactNode; bare?: boolean; className?: string; testId?: string }) {
  return (
    <InMobileList.Provider value={true}>
      <div data-testid={testId} data-mobile-list="" className={cn('min-w-0 shrink-0 divide-y divide-line-soft overflow-hidden bg-surface', bare ? 'first:rounded-t-[11px] last:rounded-b-[11px]' : 'rounded-xl border border-line', className)}>
        {title ? (
          <div className="flex items-center justify-between gap-3 bg-surface-2 px-3.5 py-2 text-[13px] font-semibold text-muted">
            <span className="min-w-0 truncate">{title}</span>{count !== undefined ? <span className="num shrink-0 font-medium">{count}</span> : null}
          </div>
        ) : null}
        {children}
      </div>
    </InMobileList.Provider>
  );
}
