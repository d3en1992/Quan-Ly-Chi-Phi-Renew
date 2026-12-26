import { useNavigate } from 'react-router-dom';
import { Button, Icon } from '@/components/ui/button';
import { useAccess, useAuth } from './auth';
import { pathOfSub } from './nav';

/** Dải vàng báo tài khoản chỉ thấy công trình được giao (giống .rocard của mẫu) */
export function ReadOnlyBanner() {
  const access = useAccess();
  if (access.profile.project_scope !== 'assigned') return null;
  const n = access.project_ids.length;
  return (
    <div className="flex items-center gap-2 rounded-lg bg-warn-soft px-3 py-2 text-[12.5px] font-semibold text-warn">
      <Icon name="visibility" className="text-[18px]" />
      Tài khoản chỉ thấy {n > 0 ? `${n} công trình được giao` : 'công trình được giao (chưa giao công trình nào)'}
    </div>
  );
}

/** Dải báo Admin đang xem thử một vai trò (bấm từ Phân quyền) */
export function PreviewBanner() {
  const { preview, setPreview } = useAuth();
  const navigate = useNavigate();
  if (!preview) return null;
  return (
    <div data-testid="preview-banner" className="flex flex-wrap items-center gap-2 rounded-lg bg-accent-soft px-3 py-2 text-[12.5px] font-semibold text-accent">
      <Icon name="visibility" className="text-[18px]" />
      <span className="min-w-0 flex-1">Đang xem thử vai trò {preview.name}. Chỉ để xem: bấm Lưu vẫn là lưu thật bằng tài khoản của bạn.</span>
      <Button size="sm" onClick={() => { setPreview(null); navigate(pathOfSub('phanquyen')); }}>Thoát xem thử</Button>
    </div>
  );
}
