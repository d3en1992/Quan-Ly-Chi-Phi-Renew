// Chặn lưu 2 lần: bấm Ctrl+Enter / bấm nút 2 lần thật sát nhau thì `isPending` CHƯA kịp đổi (chờ vẽ lại màn hình)
// nên cả 2 lần đều lọt → 2 phiếu. Ở đây khóa ngay trong lúc gọi, không chờ vẽ.
import { useCallback, useRef } from 'react';
import type { MutateOptions, UseMutationResult } from '@tanstack/react-query';

/** Bọc hàm chạy: đang chạy dở thì lần gọi sau bị bỏ qua. `run` phải gọi `done` khi xong (kể cả lỗi). */
export function singleFlight() {
  let running = false;
  return (run: (done: () => void) => void): boolean => {
    if (running) return false;
    running = true;
    const done = () => { running = false; };
    try { run(done); } catch (e) { done(); throw e; }
    return true;
  };
}

/** Dùng cho mọi hook GHI THÊM tiền (phiếu chi, phiếu thu, hóa đơn, tiền ứng…): `mutate` lần 2 trong lúc lần 1 chưa xong thì bỏ. */
export function useSingleFlight<D, E, V, C>(m: UseMutationResult<D, E, V, C>): UseMutationResult<D, E, V, C> {
  const lock = useRef<ReturnType<typeof singleFlight>>();
  lock.current ??= singleFlight();
  const raw = m.mutate;
  const mutate = useCallback((v: V, o?: MutateOptions<D, E, V, C>) => {
    lock.current!((done) => raw(v, { ...o, onSettled: (...a) => { done(); o?.onSettled?.(...a); } }));
  }, [raw]);
  return { ...m, mutate } as UseMutationResult<D, E, V, C>;
}
