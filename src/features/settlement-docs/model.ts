// Hàm thuần của bảng quyết toán: bản nháp mới, bản gửi khách (đã bỏ số nội bộ), số chứng từ, gợi ý đơn giá.
import type { ReportData } from '@/features/reports/api';
import { customerTable, docTotals, projectOverheadLifetime, type CustomerTable, type DocLine, type DocMoney, type DocKind } from '@/lib/calc';
import { formatDate } from '@/lib/format';
import { moneyWords } from '@/lib/money-words';
import { PRICE_SEEDS, type PriceHint } from './price-seeds';
import type { DocDraft, SettlementDoc } from './schema';

export const COMPANY_TITLE = 'CTY TNHH XD - TM - DV NGUYỄN HỮU';
export const DOC_TITLE: Record<DocKind, string> = { repair: 'BẢNG QUYẾT TOÁN SỬA CHỮA', contract: 'BẢNG QUYẾT TOÁN CÔNG TRÌNH' };
export const KIND_NAME: Record<DocKind, string> = { repair: 'Sửa chữa', contract: 'Hợp đồng + phát sinh' };
export const UP_TITLE: Record<DocKind, string> = { repair: 'B. CHI TIẾT', contract: 'B1. PHÁT SINH TĂNG' };
export const DOWN_TITLE: Record<DocKind, string> = { repair: 'C. GIẢM TRỪ', contract: 'B2. PHÁT SINH GIẢM' };

export const moneyOf = (d: Pick<DocDraft, 'kind' | 'lines' | 'header' | 'contract_value' | 'advance_amount' | 'warranty_amount'>): DocMoney => ({
  kind: d.kind, lines: d.lines, rounding: d.header.rounding, contractValue: d.contract_value, advance: d.advance_amount, warranty: d.warranty_amount,
});

/**
 * Số chứng từ = tháng / năm quyết toán + loại công trình: "12/2026-QTSC/NH" (sửa chữa: SC, SN…), "12/2026-QTCT/NH" (CT = nhà xây mới). Sửa tay được.
 */
export function docNoFor(projectKind: string | null | undefined, date: string): string {
  return `${date.slice(5, 7)}/${date.slice(0, 4)}-${projectKind === 'new_build' ? 'QTCT' : 'QTSC'}/NH`;
}
/** Đổi ngày thì số đổi theo, trừ khi người dùng đã gõ số riêng */
export function withDocDate<T extends Pick<SettlementDoc, 'doc_no' | 'date'>>(d: T, projectKind: string | null | undefined, date: string): T {
  return { ...d, date, doc_no: d.doc_no === docNoFor(projectKind, d.date) ? docNoFor(projectKind, date) : d.doc_no };
}
/** "Hợp đồng số 03 - XDHT ngày 08/03/2025"; chưa có số thì để chấm cho người dùng điền */
export const contractBasis = (c: { contract_no: string | null; date: string | null }): string => `Hợp đồng số ${c.contract_no?.trim() || '……'} ngày ${formatDate(c.date)}`;
/** Chi phí chung đưa vào phí quản lý: chỉ công trình SC / SN; CT → null (phí theo quy mô) */
export const docOverhead = (data: ReportData, projectId: string): number | null =>
  data.projectById.get(projectId)?.kind === 'new_build' ? null : projectOverheadLifetime(data, projectId, data.loadedAt);

/** Đơn giá công ở bảng gần nhất (người dùng đã sửa thì lần sau lấy theo) */
export function lastLaborPrices(docs: readonly SettlementDoc[], fallback: { tho: number; phu: number }): { tho: number; phu: number } {
  const sorted = [...docs].sort((a, b) => b.date.localeCompare(a.date) || b.updated_at.localeCompare(a.updated_at));
  const find = (k: string) => sorted.flatMap((d) => d.lines.up).find((l) => l.key.startsWith(`labor:${k}`) && l.price > 0)?.price;
  return { tho: find('tho') ?? fallback.tho, phu: find('phu') ?? fallback.phu };
}

/** Gợi ý tên việc + đơn giá: bảng đã lập trước, rồi tới danh sách tham khảo. Bỏ dòng trọn gói (giá riêng từng công trình). */
export function priceHints(docs: readonly SettlementDoc[]): PriceHint[] {
  const m = new Map<string, PriceHint>();
  const add = (h: PriceHint) => { const k = h.name.trim().toLocaleLowerCase('vi'); if (k && !m.has(k)) m.set(k, h); };
  for (const d of [...docs].sort((a, b) => b.date.localeCompare(a.date))) {
    for (const l of [...d.lines.up, ...d.lines.down]) if (l.type === 'item' && l.price > 0 && l.unit.trim() && !/^tb$/i.test(l.unit.trim())) add({ name: l.name.trim(), unit: l.unit, price: l.price });
  }
  PRICE_SEEDS.forEach(add);
  return [...m.values()];
}

/** Dời 1 dòng (hoặc cả nhóm) từ vị trí `from` tới trước vị trí `to` */
export function moveLine(lines: readonly DocLine[], from: number, to: number): DocLine[] {
  const src = lines[from];
  if (!src) return [...lines];
  let end = from + 1;
  if (src.type === 'group') while (end < lines.length && lines[end]!.type !== 'group') end++;
  if (to >= from && to <= end) return [...lines];
  const block = lines.slice(from, end);
  const rest = [...lines.slice(0, from), ...lines.slice(end)];
  let at = to > from ? to - block.length : to;
  // Cả nhóm thì chỉ chen vào giữa 2 nhóm
  if (src.type === 'group') while (at < rest.length && rest[at]!.type !== 'group') at++;
  return [...rest.slice(0, at), ...block, ...rest.slice(at)];
}

