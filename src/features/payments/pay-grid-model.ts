// Mô hình LƯỚI NHẬP PHIẾU CHI (hàm thuần, có test): cùng cách gõ với lưới Nhập chi phí (components/ui/sheet-grid).
// Mỗi ô là chữ người dùng gõ; rời ô / dán / chọn gợi ý thì CHỐT (sửa về đúng tên trong danh bạ, ngày dd/mm/yyyy, tiền chỉ còn chữ số).
import { parseMoneyDigits, parsePastedMoney } from '@/lib/calc';
import { findByName, isoToVn, parseDateInput } from '@/features/expenses/logic';

export const PAY_COLS = ['date', 'party', 'project', 'amount', 'note'] as const;
export type PayCol = (typeof PAY_COLS)[number];
export type PayRow = { key: number } & Record<PayCol, string>;
type Named = { id: string; name: string };
export type PayLists = { parties: readonly Named[]; projects: readonly Named[]; /** true = trả nợ NCC: công trình không bắt buộc */ ncc: boolean };

let nextKey = 1;
export const blankPayRow = (): PayRow => ({ key: nextKey++, date: '', party: '', project: '', amount: '', note: '' });
export const blankPayRows = (n = 3): PayRow[] => Array.from({ length: n }, blankPayRow);
/** Dòng chưa nhập gì (chỉ gõ ngày cũng coi là trống) */
export const isBlankPayRow = (r: PayRow) => !r.party.trim() && !r.project.trim() && !r.amount && !r.note.trim();

/** Đang gõ dở: ô tiền chỉ giữ chữ số */
export const typePayCell = (r: PayRow, col: PayCol, raw: string): PayRow => ({ ...r, [col]: col === 'amount' ? raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '') : raw });

export function commitPayCell(r: PayRow, col: PayCol, raw: string, lists: PayLists, year: number): PayRow {
  const text = String(raw ?? '').replace(/[\r\n]+/g, ' ');
  let v = text.trim();
  if (col === 'date') { const iso = parseDateInput(text, year); if (iso) v = isoToVn(iso); }
  else if (col === 'amount') { const n = parsePastedMoney(text); v = n > 0 ? String(n) : ''; }
  else if (col === 'party') v = findByName(text, lists.parties)?.name ?? v;
  else if (col === 'project') v = findByName(text, lists.projects)?.name ?? v;
  return r[col] === v ? r : { ...r, [col]: v };
}

/** Dán ma trận từ ô (r0, c0); thiếu dòng thì thêm */
export function pastePayMatrix(rows: readonly PayRow[], matrix: string[][], r0: number, c0: number, lists: PayLists, year: number): PayRow[] {
  const out = [...rows];
  while (out.length < r0 + matrix.length) out.push(blankPayRow());
  matrix.forEach((line, i) => {
    line.forEach((raw, j) => { const col = PAY_COLS[c0 + j]; if (col) out[r0 + i] = commitPayCell(out[r0 + i]!, col, raw, lists, year); });
  });
  return out;
}

/** Ngày từng dòng: trống = ngày dòng trên, dòng đầu = hôm nay; null = gõ sai */
export function payDates(rows: readonly PayRow[], todayIso: string): (string | null)[] {
  const year = Number(todayIso.slice(0, 4));
  let cur = todayIso;
  return rows.map((r) => {
    if (!r.date.trim()) return cur;
    const iso = parseDateInput(r.date, year);
    if (iso) cur = iso;
    return iso;
  });
}

export type PayCheck = { state: 'blank' } | { state: 'invalid'; bad: PayCol[] } | { state: 'valid'; date: string; partyId: string; projectId: string | null; amount: number; note: string };

export function checkPayRow(r: PayRow, date: string | null, lists: PayLists): PayCheck {
  if (isBlankPayRow(r)) return { state: 'blank' };
  const bad: PayCol[] = [];
  const party = findByName(r.party, lists.parties);
  const typed = !!r.project.trim();
  const project = typed ? findByName(r.project, lists.projects) : undefined;
  const amount = parseMoneyDigits(r.amount);
  if (!date) bad.push('date');
  if (!party) bad.push('party');
  // NCC để trống = trả theo cục; nhưng đã gõ mà sai tên thì phải báo, không được lặng lẽ thành "theo cục"
  if (typed ? !project : !lists.ncc) bad.push('project');
  if (amount <= 0) bad.push('amount');
  if (bad.length || !date || !party) return { state: 'invalid', bad };
  return { state: 'valid', date, partyId: party.id, projectId: project?.id ?? null, amount, note: r.note.trim() };
}

/** Tô đỏ ngay lúc gõ sai (chưa cần bấm Lưu): có chữ nhưng không khớp */
export function isPayCellWrong(r: PayRow, col: PayCol, lists: PayLists, year: number): boolean {
  const v = r[col].trim();
  if (!v) return false;
  if (col === 'date') return !parseDateInput(v, year);
  if (col === 'party') return !findByName(v, lists.parties);
  if (col === 'project') return !findByName(v, lists.projects);
  return false;
}
