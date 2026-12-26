// Bố cục điện thoại (<640px): đầu trang (tên + chọn năm), nội dung dạng thẻ,
// thanh dưới: Công trình, Chấm công, Trợ lý AI (giữa), Chi phí, Thêm — mục bị ẩn thì mục kế tiếp lên thay (nav.ts phoneTabs)
import { useMemo, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Button, Icon } from '@/components/ui/button';
import { PhoneSlots } from '@/components/ui/phone';
import { pageLabel } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import { useAccess } from './auth';
import { OfflineBanner } from './connection';
import { CommandPalette, useGlobalSearchState } from './CommandPalette';
import { useSearchFocus } from './search-intent';
import { AI_TAB, findByPath, isDimmed, PHONE_MORE_PATH, phoneTabs, type PhoneTile } from './nav';
import { PreviewBanner, ReadOnlyBanner } from './ReadOnlyBanner';
import { YearPicker } from './TopBarParts';
import { includesThisYear, useYears } from './year';

export function PhoneShell() {
  const access = useAccess();
  const { pathname, state } = useLocation() as { pathname: string; state: { back?: string } | null };
  const navigate = useNavigate();
  const search = useGlobalSearchState(false);
  useSearchFocus();

  const found = findByPath(pathname);
  // Tab con "Nhập" ở thanh dưới: tiêu đề là "Nhập chi phí"; các tab con khác: tên tab (dải tab con nằm ngay dưới)
  const title = pathname === PHONE_MORE_PATH ? 'Thêm' : pathname === '/doi-mat-khau' ? 'Đổi mật khẩu'
    : found?.sub?.key === 'nhap' ? 'Nhập chi phí'
    // Danh bạ, Thiết bị mở thẳng từ trang Thêm nên lấy tên của chính nó, không phải "Cài Đặt"
    : found?.item.key === 'caidat' && found.sub ? found.sub.label : (found?.item.label ?? '');
  // Trang Thêm: tên + vai trò; trang khác: ô chọn năm ngay trên đầu (điện thoại trước đây không đổi được năm)
  const isMore = pathname === PHONE_MORE_PATH;
  const hasThisYear = includesThisYear(useYears().years);
  const bar = phoneTabs(access.permissions);
  const inTab = (t: PhoneTile) => pathname === t.path || pathname.startsWith(`${t.path}/`);
  const active = [...bar.left, ...bar.right].find(inTab);
  const current = active?.key ?? (pathname === AI_TAB.path ? 'ai' : 'more');
  const isMain = isMore || current === 'ai' || (!!active && !pathname.startsWith('/cong-trinh/') && !state?.back);
  const backTo = state?.back ?? (pathname.startsWith('/cong-trinh/') ? '/cong-trinh' : PHONE_MORE_PATH);
  // Chỗ cho trang đặt tên, nút phụ (góc phải đầu trang) và nút chính (ngay trên thanh dưới) — components/ui/phone.tsx
  const [pageTitle, setTitle] = useState<string | null>(null);
  const [action, setAction] = useState<HTMLElement | null>(null);
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  const slots = useMemo(() => ({ action, header: headerSlot, setTitle }), [action, headerSlot]);
  const plain = 'border-transparent bg-transparent text-fg';
  const tab = (t: PhoneTile) => (
    <Link
      key={t.key}
      to={t.path}
      data-bottom={t.key}
      aria-current={current === t.key ? 'page' : undefined}
      className={cn('grid min-w-0 content-center justify-items-center gap-0.5 text-[12px] font-medium text-muted aria-[current=page]:font-semibold aria-[current=page]:text-accent', isDimmed(t.key, hasThisYear) && 'opacity-45')}
    >
      <Icon name={t.icon} className="!text-[24px]" />
      <span className="max-w-full truncate">{t.label}</span>
    </Link>
  );

  return (
    <PhoneSlots.Provider value={slots}>
      <div data-layout="phone" className="flex h-dvh flex-col">
        <header className={cn('flex shrink-0 items-center gap-1.5 border-b border-line bg-surface pt-[max(8px,env(safe-area-inset-top))] pr-2 pb-2', isMain ? 'pl-4' : 'pl-1')}>
          {isMain ? null : (
            <Button size="icon" aria-label="Quay lại" className={plain} onClick={() => navigate(backTo)}>
              <Icon name="arrow_back" className="!text-[22px]" />
            </Button>
          )}
          <h1 className={cn('m-0 min-w-0 flex-1 font-bold', isMain ? 'truncate text-[20px] leading-snug' : 'line-clamp-2 text-[17px] leading-[1.35]')} data-testid={pageTitle ? 'project-title' : undefined}>{pageTitle ?? pageLabel(title)}</h1>
          <div ref={setHeaderSlot} className="flex shrink-0 items-center empty:hidden" />
          {isMore ? null : <YearPicker compact tiny />}
          <Button size="icon" aria-label="Tìm" className={plain} onClick={() => search.onOpenChange(true)} data-testid="open-search">
            <Icon name="search" className="!text-[22px]" />
          </Button>
        </header>

        {/* [&>*]:shrink-0 — khung là cột co giãn có cuộn: không có dòng này thì khối cao cố định bị bóp khi trang dài */}
        {/* [&>label]:flex-none — ô tìm đứng riêng một hàng không bị kéo cao khi trang ngắn */}
        <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-4 pt-3 pb-5 [&>*]:shrink-0 [&>label]:flex-none">
          <OfflineBanner />
          <PreviewBanner />
          <ReadOnlyBanner />
          <Outlet />
        </main>

        <div ref={setAction} className="shrink-0 empty:hidden" />
        <nav
          aria-label="Thanh dưới"
          className="grid shrink-0 auto-cols-fr grid-flow-col border-t border-line bg-surface pb-[env(safe-area-inset-bottom)] [&>*]:h-[62px]"
        >
          {bar.left.map(tab)}
          {bar.ai ? (
            <Link
              to={AI_TAB.path}
              data-bottom="ai"
              aria-label="Trợ lý AI"
              aria-current={current === 'ai' ? 'page' : undefined}
              className="grid min-w-0 content-center justify-items-center gap-0.5 text-[12px] font-medium text-muted aria-[current=page]:font-semibold aria-[current=page]:text-accent"
            >
              <span className="grid h-[28px] w-[46px] place-items-center rounded-full bg-accent text-accent-fg"><Icon name="auto_awesome" className="!text-[22px]" /></span>
              Trợ lý AI
            </Link>
          ) : null}
          {bar.right.map(tab)}
          {tab({ key: 'more', path: PHONE_MORE_PATH, icon: 'apps', label: 'Thêm' })}
        </nav>
        <CommandPalette {...search} />
      </div>
    </PhoneSlots.Provider>
  );
}
