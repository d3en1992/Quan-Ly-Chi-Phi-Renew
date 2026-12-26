// Tin nhắn chữ để copy dán Zalo cho thầu phụ / nhà cung cấp (thay cho xuất ảnh, 13/11/2026).
// Chỉ ghép chữ từ số đã tính ở lib/calc — không cộng trừ tiền ở đây.
import type { AdvanceProgress } from '@/lib/calc';
import { formatDate, formatMoney } from '@/lib/format';

const money = (n: number) => `${formatMoney(n)} đ`;
const line = (label: string, value: string | null | undefined) => (value ? `${label}: ${value}` : null);
const join = (rows: (string | null | undefined | false)[]) => rows.filter(Boolean).join('\n');

/** Một hợp đồng thầu phụ: chỉ giá trị hợp đồng (26/12/2026). Các lần ứng và phần còn lại nằm ở tin của từng phiếu chi. */
export function subcontractZaloText(x: { subcontractor: string; project: string; description?: string | null; date?: string | null; total: number }): string {
  return join([
    `HỢP ĐỒNG THẦU PHỤ — ${x.subcontractor}`,
    line('Công trình', x.project),
    line('Nội dung', x.description),
    line('Ngày HĐ', x.date ? formatDate(x.date) : null),
    `GIÁ TRỊ HĐ: ${money(x.total)}`,
  ]);
}

/** Một phiếu chi (ứng thầu phụ, trả nợ NCC). Thầu phụ có `progress`: ghi lần ứng thứ mấy, tổng đã ứng, hợp đồng còn lại. */
export function paymentZaloText(x: {
  kind: string; date: string; party: string; partyLabel: string; project: string; note?: string | null; amount: number; progress?: AdvanceProgress | null;
}): string {
  const g = x.progress;
  return join([
    `PHIẾU CHI ${formatDate(x.date)} — ${g ? `Ứng thầu phụ lần ${g.nth}` : x.kind}`,
    `${x.partyLabel}: ${x.party}`,
    line('Công trình', x.project),
    line('Nội dung', x.note),
    g ? `Ứng lần ${g.nth}: ${money(x.amount)}` : `Số tiền: ${money(x.amount)}`,
    g && g.nth > 1 && `Tổng đã ứng ${g.nth} lần: ${money(g.paid)}`,
    g && g.total !== null && `Giá trị HĐ: ${money(g.total)}`,
    g && g.left !== null && (g.left > 0 ? `CÒN LẠI: ${money(g.left)}` : g.left < 0 ? `ỨNG DƯ: ${money(-g.left)}` : 'ĐÃ ỨNG ĐỦ'),
  ]);
}

/** Đối chiếu công nợ nhà cung cấp: tổng mua nợ, đã trả, còn nợ + hóa đơn còn nợ */
export function supplierZaloText(x: {
  supplier: string; today: string; creditInvoices: number; paid: number; debt: number;
  open: readonly { date: string | null; project: string; description?: string | null; remaining: number }[];
}): string {
  const shown = x.open.slice(0, 30);
  return join([
    `ĐỐI CHIẾU CÔNG NỢ — ${x.supplier} (đến ${formatDate(x.today)})`,
    `Tổng mua nợ: ${money(x.creditInvoices)}`,
    `Đã trả: ${money(x.paid)}`,
    x.debt > 0 ? `CÒN NỢ: ${money(x.debt)}` : 'ĐÃ TRẢ HẾT',
    shown.length ? `Hóa đơn còn nợ (${x.open.length}):` : null,
    ...shown.map((i) => ` • ${i.date ? formatDate(i.date) : '—'} · ${i.project}${i.description ? ` · ${i.description}` : ''}: còn ${formatMoney(i.remaining)}`),
    x.open.length > shown.length ? ` … và ${x.open.length - shown.length} hóa đơn khác` : null,
  ]);
}
