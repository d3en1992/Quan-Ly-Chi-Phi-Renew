// Tờ quyết toán thầu phụ (đưa cho thợ xem): đổi kết quả công thức thành chữ + số để in / xuất Excel.
// Chỉ có số của đúng người đó, không có giá thu chủ nhà hay lời lỗ. Tiền tính ở lib/calc/subcontractor-settlement.ts.
import type { SettlementPeriod, SubAdvanceGroup, SubSettleLine, SubSettleSide, SubSettlement } from '@/lib/calc';
import { formatDate } from '@/lib/format';
import { moneyWords } from '@/lib/money-words';
import { COMPANY_TITLE } from '@/features/settlement-docs/model';

export type SubDocSummaryKey = 'work' | 'paid' | 'remaining' | 'openPaid' | 'loosePaid' | 'allPaid';
export type SubDocSummary = { key: SubDocSummaryKey; label: string; amount: number; note: string; strong: boolean };
export type SubDocGroup = { no: number; project: string; lines: SubSettleLine[]; work: number; paid: number; remaining: number };
export type SubDocSection = { key: 'done' | 'open'; title: string; groups: SubDocGroup[]; work: number; paid: number; remaining: number };
export type SubDocAdvanceGroup = { no: number; project: string; total: number; rows: { no: number; date: string; note: string; amount: number }[] };
export type SubDoc = {
  id: string; company: string; title: string; name: string; dateText: string;
  summary: SubDocSummary[]; words: string; sections: SubDocSection[];
  advances: { title: string; groups: SubDocAdvanceGroup[]; total: number };
};

export function periodTitle(p: SettlementPeriod): string {
  if (!p) return 'CÁC NĂM';
  return p.from === p.to ? `NĂM ${p.from}` : `NĂM ${p.from} - ${p.to}`;
}

export function toSubDoc(s: SubSettlement, opts: { name: string; projectName: (id: string) => string; period: SettlementPeriod; today: string }): SubDoc {
  const letters = ['B', 'C', 'D'];
  const side = (key: SubDocSection['key'], label: string, x: SubSettleSide): SubDocSection[] => (x.projects.length ? [{
    key, title: `${letters.shift()}. ${label}`, work: x.work, paid: x.paid, remaining: x.remaining,
    groups: x.projects.map((p, i) => ({ no: i + 1, project: opts.projectName(p.projectId), lines: p.contracts.flatMap((c) => c.lines), work: p.work, paid: p.paid, remaining: p.remaining })),
  }] : []);
  const sections = [...side('done', 'CÔNG TRÌNH ĐÃ LÀM', s.done), ...side('open', 'CÔNG TRÌNH ĐANG LÀM (chưa tính vào phần còn phải trả)', s.open)];
  const group = (g: SubAdvanceGroup, i: number): SubDocAdvanceGroup => ({
    no: i + 1, project: opts.projectName(g.projectId), total: g.total, rows: g.rows.map((r, k) => ({ no: k + 1, date: r.date ? formatDate(r.date) : '', note: r.note || 'Ứng tiền', amount: r.amount })),
  });
  const extra = s.open.paid !== 0 || s.noContract.total !== 0;
  const times = `${s.advances.count} lần`;
  const summary: SubDocSummary[] = [
    { key: 'work', label: 'Tổng tiền công các công trình đã làm', amount: s.done.work, note: '', strong: false },
    { key: 'paid', label: 'Đã ứng của các công trình trên (−)', amount: s.done.paid, note: extra ? '' : times, strong: false },
    { key: 'remaining', label: s.remaining < 0 ? 'ĐÃ ỨNG DƯ' : 'CÒN PHẢI TRẢ', amount: Math.abs(s.remaining), note: '', strong: true },
  ];
  if (s.open.paid) summary.push({ key: 'openPaid', label: 'Đã ứng của công trình đang làm', amount: s.open.paid, note: 'Chưa tính ở trên', strong: false });
  if (s.noContract.total) summary.push({ key: 'loosePaid', label: 'Đã ứng, chưa có hợp đồng', amount: s.noContract.total, note: 'Chưa tính ở trên', strong: false });
  if (extra) summary.push({ key: 'allPaid', label: 'Tổng tất cả tiền đã ứng', amount: s.advances.total, note: times, strong: false });
  const [y, m, d] = opts.today.split('-');
  return {
    id: s.subcontractorId, company: COMPANY_TITLE, title: `BẢNG QUYẾT TOÁN THẦU PHỤ ${periodTitle(opts.period)}`, name: opts.name, dateText: `TP HCM, ngày ${d} tháng ${m} năm ${y}`,
    summary, words: moneyWords(Math.abs(s.remaining)), sections,
    advances: { title: `${letters.shift()}. CÁC LẦN ỨNG TIỀN`, groups: s.advances.groups.map(group), total: s.advances.total },
  };
}

const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').replace(/[^A-Za-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim().toUpperCase();
/** Tên file không dấu: "QUYET TOAN THAU PHU 2026 - TPSN DO"; nhiều người thì ghi số người */
export function subDocFileName(names: readonly string[], p: SettlementPeriod): string {
  const who = names.length === 1 ? plain(names[0]!).slice(0, 60) : `${names.length} NGUOI`;
  return `QUYET TOAN THAU PHU ${plain(periodTitle(p).replace('NĂM ', ''))} - ${who}`;
}