/** Nút Dời lên / Dời xuống: vị trí đích cho `moveLine`. Nhóm thì nhảy qua cả nhóm bên cạnh, dòng thì nhảy 1 dòng. */
export function stepTarget(lines: readonly DocLine[], at: number, dir: -1 | 1): number {
  if (lines[at]?.type !== 'group') return dir < 0 ? at - 1 : at + 2;
  const heads = [...lines.flatMap((l, i) => (l.type === 'group' ? [i] : [])), lines.length];
  const k = heads.indexOf(at);
  return dir < 0 ? heads[k - 1] ?? at : heads[k + 2] ?? at;
}

// ───────────── Bản gửi khách ─────────────
export type SummaryKey = 'contract' | 'up' | 'down' | 'rounded' | 'total' | 'advance' | 'warranty' | 'remaining';
export type SummaryRow = { key: SummaryKey; no: string; label: string; amount: number; note: string; strong: boolean };
/** Dữ liệu DUY NHẤT mà file Excel và bản in nhận: không có giá gốc, hệ số, lời. */
export type CustomerDoc = {
  company: string; docNo: string; title: string; owner: string; address: string; scope: string; basis: string; dateText: string;
  kind: DocKind; roundMode: 'none' | 'auto' | 'manual';
  summary: SummaryRow[]; words: string;
  up: { title: string; table: CustomerTable }; down: { title: string; table: CustomerTable };
};

/**
 * Người đang xem có được biết số "khách đã ứng" của bảng này không (anh chốt 26/12/2026): có quyền Thu tiền thì luôn được;
 * không có quyền (Quản lý) thì chỉ thấy số do chính người không có quyền gõ tay vào, không thấy số lấy từ phiếu thu.
 */
export const advanceKnown = (d: Pick<DocDraft, 'header' | 'advance_amount'>, seeReceived: boolean): boolean => seeReceived || (d.header.advanceFrom === 'hand' && d.advance_amount > 0);

/** `showAdvance` = false: tờ in và file Excel dừng ở TỔNG GIÁ TRỊ, không có dòng đã ứng và còn lại (trừ hai số là ra tiền đã thu) */
export function toCustomerDoc(d: DocDraft, showAdvance = true): CustomerDoc {
  const t = docTotals(moneyOf(d));
  const up = customerTable(d.lines.up), down = customerTable(d.lines.down);
  const isC = d.kind === 'contract';
  const rows: SummaryRow[] = [];
  let no = 0;
  const add = (key: SummaryKey, label: string, amount: number, note = '', strong = false) => rows.push({ key, no: strong ? '' : String(++no), label, amount, note, strong });
  const rounded = t.rounded !== (isC ? t.up : t.up - t.down);
  if (isC) {
    add('contract', 'Giá trị hợp đồng', d.contract_value);
    add('up', 'Giá trị phát sinh tăng (+)', t.up, up.groups.length ? 'Chi tiết phần B1' : '');
    if (rounded) add('rounded', 'Phát sinh tăng làm tròn', t.rounded);
    if (t.down) add('down', 'Giá trị phát sinh giảm (−)', t.down, 'Chi tiết phần B2');
    add('total', 'TỔNG GIÁ TRỊ CÔNG TRÌNH', t.total, '', true);
  } else {
    add('up', 'Giá trị thi công', t.up, 'Chi tiết phần B');
    if (t.down) add('down', 'Giảm trừ (−)', t.down, 'Chi tiết phần C');
    if (rounded || t.down || !showAdvance) add('total', rounded ? 'TỔNG GIÁ TRỊ QUYẾT TOÁN (làm tròn)' : 'TỔNG GIÁ TRỊ QUYẾT TOÁN', t.total, '', true);
  }
  if (showAdvance && d.advance_amount) add('advance', 'Trừ tiền đã ứng (−)', d.advance_amount, 'Đối chiếu sổ tạm ứng');
  if (d.warranty_amount) add('warranty', 'Giữ lại bảo hành (−)', d.warranty_amount, 'Thanh toán sau 12 tháng');
  if (showAdvance) add('remaining', t.remaining < 0 ? 'ĐÃ ỨNG DƯ, HOÀN LẠI CHỦ ĐẦU TƯ' : 'CÒN LẠI PHẢI THANH TOÁN', Math.abs(t.remaining), '', true);
  const [y, m, day] = d.date.split('-');
  return {
    company: d.header.company || COMPANY_TITLE, docNo: d.doc_no, title: d.header.title || DOC_TITLE[d.kind], owner: d.header.owner, address: d.header.address,
    scope: d.header.scope, basis: d.header.basis, dateText: `${d.header.place || 'TP HCM'}, ngày ${day} tháng ${m} năm ${y}`,
    kind: d.kind, roundMode: d.header.rounding.mode, summary: rows, words: moneyWords(showAdvance ? Math.abs(t.remaining) : t.total),
    up: { title: UP_TITLE[d.kind], table: up }, down: { title: DOWN_TITLE[d.kind], table: down },
  };
}

/** Tên file không dấu: "QUYET TOAN - ANH PHUONG - 2026-12-23" */
export function docFileName(d: Pick<DocDraft, 'header' | 'date'>, projectName: string): string {
  const s = (d.header.owner || projectName).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
  return `QUYET TOAN - ${s.slice(0, 60)} - ${d.date}`;
}
