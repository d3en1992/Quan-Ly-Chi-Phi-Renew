// BẢNG QUYẾT TOÁN GỬI KHÁCH (23/12/2026) — lập từ chi phí thật rồi sửa tay. Không vào công thức doanh thu / lợi nhuận.
// Quy luật rút từ quyết toán cũ của công ty (nhà anh Phượng khớp từng con số với app):
//   nhân công = số công trong sổ × đơn giá tính khách · vật tư giữ giá gốc (có hóa đơn đính kèm) · thầu phụ × 1,15
//   · công trình SC / SN: phí quản lý = chi phí chung thật × 1,2, chia 70% giám sát + 30% máy móc (anh chốt 23/12/2026).
import { buildProfitIndex, profitContext } from './profit';
import { projectSubcontracts, projectUncontractedPayments } from './projectDetail';
import { lineWageCost, round2, totalDayUnits } from './timesheet';
import type { CalcData, CalcExpense, CalcReceipt, CalcSubcontract, CalcTimesheetLine } from './types';
import { ALL_YEARS } from './year';

export type DocKind = 'repair' | 'contract';
/** up = chi tiết (sửa chữa) / phát sinh tăng (có HĐ); down = giảm trừ / phát sinh giảm */
export type DocSection = 'up' | 'down';

export type DocLine = {
  id: string;
  type: 'group' | 'item';
  name: string;
  unit: string;
  qty: number;
  price: number;
  note: string;
  /** NỘI BỘ: giá gốc cả dòng (null = chưa biết). Không bao giờ đưa vào file gửi khách. */
  base: number | null;
  /** Nguồn trong app (vd labor:tho, type:<id>, sub:<id>) để "Lấy lại số từ chi phí"; '' = gõ tay */
  key: string;
  /** Người dùng đã sửa khối lượng / đơn giá → lấy lại số thì giữ nguyên trừ khi chọn */
  edited: boolean;
};
export type DocLines = Record<DocSection, DocLine[]>;

/** Cách làm tròn: không / tới 100.000 / gõ tay (Chú Thái: 12.265.050 → 12.000.000) */
export type DocRounding = { mode: 'none' | 'auto' | 'manual'; value: number };

export const DOC_DEFAULTS = {
  tho: 700_000, phu: 550_000, trip: 500_000, rubbishTrip: 250_000,
  materialFactor: 1, subcontractFactor: 1.15, roundTo: 100_000, feeRoundTo: 500_000,
  overheadFactor: 1.2, manageShare: 0.7, overheadRoundTo: 10_000, warranty: 10_000_000,
} as const;

export const DOC_GROUP = { labor: 'CHI PHÍ NHÂN CÔNG, VẬN CHUYỂN', material: 'CHI PHÍ VẬT TƯ', sub: 'THI CÔNG THẦU PHỤ', fee: 'CHI PHÍ QUẢN LÝ' } as const;

const roundTo = (n: number, step: number) => Math.round(n / step) * step;
const round3 = (n: number) => Math.round((Number(n) || 0) * 1000) / 1000;

let seq = 0;
/** Mã dòng: chỉ cần khác nhau trong 1 bảng */
export const newLineId = () => `l${Date.now().toString(36)}${(seq++).toString(36)}`;
export const docItem = (o: Partial<DocLine> = {}): DocLine => ({ id: newLineId(), type: 'item', name: '', unit: '', qty: 0, price: 0, note: '', base: null, key: '', edited: false, ...o });
export const docGroup = (name: string): DocLine => docItem({ type: 'group', name });

/** Thành tiền 1 dòng = khối lượng (tối đa 3 số lẻ) × đơn giá, tròn đồng */
export function docLineAmount(l: Pick<DocLine, 'type' | 'qty' | 'price'>): number {
  return l.type === 'group' ? 0 : Math.round((Math.round(round3(l.qty) * 1000) * (l.price || 0)) / 1000);
}
export const docLinesTotal = (lines: readonly DocLine[]): number => lines.reduce((s, l) => s + docLineAmount(l), 0);

