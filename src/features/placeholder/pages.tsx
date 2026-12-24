// Trang "không có quyền", "không tìm thấy", và các màn riêng của điện thoại (Thêm, Tổng quan, Chụp)
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '@/components/ui/button';
import { Card, EmptyState, Note } from '@/components/ui/misc';
import { useAccess, useAuth } from '@/app/auth';
import { canSeeModule, desktopOnlyNames, findSub, PHONE_HOME_SHORTCUTS, phoneMoreTiles, subPath } from '@/app/nav';
import { toggleTheme } from '@/app/theme';
import { Avatar, RenameSheet } from '@/app/TopBarParts';
import { hasLevel } from '@/lib/permissions';
import { DashboardPage } from '@/features/reports/DashboardPage';

export function BlockedPage() {
  return (
    <Card>
      <EmptyState icon="lock" title="Không có quyền xem mục này">
        Nhờ Admin mở quyền ở Cài Đặt › Phân quyền.
      </EmptyState>
    </Card>
  );
}

export function NotFoundPage() {
  return (
    <Card>
      <EmptyState icon="explore_off" title="Không tìm thấy trang">
        <Link to="/" className="text-accent">
          Về trang đầu
        </Link>
      </EmptyState>
    </Card>
  );
}

/** Điện thoại mở mục chỉ dùng trên máy tính (nav.ts `desktopOnly`) */
export function DesktopOnlyPage({ name }: { name: string }) {
  return (
    <Card>
      <EmptyState icon="computer" title={`${name}: mở trên máy tính`}>
        Mục này nhiều cột, nhiều nút nên chỉ dùng trên máy tính hoặc máy tính bảng. Dữ liệu chung một tài khoản, sửa ở máy nào cũng thấy.
      </EmptyState>
    </Card>
  );
}

/** Dải báo ở các màn điện thoại chỉ xem (Hợp đồng chính, Bảng và Sổ quyết toán) */
export function PhoneViewOnlyNote({ what }: { what: string }) {
  return <Note icon="visibility"><span data-testid="phone-view-only">Trên điện thoại chỉ xem {what}. Muốn thêm hay sửa thì mở trên máy tính.</span></Note>;
}

/** Điện thoại: "Thêm" = thẻ tài khoản + lưới các tab không nằm ở thanh dưới */
export function PhoneMorePage() {
  const access = useAccess();
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [renameOpen, setRenameOpen] = useState(false);
  const tiles = phoneMoreTiles(access.permissions);
  const locked = desktopOnlyNames(access.permissions);
  const row = 'flex w-full items-center gap-3 border-t border-line-soft px-3.5 py-3 text-left text-[14px] active:bg-surface-2';
  const rowIcon = 'text-[20px] text-muted';
  return (
    <>
      <div className="grid grid-cols-3 gap-2" data-testid="phone-more">
        {tiles.map((i) => (
          <button key={i.key} type="button" data-more={i.key} onClick={() => navigate(i.path)}
            className="flex flex-col items-center gap-1.5 rounded-xl border border-line bg-surface px-1.5 py-3.5 text-center text-xs font-medium active:bg-surface-2">
            <Icon name={i.icon} className="text-[24px] text-accent" />
            {i.label}
          </button>
        ))}
      </div>
      <div data-testid="phone-account"><Card>
        <div className="flex items-center gap-3 px-3.5 py-3">
          <Avatar name={access.profile.display_name} />
          <div className="min-w-0">
            <b className="block truncate text-[14.5px]">{access.profile.display_name}</b>
            <small className="block truncate text-xs text-muted">{access.role.name}</small>
          </div>
        </div>
        <button type="button" className={row} onClick={() => setRenameOpen(true)}><Icon name="badge" className={rowIcon} />Đổi tên hiển thị</button>
        <button type="button" className={row} onClick={() => navigate('/doi-mat-khau')}><Icon name="key" className={rowIcon} />Đổi mật khẩu</button>
        <button type="button" className={row} onClick={() => toggleTheme()}><Icon name="dark_mode" className={rowIcon} />Đổi sáng / tối</button>
        <button type="button" className={`${row} text-bad`} onClick={() => void signOut()}><Icon name="logout" className="text-[20px]" />Đăng xuất</button>
      </Card></div>
      {locked.length ? <Note icon="computer"><span data-testid="phone-locked">Mở trên máy tính: {locked.join(', ')}.</span></Note> : null}
      <RenameSheet key={renameOpen ? 'open' : 'closed'} open={renameOpen} onOpenChange={setRenameOpen} current={access.profile.display_name} />
    </>
  );
}

/** Điện thoại: Tổng quan = số liệu Dashboard (nếu có quyền xem) + lối tắt các việc hay làm */
export function PhoneHomePage() {
  const access = useAccess();
  const navigate = useNavigate();
  const canDashboard = hasLevel(access.permissions, 'dashboard', 'view');
  const shortcuts = PHONE_HOME_SHORTCUTS.flatMap((s) => {
    const f = findSub(s.sub);
    const can = (key: string) => { const x = findSub(key); return !!x && canSeeModule(access.permissions, x.sub.module) && (x.sub.key !== 'nhap' || hasLevel(access.permissions, 'expenses', 'add')); };
    return f && can(s.sub) && !(s.unless && can(s.unless)) ? [{ ...s, path: subPath(f.item, f.sub) }] : [];
  });
  return (
    <>
      {shortcuts.length ? (
        <div className="grid shrink-0 grid-cols-4 gap-1.5" data-testid="home-shortcuts">
          {shortcuts.map((i) => (
            <button key={i.sub} type="button" onClick={() => navigate(i.path, { state: { back: '/tong-quan' } })}
              className="flex min-w-0 flex-col items-center gap-1 rounded-xl border border-line bg-surface px-1 py-2 text-[11px] leading-tight font-medium active:bg-surface-2">
              <Icon name={i.icon} className="text-[21px] text-accent" />
              <span className="w-full truncate text-center">{i.label}</span>
            </button>
          ))}
        </div>
      ) : null}
      {canDashboard ? (
        <DashboardPage />
      ) : (
        <Card>
          <EmptyState icon="home" title={`Chào ${access.profile.display_name}`}>
            Chọn việc cần làm ở thanh dưới hoặc mục Thêm.
          </EmptyState>
        </Card>
      )}
    </>
  );
}

