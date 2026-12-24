// Tự cập nhật giữa các máy: máy A lưu (hóa đơn, chấm công, phiếu chi…) → kho báo qua Supabase Realtime →
// máy B đang mở app tự tải lại dữ liệu sau ~1–2 giây, không cần F5. Bảng nào được báo: migration …000016_realtime.sql.
// Realtime vẫn kiểm tra RLS (không được xem thì không nhận tin). Nhiều thay đổi liền nhau (lưu cả tuần chấm công) gom lại
// thành MỘT lần tải lại. Chỉ màn đang mở tải lại ngay; màn khác đánh dấu cũ, mở tới thì tải.
// Form đang gõ dở không bị xóa: form chỉ nạp dữ liệu khi mở (ProjectFormSheet, EditExpenseSheet); sổ chấm công giữ phần
// đang sửa và báo "người khác vừa lưu" (WeekSheet).
import { useEffect } from 'react';
import { useQueryClient, type Query } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { ACCESS_QUERY_KEY, useAuth } from './auth';
import { setServerLink } from './connection';

/** Chờ thêm chừng này sau thay đổi cuối cùng rồi mới tải lại (gom các thay đổi của một lần lưu) */
export const REALTIME_DEBOUNCE_MS = 700;

/** Không tải lại theo Realtime: quyền tài khoản (đã tự kiểm tra mỗi phút), link ảnh hóa đơn / ảnh cửa hàng / tệp đang xem / file bản vẽ (có hạn dùng riêng) */
const SKIP = new Set<string>([ACCESS_QUERY_KEY[0], 'receipt-url', 'shop-photo-url', 'doc-url', 'file-blob', 'drawing-links', 'drawing-sync']);
export const shouldRefresh = (q: Pick<Query, 'queryKey'>) => !SKIP.has(String(q.queryKey[0]));

export function useRealtimeRefresh() {
  const qc = useQueryClient();
  const { session } = useAuth();
  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!userId) return;
    let closing = false; // tự đóng kênh (đăng xuất, đổi người) thì không báo rớt mạng
    setServerLink('connecting');
    let timer: ReturnType<typeof setTimeout> | undefined;
    let connectedOnce = false;
    const refresh = () => void qc.invalidateQueries({ predicate: shouldRefresh });
    let docTimer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`thay-doi-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public' }, (payload) => {
        // Bảng quyết toán gửi khách tự lưu liên tục lúc đang gõ và không vào báo cáo nào → chỉ tải lại chính nó
        if (payload.table === 'settlement_docs') {
          clearTimeout(docTimer);
          docTimer = setTimeout(() => void qc.invalidateQueries({ queryKey: ['settlement-docs'] }), REALTIME_DEBOUNCE_MS);
          return;
        }
        clearTimeout(timer);
        timer = setTimeout(refresh, REALTIME_DEBOUNCE_MS);
      })
      .subscribe((status) => {
        // Mất kết nối rồi nối lại: có thể đã lỡ tin trong lúc mất → tải lại một lần cho chắc (lần nối đầu thì không cần)
        if (closing) return;
        setServerLink(status === 'SUBSCRIBED' ? 'on' : 'off');
        if (status !== 'SUBSCRIBED') return;
        if (connectedOnce) refresh();
        connectedOnce = true;
      });
    return () => {
      closing = true;
      clearTimeout(timer);
      clearTimeout(docTimer);
      void supabase.removeChannel(channel);
    };
  }, [qc, userId]);
}
