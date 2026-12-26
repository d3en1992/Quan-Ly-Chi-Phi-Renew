// Ngắt trang tờ quyết toán, dùng chung cho bản in / PDF và Excel để 2 bên ngắt cùng một kiểu.
// Trang cuối không bao giờ chỉ có ô ký: kéo theo cả nhóm công việc xuống (ưu tiên 2 nhóm cuối), không cắt giữa nhóm nếu tránh được.

/** block = đầu tờ + phần A; title = tên phần + hàng tiêu đề cột; group / item / total = dòng trong bảng; sign = ngày + chữ ký */
export type PageUnit = { kind: 'block' | 'title' | 'group' | 'item' | 'total' | 'sign'; h: number };

/** Trả vị trí mục đầu tiên của mỗi trang. `headH` = chiều cao hàng tiêu đề cột lặp lại khi trang bắt đầu giữa bảng. */
export function paginate(units: readonly PageUnit[], pageH: number, headH: number): number[] {
  const height = (from: number, to: number) => {
    let h = ['group', 'item', 'total'].includes(units[from]?.kind ?? '') ? headH : 0;
    for (let i = from; i < to; i++) h += units[i]!.h;
    return h;
  };
  /** Được sang trang trước mục i? Không để tên phần / tên nhóm trơ cuối trang, không để dòng tổng đứng một mình đầu trang. */
  const canBreak = (i: number) => {
    const k = units[i]!.kind, prev = units[i - 1]!.kind;
    return prev !== 'title' && prev !== 'group' && k !== 'total';
  };
  const starts = [0];
  for (let i = 1; i <= units.length; i++) {
    const from = starts.at(-1)!;
    if (height(from, i) <= pageH) continue;
    let at = i - 1;
    while (at > from && !canBreak(at)) at--;
    if (at <= from) at = Math.max(from + 1, i - 1); // 1 mục cao hơn cả trang
    if (at >= units.length) break; // mục cuối cao hơn cả trang: để nó tràn, không mở trang trống
    starts.push(at);
    i = at;
  }
  if (starts.length === 1) return starts;

  // Trang cuối: chọn chỗ ngắt sao cho ô ký đi cùng ít nhất 2 nhóm, không được thì 1 nhóm, không được nữa thì vài dòng cuối.
  // Trang trước đó phải còn đầy ít nhất nửa tờ
  const last = starts.at(-1)!, floor = starts.at(-2)!;
  const fits = (i: number) => i > floor && height(i, units.length) <= pageH;
  /** Nhóm đầu của 1 phần thì ngắt trước tên phần */
  const groups = units.flatMap((u, i) => (u.kind === 'group' ? [units[i - 1]?.kind === 'title' ? i - 1 : i] : []));
  const pick = [groups.at(-2), groups.at(-1)].find((i) => i !== undefined && fits(i) && height(floor, i) >= pageH / 2);
  if (pick !== undefined) starts[starts.length - 1] = Math.min(last, pick);
  else if (units[last]!.kind === 'sign') {
    let at = last, items = 0;
    for (let i = last - 1; i > floor && items < 3 && fits(i); i--) if (units[i]!.kind === 'item') { items++; if (canBreak(i)) at = i; }
    starts[starts.length - 1] = at;
  }
  return starts;
}

/** Số hàng khi chữ tự xuống hàng trong ô chứa được khoảng `max` chữ */
export function wrapLines(text: string, max: number): number {
  let lines = 1, used = 0;
  for (const w of text.split(/\s+/)) {
    if (used && used + 1 + w.length > max) { lines++; used = 0; }
    used += (used ? 1 : 0) + w.length;
    while (used > max) { lines++; used -= max; }
  }
  return lines;
}
