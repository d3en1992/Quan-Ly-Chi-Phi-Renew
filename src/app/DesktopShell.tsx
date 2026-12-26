// Bố cục máy tính (≥1024: menu trái đầy đủ chữ) và máy tính bảng / Z Fold mở (640–1023: menu cột biểu tượng)
import { Fragment } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { Icon } from '@/components/ui/button';
import { pageLabel } from '@/components/ui/misc';
import { cn } from '@/lib/utils';
import { useAccess } from './auth';
import { ConnectionBadge, OfflineBanner } from './connection';
import { CommandPalette, useGlobalSearchState } from './CommandPalette';
import { useSearchFocus } from './search-intent';
import { isDimmed, visibleTabs, type NavItem } from './nav';
import { AccountMenu, YearPicker } from './TopBarParts';
import { includesThisYear, useYears } from './year';
import { PreviewBanner, ReadOnlyBanner } from './ReadOnlyBanner';

/** Máy tính: biểu tượng + chữ một hàng. Máy tính bảng: biểu tượng trên, chữ nhỏ dưới (cột 92px) */
function SideLink({ item, compact }: { item: NavItem; compact: boolean }) {
  const { pathname } = useLocation();
  const active = pathname === item.path || pathname.startsWith(item.path + '/');
  const label = pageLabel(item.label);
  const dimmed = isDimmed(item.key, includesThisYear(useYears().years));
  return (
    <Link
      to={item.path}
      title={dimmed ? `${label}: chỉ có ở năm hiện tại` : label}
      data-dimmed={dimmed || undefined}
      aria-label={compact && item.rail ? label : undefined}
      aria-current={active ? 'page' : undefined}
      data-nav={item.key}
      className={cn(
        'flex min-w-0 shrink-0 items-center rounded-lg font-medium text-muted hover:bg-surface-2 hover:text-fg',
        compact ? 'h-[58px] w-full flex-col justify-center gap-px px-0.5 text-center text-[12px] leading-[1.35]' : 'h-[38px] w-full gap-2.5 px-2.5 text-[14px]',
        dimmed && 'opacity-45',
        active && 'bg-accent-soft font-semibold text-accent hover:bg-accent-soft hover:text-accent',
      )}
    >
      <Icon name={item.icon} className="shrink-0" />
      <span className={compact ? 'line-clamp-2' : 'truncate'}>{compact ? item.rail ?? label : label}</span>
    </Link>
  );
}

export function DesktopShell({ compact }: { compact: boolean }) {
  const access = useAccess();
  const tabs = visibleTabs(access.permissions);
  // Cài Đặt nằm riêng ở cuối menu
  const main = tabs.filter((t) => t.key !== 'caidat');
  const settings = tabs.find((t) => t.key === 'caidat');
  const search = useGlobalSearchState(true);
  useSearchFocus();
  const companyShort = access.company.short_name ?? access.company.name;

  return (
    <div
      data-layout={compact ? 'tablet' : 'desktop'}
      className={cn('grid h-dvh', compact ? 'grid-cols-[92px_minmax(0,1fr)]' : 'grid-cols-[200px_minmax(0,1fr)]')}
    >
      <aside
        aria-label="Menu chính"
        className={cn(
          'no-scrollbar flex flex-col gap-0.5 overflow-y-auto border-r border-line bg-surface',
          compact ? 'px-1.5 py-3' : 'px-2.5 py-3.5',
        )}
      >
        <div className={cn('flex items-center', compact ? 'justify-center pb-2' : 'gap-2.5 px-1.5 pb-3.5')}>
          {/* Logo công ty (Danh mục) nếu có, không thì logo app mới (cùng ảnh với icon tab / icon cài app) */}
          <img src={access.company.logo_url || '/pwa-192x192.png'} alt="" className="size-9 shrink-0 rounded-lg object-cover" />
          {compact ? null : (
            <div className="min-w-0">
              <b className="block truncate text-sm leading-snug" title={companyShort}>{companyShort}</b>
              <small className="block truncate text-[12px] text-muted" title="Quản lý chi phí công trình">Chi phí công trình</small>
            </div>
          )}
        </div>
        <nav className="flex flex-col gap-0.5">
          {main.map((i, n) => (
            <Fragment key={i.key}>
              {/* Đường ngăn nhóm: chỉ có giữa hai nhóm còn tab hiện, nên ẩn hết một nhóm thì đường kẻ cũng mất */}
              {n > 0 && main[n - 1]!.group !== i.group ? <hr data-nav-sep className={cn('w-full border-0 border-t border-line-soft', compact ? 'my-1' : 'my-2')} /> : null}
              <SideLink item={i} compact={compact} />
            </Fragment>
          ))}
        </nav>
        <div className="flex-1" />
        {settings ? <SideLink item={settings} compact={compact} /> : null}
      </aside>

      <div className="flex min-w-0 flex-col overflow-hidden">
        <div
          className={cn(
            'flex h-[60px] shrink-0 items-center gap-2.5 border-b border-line bg-surface',
            compact ? 'px-5' : 'px-6',
          )}
        >
          <button
            type="button"
            onClick={() => search.onOpenChange(true)}
            data-testid="open-search"
            className="flex h-9 min-w-0 flex-[0_1_400px] items-center gap-2 rounded-lg bg-surface-2 px-2.5 text-left text-[14px] text-muted max-lg:h-11"
          >
            <Icon name="search" />
            <span className="truncate">Tìm công trình, hóa đơn, công nhân</span>
            {compact ? null : (
              <kbd className="ml-auto rounded border border-line bg-surface px-1.5 font-[inherit] text-[12px]">Ctrl K</kbd>
            )}
          </button>
          <div className="flex-1" />
          <ConnectionBadge compact={compact} />
          <YearPicker compact={compact} />
          <AccountMenu compact={compact} />
        </div>
        <main className={cn('flex min-w-0 flex-1 flex-col gap-4 overflow-y-auto', compact ? 'px-5 pt-5 pb-7' : 'px-6 pt-5 pb-7')}>
          <OfflineBanner />
          <PreviewBanner />
          <ReadOnlyBanner />
          <Outlet />
        </main>
      </div>
      <CommandPalette {...search} />
    </div>
  );
}
