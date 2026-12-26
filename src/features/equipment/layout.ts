// Xếp danh sách thiết bị thành 2 bảng cạnh nhau trên máy tính. Hàm thuần, có test.

/** Số loại thiết bị: cùng tên là một loại, dù nằm ở nhiều dòng (máy cũ, máy mới mua…) */
export const countTypes = (rows: readonly { name_id: string }[]): number => new Set(rows.map((r) => r.name_id)).size;

export type PlaceGroup<R> = { key: string; title: string; rows: R[] };
/** `all` = đủ mọi dòng của nơi đó (để đếm); `rows` = phần nằm trong bảng này; `continued` = phần tiếp của bảng bên trái */
export type PlacePart<R> = PlaceGroup<R> & { all: R[]; continued: boolean };

/** Ít dòng hơn mức này thì để một bảng cho dễ đọc */
export const MIN_ROWS_TO_SPLIT = 8;

/**
 * Chia đôi theo số dòng, đọc hết bảng trái rồi sang bảng phải. Ưu tiên cắt ở ranh giới giữa 2 nơi để;
 * ranh giới gần nhất lệch quá 15% thì cắt giữa một nơi, nửa sau ghi "tiếp theo".
 */
export function splitTwo<R>(places: readonly PlaceGroup<R>[], two: boolean): PlacePart<R>[][] {
  const whole = places.map((g) => ({ ...g, all: g.rows, continued: false }));
  const total = places.reduce((s, g) => s + g.rows.length, 0);
  if (!two || total < MIN_ROWS_TO_SPLIT) return [whole];
  let cut = Math.ceil(total / 2), seen = 0, best = Infinity;
  for (const g of places.slice(0, -1)) {
    seen += g.rows.length;
    if (Math.abs(seen - total / 2) < Math.abs(best - total / 2)) best = seen;
  }
  if (Math.abs(best - total / 2) <= total * 0.15) cut = best;
  const left: PlacePart<R>[] = [], right: PlacePart<R>[] = [];
  let at = 0;
  for (const g of whole) {
    const n = Math.max(0, Math.min(g.rows.length, cut - at));
    if (n > 0) left.push({ ...g, rows: g.rows.slice(0, n) });
    if (n < g.rows.length) right.push({ ...g, rows: g.rows.slice(n), continued: n > 0 });
    at += g.rows.length;
  }
  return [left, right];
}
