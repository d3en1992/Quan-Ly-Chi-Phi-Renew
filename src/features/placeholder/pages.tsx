// Trang "không có quyền", "không tìm thấy", và các màn riêng của điện thoại (Thêm)
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Icon } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { Card, EmptyState, Note, pageLabel } from '@/components/ui/misc';
import { useAccess, useAuth } from '@/app/auth';
import { desktopOnlyNames, firstVisiblePath, isDimmed, phoneTabs } from '@/app/nav';
import { includesThisYear, useYears } from '@/app/year';
import { toggleTheme } from '@/app/theme';
import { Avatar, RenameSheet } from '@/app/TopBarParts';

export function BlockedPage() {
  const { access } = useAuth();
  const home = access ? firstVisiblePath(access.permissions) : '';
  return (
    <Card>
      <EmptyState icon="lock" title="Không có quyền xem mục này">
        Mục này đang ẩn với tài khoản của bạn, hoặc đang tắt cho cả công ty. Cần dùng thì nhờ Admin mở ở Cài Đặt › Phân quyền.
        {home && home !== '/khong-co-quyen' ? <div className="pt-2"><Link to="/" className="text-accent">Về trang đầu</Link></div> : null}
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
  const hasThisYear = includesThisYear(useYears().years);
  const tiles = phoneTabs(access.permissions).more;
  const locked = desktopOnlyNames(access.permissions);
  const row = 'flex w-full items-center gap-3 border-t border-line-soft px-3.5 py-3 text-left text-[15px] min-h-13 active:bg-surface-2';
  const rowIcon = 'text-[20px] text-muted';
  return (
    <>
      <div className={cn('grid gap-2', tiles.length % 3 === 1 && tiles.length > 1 ? 'grid-cols-4' : tiles.length === 2 ? 'grid-cols-2' : 'grid-cols-3')} data-testid="phone-more">
        {tiles.map((i) => (
          <button key={i.key} type="button" data-more={i.key} onClick={() => navigate(i.path)}
            className={cn('grid min-h-[84px] content-center justify-items-center gap-1.5 rounded-xl border border-line bg-surface px-1.5 py-2 text-center text-[13px] leading-tight font-medium active:bg-surface-2', isDimmed(i.key, hasThisYear) && 'opacity-45')}>
            <Icon name={i.icon} className="!text-[26px] text-accent" />
            {i.label}
          </button>
        ))}
      </div>
      <div data-testid="phone-account"><Card>
        <div className="flex items-center gap-3 px-3.5 py-3">
          <Avatar name={access.profile.display_name} />
          <div className="min-w-0">
            <b className="block truncate text-[16px] font-semibold">{access.profile.display_name}</b>
            <small className="block truncate text-[13px] text-muted">{access.role.name}</small>
          </div>
        </div>
        <button type="button" className={row} onClick={() => setRenameOpen(true)}><Icon name="badge" className={rowIcon} /><span className="flex-1">Đổi tên hiển thị</span><Icon name="chevron_right" className="text-faint" /></button>
        <button type="button" className={row} onClick={() => navigate('/doi-mat-khau')}><Icon name="key" className={rowIcon} /><span className="flex-1">Đổi mật khẩu</span><Icon name="chevron_right" className="text-faint" /></button>
        <button type="button" className={row} onClick={() => toggleTheme()}><Icon name="dark_mode" className={rowIcon} />Đổi sáng / tối</button>
        <button type="button" className={`${row} text-bad`} onClick={() => void signOut()}><Icon name="logout" className="text-[20px]" />Đăng xuất</button>
      </Card></div>
      {locked.length ? <Note icon="computer"><span data-testid="phone-locked">Mở trên máy tính: {locked.map(pageLabel).join(', ')}.</span></Note> : null}
      <RenameSheet key={renameOpen ? 'open' : 'closed'} open={renameOpen} onOpenChange={setRenameOpen} current={access.profile.display_name} />
    </>
  );
}