/** Tổng từng nhóm: dòng thuộc nhóm đứng gần nhất phía trên (dòng trước nhóm đầu tiên: khóa '') */
export function docGroupTotals(lines: readonly DocLine[]): Map<string, number> {
  const m = new Map<string, number>();
  let g = '';
  for (const l of lines) {
    if (l.type === 'group') { g = l.id; m.set(g, 0); } else m.set(g, (m.get(g) ?? 0) + docLineAmount(l));
  }
  return m;
}

export function applyRounding(raw: number, r: DocRounding): number {
  return r.mode === 'manual' ? r.value : r.mode === 'auto' ? roundTo(raw, DOC_DEFAULTS.roundTo) : raw;
}

export type DocMoney = { kind: DocKind; lines: DocLines; rounding: DocRounding; contractValue: number; advance: number; warranty: number };
export type DocTotals = {
  up: number; down: number;
  /** Số sau làm tròn: sửa chữa = tổng giá trị; có HĐ = phát sinh tăng */
  rounded: number;
  /** Tổng giá trị quyết toán */
  total: number;
  /** Còn lại phải thanh toán (âm = khách ứng dư) */
  remaining: number;
};

/**
 * - Sửa chữa: làm tròn(chi tiết − giảm trừ) − đã ứng − giữ bảo hành.
 * - Có HĐ: giá trị HĐ + làm tròn(phát sinh tăng) − phát sinh giảm − đã ứng − giữ bảo hành.
 */
export function docTotals(d: DocMoney): DocTotals {
  const up = docLinesTotal(d.lines.up), down = docLinesTotal(d.lines.down);
  const rounded = applyRounding(d.kind === 'repair' ? up - down : up, d.rounding);
  const total = d.kind === 'repair' ? rounded : (d.contractValue || 0) + rounded - down;
  return { up, down, rounded, total, remaining: total - (d.advance || 0) - (d.warranty || 0) };
}

/** Lời dự kiến trên các dòng, sau làm tròn; `unknown` = số dòng có tiền mà chưa có giá gốc; `overhead` = chi phí chung đã nằm trong giá gốc */
export function docProfit(d: DocMoney): { cost: number; profit: number; unknown: number; overhead: number } {
  // Dòng làm tặng khách (đơn giá 0) mà có giá gốc thì vẫn là tiền mình bỏ ra
  const items = d.lines.up.filter((l) => l.type === 'item' && (docLineAmount(l) !== 0 || (l.base ?? 0) > 0));
  const cost = items.reduce((s, l) => s + (l.base ?? 0), 0);
  const t = docTotals(d);
  return { cost, profit: (d.kind === 'repair' ? t.total : t.rounded) - cost, unknown: items.filter((l) => l.base === null).length,
    overhead: items.reduce((s, l) => s + (l.key.startsWith('fee:') ? l.base ?? 0 : 0), 0) };
}

// ───────────── Lập từ chi phí ─────────────

/** Chi phí chung CÔNG TY chia cho 1 công trình, cả vòng đời (đúng số cột C ở tab Lợi nhuận khi xem Tất cả năm), tròn đồng */
export function projectOverheadLifetime(data: CalcData, projectId: string, now: number): number {
  return Math.round(profitContext(buildProfitIndex(data), ALL_YEARS, now).overheadByProject.get(projectId) ?? 0);
}

export type DocFee = { price: number; base: number };
/** Công trình SC / SN: tính khách = chi phí chung × 1,2, chia 70% giám sát quản lý + 30% máy móc (tròn 10.000đ). Giá gốc = phần chi phí chung thật. */
export function overheadFees(overhead: number): { machine: DocFee; manage: DocFee } {
  const o = Math.max(0, Math.round(overhead));
  const base = Math.round(o * DOC_DEFAULTS.manageShare);
  const fee = (share: number, b: number): DocFee => ({ price: roundTo(o * DOC_DEFAULTS.overheadFactor * share, DOC_DEFAULTS.overheadRoundTo), base: b });
  return { machine: fee(1 - DOC_DEFAULTS.manageShare, o - base), manage: fee(DOC_DEFAULTS.manageShare, base) };
}

