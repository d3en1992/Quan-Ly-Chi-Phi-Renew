// QUYẾT TOÁN THẦU PHỤ CUỐI NĂM: 1 thầu phụ × 1 kỳ (năm) → tiền công, tiền ứng, còn phải trả.
// - Phiếu chi rơi vào hợp đồng nào: đúng cách chia của tab Thầu phụ (`subcontractPaymentPieces`).
// - Hợp đồng ký trong kỳ: lấy trọn giá trị và mọi lần ứng tới cuối kỳ (kể cả ứng trước khi ký, từ năm trước).
// - Hợp đồng ký trước kỳ: chỉ lấy phần CÒN NỢ đầu kỳ; trả dư từ năm trước không kéo sang (chỉ báo để người dùng xem).
// - Hợp đồng chưa tích "đã xong": tách riêng cả tiền công lẫn tiền ứng, không vào "còn phải trả".
// - Ứng mà không có hợp đồng: tách riêng, không tự trừ thành nợ.
// - Các công trình của cùng một người bù qua lại (ứng dư nơi này trừ nơi kia).
import { subcontractPaymentPieces, subcontractTotal } from './payables';
import { contractItemsTotal, sortByDateThenCreated, type ContractItem } from './revenue';
import type { CalcPayment, CalcSubcontract } from './types';

export type SettlementContract = CalcSubcontract & { items?: readonly ContractItem[] };
/** Kỳ quyết toán: từ năm … đến năm …; null = mọi năm */
export type SettlementPeriod = { from: number; to: number } | null;

export function periodOf(years: readonly number[]): SettlementPeriod {
  return years.length ? { from: Math.min(...years), to: Math.max(...years) } : null;
}

export type SubSettleLine = { name: string; unit: string; qty: number | null; price: number | null; /** null = dòng tiêu đề, không cộng */ amount: number | null };
export type SubSettleContract = {
  id: string; projectId: string; date: string | null; description: string; done: boolean;
  /** Hợp đồng năm trước chuyển sang: `work` = còn nợ đầu kỳ */
  carried: boolean;
  /** Tiền trả dư từ trước kỳ, KHÔNG tính vào bảng (chỉ để báo) */
  overpaidBefore: number;
  work: number; paid: number; remaining: number; lines: SubSettleLine[];
};
export type SubSettleProject = { projectId: string; contracts: SubSettleContract[]; work: number; paid: number; remaining: number };
export type SubSettleSide = { projects: SubSettleProject[]; work: number; paid: number; remaining: number };
export type SubAdvance = { paymentId: string; projectId: string; date: string | null; note: string; amount: number };
export type SubAdvanceGroup = { projectId: string; rows: SubAdvance[]; total: number };
export type SubSettlement = {
  subcontractorId: string;
  /** Mọi hợp đồng trong bảng (để tích đã xong / chưa xong) */
  contracts: SubSettleContract[];
  done: SubSettleSide;
  open: SubSettleSide;
  noContract: { groups: SubAdvanceGroup[]; total: number };
  /** Mọi lần ứng có trong bảng, gom theo công trình */
  advances: { groups: SubAdvanceGroup[]; total: number; count: number };
  /** Còn phải trả (âm = ứng dư) */
  remaining: number;
};

const sum = <T>(rows: readonly T[], pick: (r: T) => number) => rows.reduce((s, r) => s + pick(r), 0);
const yearNum = (d: string | null) => (d ? Number(d.slice(0, 4)) : null);

function linesOf(h: SettlementContract, total: number): SubSettleLine[] {
  const name = h.description?.trim() || 'Nhân công theo hợp đồng';
  const items = (h.items ?? []).filter((i) => i.name.trim() || i.sl || i.donGia);
  if (!items.length) return [{ name, unit: '', qty: null, price: null, amount: total }];
  const out: SubSettleLine[] = [{ name, unit: '', qty: null, price: null, amount: null }];
  for (const i of items) out.push({ name: i.name.trim() || 'Hạng mục', unit: i.donVi, qty: Number(i.sl) || 0, price: Number(i.donGia) || 0, amount: contractItemsTotal([i]) });
  // Giá trị hợp đồng khác tổng hạng mục (phát sinh, chốt số tròn): thêm 1 dòng cho khớp
  const diff = total - sum(out, (l) => l.amount ?? 0);
  if (diff) out.push({ name: Math.abs(diff) < items.length ? 'Làm tròn' : diff > 0 ? 'Phát sinh / điều chỉnh tăng' : 'Điều chỉnh giảm', unit: '', qty: null, price: null, amount: diff });
  return out;
}

