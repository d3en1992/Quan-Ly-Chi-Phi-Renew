// Trạng thái mạng THẬT: máy có mạng không + có đang nối được máy chủ không (kênh Realtime).
// Thay chữ "Đã lưu" cố định trước 25/12/2026 (lúc nào cũng xanh, kể cả khi mất mạng).
import { useSyncExternalStore } from 'react';
import { useIsMutating } from '@tanstack/react-query';
import { Icon } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type ServerLink = 'connecting' | 'on' | 'off';
export type ConnState = 'offline' | 'reconnecting' | 'connecting' | 'saving' | 'online';

/** Gộp 3 nguồn thành 1 trạng thái (hàm thuần, có test) */
export function connState(online: boolean, link: ServerLink, saving: boolean): ConnState {
  if (!online) return 'offline';
  if (link === 'off') return 'reconnecting';
  if (saving) return 'saving';
  return link === 'on' ? 'online' : 'connecting';
}

let link: ServerLink = 'connecting';
const listeners = new Set<() => void>();
/** realtime.ts gọi mỗi khi kênh nối được / rớt */
export function setServerLink(next: ServerLink) {
  if (next === link) return;
  link = next;
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  window.addEventListener('online', cb);
  window.addEventListener('offline', cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('online', cb);
    window.removeEventListener('offline', cb);
  };
}

export function useConnection(): ConnState {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true);
  const server = useSyncExternalStore(subscribe, () => link, () => 'connecting' as ServerLink);
  return connState(online, server, useIsMutating() > 0);
}

const VIEW: Record<ConnState, { text: string; hint: string; cls: string; dot: string }> = {
  online: { text: 'Đang nối mạng', hint: 'Đang nối với máy chủ. Máy khác lưu gì thì máy này tự cập nhật.', cls: 'text-good', dot: 'bg-good' },
  saving: { text: 'Đang lưu…', hint: 'Đang gửi dữ liệu lên máy chủ', cls: 'text-muted', dot: 'bg-accent animate-pulse' },
  connecting: { text: 'Đang kết nối…', hint: 'Đang nối với máy chủ', cls: 'text-muted', dot: 'bg-faint' },
  reconnecting: { text: 'Đang nối lại…', hint: 'Rớt kết nối với máy chủ, app đang tự nối lại. Số trên màn có thể chưa mới nhất.', cls: 'text-warn', dot: 'bg-warn' },
  offline: { text: 'Mất mạng', hint: 'Máy không có mạng, chưa lưu được. Giữ nguyên trang, có mạng lại rồi bấm Lưu.', cls: 'font-semibold text-bad', dot: 'bg-bad' },
};

/** Thanh trên của máy tính / máy tính bảng. `compact` = chỉ còn chấm màu khi mọi thứ bình thường */
export function ConnectionBadge({ compact = false }: { compact?: boolean }) {
  const state = useConnection();
  const v = VIEW[state];
  const short = compact && (state === 'online' || state === 'connecting');
  return (
    <span data-testid="conn-state" data-state={state} role="status" title={v.hint} aria-label={v.text}
      className={cn('inline-flex shrink-0 items-center gap-1.5 text-[12.5px] whitespace-nowrap', v.cls)}>
      <i className={cn('inline-block size-[7px] rounded-full', v.dot)} />
      {short ? null : v.text}
    </span>
  );
}

/** Dải báo mất mạng (cả 3 khổ), chỉ hiện khi máy không có mạng */
export function OfflineBanner() {
  if (useConnection() !== 'offline') return null;
  return (
    <div data-testid="offline-banner" role="alert" className="flex shrink-0 items-center gap-2 rounded-[var(--r)] bg-bad-soft px-3 py-2 text-[13px] text-bad">
      <Icon name="wifi_off" className="shrink-0 text-[18px]" />
      <span><b>Mất mạng, chưa lưu được.</b> Phần đang gõ vẫn còn, đừng đóng trang. Có mạng lại rồi bấm Lưu.</span>
    </div>
  );
}