/** Nhà xây mới (CT) lập theo chi phí: phí quản lý + máy móc gợi ý theo quy mô (rút từ quyết toán cũ, không phải quy định công ty) */
export function suggestFees(direct: number): { machine: number; manage: number } {
  if (direct <= 0) return { machine: 0, manage: 0 };
  const [manage, machine] = direct < 100e6 ? [0.075, 0.04] : direct < 200e6 ? [0.06, 0.03] : direct < 500e6 ? [0.045, 0.02] : [0.035, 0.01];
  const f = (p: number) => Math.max(DOC_DEFAULTS.feeRoundTo, roundTo(direct * p, DOC_DEFAULTS.feeRoundTo));
  return { machine: f(machine), manage: f(manage) };
}

export type DocPrices = { tho: number; phu: number };
export type DocSource = Pick<CalcData, 'expenses' | 'timesheetWeeks' | 'timesheetLines' | 'payments'> & { subcontracts: readonly CalcSubcontract[] };
export type DocNames = {
  expenseType: (id: string | null | undefined) => string;
  subcontractor: (id: string) => string;
  /** Vai trò ở Danh Bạ: C = Cai, T = Thợ, P = Phụ */
  workerRole: (id: string | null | undefined) => string;
  worker: (id: string | null | undefined) => string;
};

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
/** Tên loại chi phí trong app → chữ trên tờ gửi khách: "Vật Liệu Xây Dựng" → "Vật liệu xây dựng" */
export function costLabel(typeName: string): string {
  if (plain(typeName) === 'hoa don le') return 'Vật tư mua lẻ khác';
  const t = typeName.trim().toLocaleLowerCase('vi');
  return t.charAt(0).toLocaleUpperCase('vi') + t.slice(1);
}
/** Khoản công ty tự chịu, không tính cho khách (app báo ra để người dùng tự thêm nếu cần) */
const INTERNAL = /^(van phong|luong khoi|ngoai giao|giai khat|phu cap|cho - thuong|bao hiem|sua may|mua may|thue phi|giu cong trinh|do thi)/;
export type ExpenseClass = 'labor' | 'transport' | 'rubbish' | 'sub' | 'material' | 'internal';
export function classifyExpense(typeName: string): ExpenseClass {
  const t = plain(typeName);
  if (INTERNAL.test(t)) return 'internal';
  if (t === 'nhan cong') return 'labor';
  if (t.startsWith('xa ban')) return 'rubbish';
  if (t.startsWith('van chuyen')) return 'transport';
  if (t.startsWith('thi cong') || t === 'op lat gach') return 'sub';
  return 'material';
}

/** Số công + tiền công trả thật, chia Thợ (cai + thợ) / Phụ. Người chưa có vai trò xếp vào Thợ và báo tên. */
export function laborLines(lines: readonly CalcTimesheetLine[], prices: DocPrices, names: DocNames, keySuffix = ''): { lines: DocLine[]; retail: number; noRole: string[] } {
  const g = { tho: { units: 0, base: 0 }, phu: { units: 0, base: 0 } };
  const noRole = new Set<string>();
  let retail = 0;
  for (const l of lines) {
    const role = names.workerRole(l.worker_id);
    const x = role === 'P' ? g.phu : g.tho;
    const units = totalDayUnits(l.day_units);
    x.units += units;
    x.base += lineWageCost(l);
    retail += l.retail_purchase || 0;
    if (!role && units) noRole.add(names.worker(l.worker_id) || '(không tên)');
  }
  const out: DocLine[] = [];
  const push = (k: 'tho' | 'phu', name: string) => {
    if (g[k].units || g[k].base) out.push(docItem({ name, unit: 'Công', qty: round2(g[k].units), price: prices[k], note: 'Theo sổ công', base: g[k].base, key: `labor:${k}${keySuffix}` }));
  };
  push('tho', 'Nhân công thợ hồ');
  push('phu', 'Nhân công phụ hồ');
  return { lines: out, retail, noRole: [...noRole] };
}

