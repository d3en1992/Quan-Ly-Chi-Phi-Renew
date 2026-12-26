// Bảng trượt phải (drawer) — giống .drawer của mẫu. Điện thoại: tấm trượt từ dưới lên, bo góc trên, nút chính giãn hết hàng.
import * as Dialog from '@radix-ui/react-dialog';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/utils';
import { useLayoutMode } from '@/app/useLayoutMode';
import { Button, Icon } from './button';
import { PhoneAction } from './phone';

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  /** Bảng rộng hơn (form có bảng dòng vật tư) */
  wide?: boolean;
};

const FOOTER = 'flex shrink-0 gap-2 border-t border-line px-4 py-3 max-sm:pt-2.5 max-sm:pb-[calc(10px+env(safe-area-inset-bottom))] max-sm:[&>button]:h-12 max-sm:[&>button]:text-[15px] max-sm:[&>button.bg-accent]:order-last max-sm:[&>button.bg-accent]:flex-1 [&>div.flex-1]:hidden sm:justify-end sm:[&>button]:flex-none sm:[&>button.bg-accent]:order-last sm:[&>button.text-bad]:mr-auto';
const FooterSlot = createContext<HTMLElement | null>(null);

/**
 * Hàng nút Lưu / Hủy của phiếu có thể vừa đứng trong trang vừa đứng trong tấm trượt (HĐ chính, Thu tiền, Sổ QT, HĐ thầu phụ).
 * Trong tấm trượt: đưa xuống đáy cố định như mọi phiếu khác. Đứng riêng trong trang (kết quả AI đọc): điện thoại lên thanh nút ở đáy, khổ khác nằm ngay tại chỗ.
 */
export function FormActions({ children, className }: { children: ReactNode; className?: string }) {
  const slot = useContext(FooterSlot);
  const phone = useLayoutMode() === 'phone';
  if (slot) return createPortal(children, slot);
  if (phone) return <PhoneAction>{children}</PhoneAction>;
  return <div className={cn('flex flex-wrap justify-end gap-2 border-t border-line-soft px-4 py-3', className)}>{children}</div>;
}

export function Sheet({ open, onOpenChange, title, children, footer, wide }: Props) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/20 max-sm:bg-black/50" />
        <Dialog.Content className={`fixed inset-y-0 right-0 z-50 flex h-dvh max-h-dvh w-full flex-col border-l border-line bg-surface shadow-[-12px_0_32px_rgba(0,0,0,.12)] max-sm:inset-x-0 max-sm:top-auto max-sm:bottom-0 max-sm:h-auto max-sm:max-h-[calc(100dvh-44px)] max-sm:min-h-[45dvh] max-sm:rounded-t-2xl max-sm:border-l-0 ${wide ? 'sm:w-[min(640px,100vw)] lg:w-[720px]' : 'sm:w-[440px]'}`}>
          <header className="flex shrink-0 items-center gap-2 border-b border-line-soft py-1.5 pr-1.5 pl-4">
            <Dialog.Title className="m-0 min-w-0 flex-1 text-[16px] font-semibold max-sm:text-[17px]">{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button size="icon" aria-label="Đóng" className="border-transparent bg-transparent">
                <Icon name="close" />
              </Button>
            </Dialog.Close>
          </header>
          <Dialog.Description className="sr-only">{title}</Dialog.Description>
          {/* auto-rows-max: mỗi khối giữ đủ chiều cao (khối có overflow-hidden như MiniList bị lưới ép lùn cho vừa màn → cắt mất, không vuốt được); min-h-0 + flex-1: thân cuộn được */}
          <div className="grid min-h-0 flex-1 auto-rows-max content-start gap-3 overflow-y-auto overscroll-contain p-4"><FooterSlot.Provider value={slot}>{children}</FooterSlot.Provider></div>
          {footer ? <footer className={FOOTER}>{footer}</footer> : <footer ref={setSlot} className={cn(FOOTER, 'empty:hidden')} />}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
