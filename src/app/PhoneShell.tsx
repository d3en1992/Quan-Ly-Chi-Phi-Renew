// Bố cục điện thoại (<640px): đầu trang (tên + chọn năm), nội dung dạng thẻ,
// thanh dưới: Công trình, Chấm công, Trợ lý AI (giữa, nhô lên), Chi phí, Thêm — mục bị ẩn thì mục kế tiếp lên thay (nav.ts phoneTabs)
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { Button, Icon } from '@/components/ui/button';
import { AiBadge } from '@/components/ui/ai-badge';
import { useAccess } from './auth';
import { OfflineBanner } from './connection';
import { CommandPalette, useGlobalSearchState } from './CommandPalette';
import { useSearchFocus } from './search-intent';
import { AI_TAB, findByPath, PHONE_MORE_PATH, phoneTabs, type PhoneTile } from './nav';
import { PreviewBanner, ReadOnlyBanner } from './ReadOnlyBanner';
import { YearPicker } from './TopBarParts';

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
  const bar = phoneTabs(access.permissions);
  const inTab = (t: PhoneTile) => pathname === t.path || pathname.startsWith(`${t.path}/`);
  const active = [...bar.left, ...bar.right].find(inTab);
  const current = active?.key ?? (pathname === AI_TAB.path ? 'ai' : 'more');
  const isMain = isMore || current === 'ai' || (!!active && !pathname.startsWith('/cong-trinh/') && !state?.back);
  const backTo = state?.back ?? (pathname.startsWith('/cong-trinh/') ? '/cong-trinh' : PHONE_MORE_PATH);
  const tab = (t: PhoneTile) => (
    <NavLink
      key={t.key}
      to={t.path}
      data-bottom={t.key}
      aria-current={current === t.key ? 'page' : undefined}
      className="flex min-w-0 flex-col items-center gap-0.5 py-1 text-[10.5px] font-medium text-muted aria-[current=page]:font-bold aria-[current=page]:text-accent"
    >
      <Icon name={t.icon} className="text-[23px]" />
      <span className="max-w-full truncate">{t.label}</span>
    </NavLink>
  );

  return (
    <div data-layout="phone" className="flex h-dvh flex-col">
      <header className="flex items-center gap-2 border-b border-line bg-surface px-3.5 pt-[max(8px,env(safe-area-inset-top))] pb-2">
        {isMain ? null : (
          <Button size="icon" aria-label="Quay lại" onClick={() => navigate(backTo)}>
            <Icon name="arrow_back" />
          </Button>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="m-0 truncate text-[17px] leading-tight font-bold">{title}</h1>
        </div>
        {isMore ? null : <YearPicker compact tiny />}
        <Button size="icon" aria-label="Tìm" onClick={() => search.onOpenChange(true)} data-testid="open-search">
          <Icon name="search" />
        </Button>
      </header>

      {/* [&>*]:shrink-0 — khung là cột co giãn có cuộn: không có dòng này thì nút / khối cao cố định (h-12…) bị bóp
          còn bằng chiều cao chữ khi trang dài (nút "Lưu chi phí" từng bị dẹp vì vậy) */}
      {/* [&>label]:flex-none — ô tìm đứng riêng một hàng không bị kéo cao khi trang ngắn */}
      <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-3.5 pt-3 pb-24 [&>*]:shrink-0 [&>label]:flex-none">
        <OfflineBanner />
        <PreviewBanner />
        <ReadOnlyBanner />
        <Outlet />
      </main>


      <nav
        aria-label="Thanh dưới"
        className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-line bg-surface px-1 pt-1 pb-[calc(6px+env(safe-area-inset-bottom))]"
      >
        {bar.left.map(tab)}
        {bar.ai ? (
          <NavLink
            to={AI_TAB.path}
            data-bottom="ai"
            aria-label="Trợ lý AI"
            aria-current={current === 'ai' ? 'page' : undefined}
            className="-mt-5 flex flex-col items-center gap-0.5 text-[10.5px] font-bold text-[#7c3aed] dark:text-[#a78bfa]"
          >
            <AiBadge size={52} className="rounded-full ring-4 ring-surface" />
            Trợ lý AI
          </NavLink>
        ) : null}
        {bar.right.map(tab)}
        {tab({ key: 'more', path: PHONE_MORE_PATH, icon: 'apps', label: 'Thêm' })}
      </nav>
      <CommandPalette {...search} />
    </div>
  );
}