/** Dòng trọn gói theo giá gốc × hệ số */
export const lumpLine = (name: string, base: number, factor: number, key: string, note = ''): DocLine =>
  docItem({ name, unit: 'TB', qty: 1, price: Math.round(base * factor), note, base, key });

/** Thầu phụ của công trình: giá trị HĐ (đã trả quá HĐ thì lấy số đã trả), không HĐ thì lấy số đã trả */
export function projectSubcontractCosts(projectId: string, src: DocSource): { subcontractorId: string; amount: number }[] {
  const m = new Map<string, number>();
  const add = (id: string, v: number) => m.set(id, (m.get(id) ?? 0) + v);
  for (const r of projectSubcontracts(projectId, src.subcontracts, src.payments, ALL_YEARS)) add(r.subcontractorId, Math.max(r.total, r.paid));
  for (const r of projectUncontractedPayments(projectId, src.subcontracts, src.payments, ALL_YEARS)) add(r.subcontractorId, r.paid);
  return [...m].map(([subcontractorId, amount]) => ({ subcontractorId, amount })).filter((x) => x.amount > 0);
}

export type RepairDraft = {
  lines: DocLine[];
  /** Công nhân chưa có vai trò ở Danh Bạ (đang xếp vào Thợ) */
  noRole: string[];
  /** Khoản nội bộ không đưa vào bảng */
  skipped: { name: string; amount: number }[];
};

/** Tự lập bảng sửa chữa từ mọi chi phí của công trình. `overhead` = chi phí chung của công trình SC / SN; null (CT) → phí theo quy mô. */
export function buildRepairLines(projectId: string, src: DocSource, prices: DocPrices, names: DocNames, overhead: number | null = null): RepairDraft {
  const weekIds = new Set(src.timesheetWeeks.filter((w) => w.project_id === projectId).map((w) => w.id));
  const work = laborLines(src.timesheetLines.filter((l) => weekIds.has(l.week_id)), prices, names);
  const byType = new Map<string, { name: string; cls: ExpenseClass; amount: number; count: number }>();
  for (const e of src.expenses) {
    if (e.project_id !== projectId || !e.amount) continue;
    const id = e.expense_type_id ?? '';
    const name = names.expenseType(id) || 'Vật tư khác';
    const r = byType.get(id) ?? { name, cls: classifyExpense(name), amount: 0, count: 0 };
    r.amount += e.amount; r.count++;
    byType.set(id, r);
  }
  const labor = [...work.lines], material: DocLine[] = [], sub: DocLine[] = [], skipped: RepairDraft['skipped'] = [];
  for (const [id, r] of [...byType].sort((a, b) => b[1].amount - a[1].amount)) {
    const key = `type:${id}`;
    if (r.cls === 'internal') skipped.push({ name: r.name, amount: r.amount });
    else if (r.cls === 'labor') labor.push(lumpLine('Nhân công (theo phiếu)', r.amount, 1, key));
    else if (r.cls === 'transport' || r.cls === 'rubbish') {
      // Đơn giá xe không thấp hơn tiền xe thật
      const trip = Math.max(r.cls === 'rubbish' ? DOC_DEFAULTS.rubbishTrip : DOC_DEFAULTS.trip, Math.ceil(r.amount / r.count / 1000) * 1000);
      labor.push(docItem({ name: r.cls === 'rubbish' ? 'Vận chuyển xà bần, rác' : 'Vận chuyển coppha, máy thi công', unit: 'Xe', qty: r.count, price: trip, base: r.amount, key }));
    } else if (r.cls === 'sub') sub.push(lumpLine(costLabel(r.name), r.amount, DOC_DEFAULTS.subcontractFactor, key));
    else material.push(lumpLine(costLabel(r.name), r.amount, DOC_DEFAULTS.materialFactor, key, 'HĐ đính kèm'));
  }
  if (work.retail) material.push(lumpLine('Hóa đơn mua lẻ', work.retail, 1, 'retail', 'HĐ đính kèm'));
  for (const s of projectSubcontractCosts(projectId, src)) sub.push(lumpLine(names.subcontractor(s.subcontractorId), s.amount, DOC_DEFAULTS.subcontractFactor, `sub:${s.subcontractorId}`));
  const byScale = suggestFees(docLinesTotal(labor) + docLinesTotal(material));
  const fee = overhead === null ? { machine: { price: byScale.machine, base: 0 }, manage: { price: byScale.manage, base: 0 } } : overheadFees(overhead);
  const fees = [
    docItem({ name: 'Chi phí thiết bị máy móc, giàn giáo', unit: 'TB', qty: 1, ...fee.machine, key: 'fee:machine' }),
    docItem({ name: 'Chi phí giám sát, quản lý', unit: 'TB', qty: 1, ...fee.manage, key: 'fee:manage' }),
  ].filter((l) => l.price > 0);
  const lines = ([[DOC_GROUP.labor, labor], [DOC_GROUP.material, material], [DOC_GROUP.sub, sub], [DOC_GROUP.fee, fees]] as [string, DocLine[]][])
    .flatMap(([name, items]) => (items.length ? [docGroup(name), ...items] : []));
  return { lines, noRole: work.noRole, skipped };
}