function sideOf(contracts: readonly SubSettleContract[]): SubSettleSide {
  const m = new Map<string, SubSettleContract[]>();
  for (const c of contracts) m.set(c.projectId, [...(m.get(c.projectId) ?? []), c]);
  const total = (rows: readonly { work: number; paid: number; remaining: number }[]) => ({ work: sum(rows, (r) => r.work), paid: sum(rows, (r) => r.paid), remaining: sum(rows, (r) => r.remaining) });
  const projects = [...m].map(([projectId, list]) => ({ projectId, contracts: list, ...total(list) }));
  return { projects, ...total(projects) };
}

function groupAdvances(rows: readonly SubAdvance[]): SubAdvanceGroup[] {
  const m = new Map<string, SubAdvance[]>();
  for (const r of [...rows].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))) m.set(r.projectId, [...(m.get(r.projectId) ?? []), r]);
  return [...m].map(([projectId, list]) => ({ projectId, rows: list, total: sum(list, (r) => r.amount) }));
}

/** `isDone(hợp đồng)`: người dùng tích "đã xong". Trả null nếu thầu phụ không có gì trong kỳ. */
export function subcontractorSettlement(
  subcontractorId: string, contracts: readonly SettlementContract[], payments: readonly CalcPayment[], period: SettlementPeriod, isDone: (h: SettlementContract) => boolean,
): SubSettlement | null {
  const after = (d: string | null) => !!period && (yearNum(d) ?? period.to) > period.to;
  const before = (d: string | null) => !!period && (yearNum(d) ?? period.to) < period.from;
  const mine = sortByDateThenCreated(contracts.filter((h) => h.subcontractor_id === subcontractorId));
  const pays = payments.filter((p) => p.subcontractor_id === subcontractorId && (p.kind === 'advance' || p.kind === 'progress') && !after(p.date));
  const payById = new Map(pays.map((p) => [p.id, p]));
  const byContract = new Map(mine.map((h) => [h.id, h]));
  const pieces = subcontractPaymentPieces(mine, pays);

  const rows: SubSettleContract[] = [];
  /** phiếu × công trình → tiền ứng có trong bảng (1 phiếu chia nhiều hợp đồng thì gộp lại 1 dòng) */
  const shown = new Map<string, SubAdvance>();
  const show = (p: CalcPayment, amount: number) => {
    const projectId = p.project_id ?? '';
    const key = `${p.id}|${projectId}`, old = shown.get(key);
    shown.set(key, old ? { ...old, amount: old.amount + amount } : { paymentId: p.id, projectId, date: p.date, note: p.note?.trim() ?? '', amount });
  };
  for (const h of mine) {
    if (after(h.date)) continue;
    const total = subcontractTotal(h), carried = before(h.date);
    const own = pieces.filter((x) => x.subcontractId === h.id);
    const inTable = carried ? own.filter((x) => !before(x.date)) : own;
    const opening = carried ? total - sum(own.filter((x) => before(x.date)), (x) => x.amount) : total;
    const work = carried ? Math.max(0, opening) : total;
    const paid = sum(inTable, (x) => x.amount);
    if (carried && !work && !inTable.length) continue;
    for (const x of inTable) show(payById.get(x.paymentId)!, x.amount);
    rows.push({
      id: h.id, projectId: h.project_id, date: h.date, description: h.description?.trim() ?? '', done: isDone(h), carried, overpaidBefore: carried ? Math.max(0, -opening) : 0,
      work, paid, remaining: work - paid,
      lines: carried ? [{ name: `Năm trước chuyển sang: ${h.description?.trim() || 'hợp đồng cũ'}`, unit: '', qty: null, price: null, amount: work }] : linesOf(h, total),
    });
  }

  // Phiếu không khớp hợp đồng nào, hoặc khớp hợp đồng ký sau kỳ → ứng chưa có hợp đồng
  const loose = new Map<string, number>();
  const matched = new Set(pieces.map((x) => x.paymentId));
  for (const p of pays) if (!matched.has(p.id) && !before(p.date)) loose.set(p.id, p.amount || 0);
  for (const x of pieces) if (after(byContract.get(x.subcontractId)!.date) && !before(x.date)) loose.set(x.paymentId, (loose.get(x.paymentId) ?? 0) + x.amount);
  const looseRows: SubAdvance[] = [];
  for (const [id, amount] of loose) {
    const p = payById.get(id)!;
    looseRows.push({ paymentId: id, projectId: p.project_id ?? '', date: p.date, note: p.note?.trim() ?? '', amount });
    show(p, amount);
  }
  if (!rows.length && !looseRows.length) return null;

  const done = sideOf(rows.filter((r) => r.done)), open = sideOf(rows.filter((r) => !r.done));
  const all = [...shown.values()];
  return {
    subcontractorId, contracts: rows, done, open,
    noContract: { groups: groupAdvances(looseRows), total: sum(looseRows, (r) => r.amount) },
    advances: { groups: groupAdvances(all), total: sum(all, (r) => r.amount), count: new Set(all.map((r) => r.paymentId)).size },
    remaining: done.remaining,
  };
}
