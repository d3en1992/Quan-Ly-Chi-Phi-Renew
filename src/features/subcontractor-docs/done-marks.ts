// Dấu "đã xong" của từng hợp đồng thầu phụ. Chưa tích tay thì theo trạng thái công trình (Hoàn thành / Đã quyết toán = xong).
// Lưu trên máy đang dùng (localStorage): chỉ phục vụ lúc lập tờ quyết toán, không phải dữ liệu tiền.
import { useCallback, useState } from 'react';

const KEY = 'qlcp.qt-thau-phu.da-xong';
export type DoneMarks = Readonly<Record<string, boolean>>;

export const defaultDone = (status: string | undefined): boolean => status === 'completed' || status === 'closed';

function load(): DoneMarks {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? '{}') as unknown;
    return v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x === 'boolean')) as DoneMarks : {};
  } catch {
    return {};
  }
}

export function useDoneMarks(): [DoneMarks, (id: string, done: boolean) => void] {
  const [marks, setMarks] = useState<DoneMarks>(load);
  const mark = useCallback((id: string, done: boolean) => setMarks((old) => {
    const next = { ...old, [id]: done };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* trình duyệt chặn lưu: chỉ nhớ tới khi đóng trang */ }
    return next;
  }), []);
  return [marks, mark];
}