/** 1 hóa đơn → 1 dòng "mua giúp" */
export function expenseLine(e: Pick<CalcExpense, 'id' | 'amount' | 'description'>, typeName: string): DocLine {
  const factor = expenseGroup(typeName) === DOC_GROUP.sub ? DOC_DEFAULTS.subcontractFactor : DOC_DEFAULTS.materialFactor;
  // Tính khách cao hơn hóa đơn thì không ghi "HĐ đính kèm": khách so với hóa đơn sẽ thấy lệch số
  return lumpLine(e.description?.trim() || costLabel(typeName), e.amount, factor, `expense:${e.id}`, factor === 1 ? 'HĐ đính kèm' : '');
}
/** Hóa đơn thuê thi công (ốp lát, thi công…) nằm ở nhóm Thầu phụ, còn lại ở nhóm Vật tư — như khi lập bảng tự động */
export const expenseGroup = (typeName: string): string => (classifyExpense(typeName) === 'sub' ? DOC_GROUP.sub : DOC_GROUP.material);

/** Khách đã ứng = mọi phiếu thu, trừ phiếu tự động "tiền còn lại" của sổ Quyết toán (chưa thu lúc lập bảng) */
export function docAdvance(receipts: readonly (Pick<CalcReceipt, 'project_id' | 'amount'> & { is_auto: boolean })[], projectId: string): number {
  return receipts.reduce((s, r) => s + (r.project_id === projectId && !r.is_auto ? r.amount || 0 : 0), 0);
}

/** Chèn dòng vào cuối nhóm cùng tên; chưa có nhóm thì thêm nhóm ở cuối. Dòng trống chờ gõ thì bỏ. */
export function insertIntoGroup(all: readonly DocLine[], groupName: string, items: readonly DocLine[]): DocLine[] {
  const lines = all.filter((l) => l.type === 'group' || l.name.trim() || l.key || docLineAmount(l));
  const g = lines.findIndex((l) => l.type === 'group' && plain(l.name) === plain(groupName));
  if (g < 0) return [...lines, docGroup(groupName), ...items];
  let end = g + 1;
  while (end < lines.length && lines[end]!.type !== 'group') end++;
  return [...lines.slice(0, end), ...items, ...lines.slice(end)];
}

