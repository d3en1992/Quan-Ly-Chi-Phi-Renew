// Một người bị nhập 2 tên trong danh bạ thầu phụ → tờ quyết toán tính gộp. Chỉ gộp lúc tính, KHÔNG sửa dữ liệu.
// Ghi tay từng cặp (không đoán theo tên gần giống, dễ gộp nhầm người). Gộp hẳn trong kho rồi thì xóa dòng ở đây.
export const SAME_PERSON: readonly { keep: string; others: readonly string[] }[] = [
  { keep: 'TP THẠCH CAO ĐẲNG', others: ['TP THẠCH CAO A ĐẲNG'] }, // anh xác nhận một người, 25/12/2026
];

export type Person = { id: string; name: string; /** Tên khác đã gộp vào */ merged: string[] };

const norm = (s: string) => s.normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleUpperCase('vi');

/** Danh sách người sau khi gộp + hàm đổi mã thầu phụ → mã người giữ lại. Thiếu 1 trong 2 tên thì để nguyên. */
export function mergeSamePerson(list: readonly { id: string; name: string }[], pairs: typeof SAME_PERSON = SAME_PERSON): { people: Person[]; personId: (id: string | null) => string | null } {
  const byName = new Map(list.map((x) => [norm(x.name), x]));
  const to = new Map<string, string>(), merged = new Map<string, string[]>();
  for (const p of pairs) {
    const keep = byName.get(norm(p.keep));
    if (!keep) continue;
    for (const o of p.others) {
      const other = byName.get(norm(o));
      if (!other || other.id === keep.id) continue;
      to.set(other.id, keep.id);
      merged.set(keep.id, [...(merged.get(keep.id) ?? []), other.name]);
    }
  }
  return { people: list.filter((x) => !to.has(x.id)).map((x) => ({ id: x.id, name: x.name, merged: merged.get(x.id) ?? [] })), personId: (id) => (id ? to.get(id) ?? id : id) };
}