export type DocChange = { key: string; kind: 'new' | 'changed' | 'gone'; name: string; edited: boolean; before: number; after: number; fresh: DocLine | null; group: string };

/** So bảng đang có với số lập lại từ chi phí (theo `key`; dòng gõ tay không có key thì không đụng) */
export function diffFromCosts(current: readonly DocLine[], fresh: readonly DocLine[]): DocChange[] {
  const cur = new Map(current.filter((l) => l.key).map((l) => [l.key, l]));
  const seen = new Set<string>();
  const out: DocChange[] = [];
  let group = '';
  for (const f of fresh) {
    if (f.type === 'group') { group = f.name; continue; }
    seen.add(f.key);
    const c = cur.get(f.key);
    const after = docLineAmount(f);
    if (!c) out.push({ key: f.key, kind: 'new', name: f.name, edited: false, before: 0, after, fresh: f, group });
    else if (c.qty !== f.qty || c.price !== f.price || c.base !== f.base) out.push({ key: f.key, kind: 'changed', name: c.name, edited: c.edited, before: docLineAmount(c), after, fresh: f, group });
  }
  // Chỉ xét nguồn mà bản lập lại quản lý; dòng chọn tay (hóa đơn lẻ, tuần) không coi là "mất"
  for (const c of cur.values()) {
    if (!seen.has(c.key) && !/^expense:|@/.test(c.key)) out.push({ key: c.key, kind: 'gone', name: c.name, edited: c.edited, before: docLineAmount(c), after: 0, fresh: null, group: '' });
  }
  return out;
}

/** Áp các thay đổi đã chọn; giữ tên, ghi chú người dùng đã sửa */
export function applyChanges(current: readonly DocLine[], changes: readonly DocChange[]): DocLine[] {
  const by = new Map(changes.map((c) => [c.key, c]));
  let out = current.flatMap((l) => {
    const c = l.key ? by.get(l.key) : undefined;
    if (!c) return [l];
    if (c.kind === 'gone') return [];
    return c.fresh ? [{ ...l, qty: c.fresh.qty, price: c.fresh.price, base: c.fresh.base, edited: false }] : [l];
  });
  for (const c of changes) if (c.kind === 'new' && c.fresh) out = insertIntoGroup(out, c.group, [c.fresh]);
  return out;
}

// ───────────── Bản gửi khách (đã bỏ mọi số nội bộ) ─────────────

export type CustomerItem = { no: number; name: string; unit: string; qty: number; price: number; amount: number; note: string };
export type CustomerGroup = { no: string; name: string; total: number; items: CustomerItem[] };
export type CustomerTable = { groups: CustomerGroup[]; total: number };

export function roman(n: number): string {
  const t: [number, string][] = [[10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];
  let s = '';
  for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
  return s;
}

/** Chỉ chép các cột khách được thấy. Dòng trống và nhóm không có dòng thì bỏ. */
export function customerTable(lines: readonly DocLine[]): CustomerTable {
  const groups: CustomerGroup[] = [];
  let cur: CustomerGroup | null = null;
  for (const l of lines) {
    if (l.type === 'group') { cur = { no: '', name: l.name.trim(), total: 0, items: [] }; groups.push(cur); continue; }
    const amount = docLineAmount(l);
    if (!l.name.trim() && !amount) continue;
    if (!cur) { cur = { no: '', name: '', total: 0, items: [] }; groups.push(cur); }
    cur.items.push({ no: cur.items.length + 1, name: l.name.trim(), unit: l.unit.trim(), qty: round3(l.qty), price: l.price, amount, note: l.note.trim() });
    cur.total += amount;
  }
  const kept = groups.filter((g) => g.items.length);
  kept.forEach((g, i) => { g.no = roman(i + 1); });
  return { groups: kept, total: kept.reduce((s, g) => s + g.total, 0) };
}
