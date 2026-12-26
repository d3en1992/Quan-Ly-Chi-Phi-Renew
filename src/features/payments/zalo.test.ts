import { describe, expect, it } from 'vitest';
import { paymentZaloText, subcontractZaloText, supplierZaloText } from './zalo';

describe('Tin nhắn Zalo thầu phụ / NCC', () => {
  it('HĐ thầu phụ: chỉ giá trị hợp đồng, không có các lần ứng', () => {
    expect(subcontractZaloText({ subcontractor: 'TPDN BÉ', project: 'CT A Huynh', description: 'Nhân công điện nước', date: '2026-10-01', total: 115_686_000 }))
      .toBe('HỢP ĐỒNG THẦU PHỤ — TPDN BÉ\nCông trình: CT A Huynh\nNội dung: Nhân công điện nước\nNgày HĐ: 01/10/2026\nGIÁ TRỊ HĐ: 115.686.000 đ');
  });
  it('phiếu ứng thầu phụ: lần thứ mấy, tổng đã ứng, còn lại', () => {
    const base = { kind: 'Trả thầu phụ', date: '2026-12-19', party: 'TPDN BÉ', partyLabel: 'Thầu phụ', project: 'CT A', note: 'CK', amount: 10_000_000 };
    expect(paymentZaloText({ ...base, progress: { nth: 5, paid: 50_000_000, total: 60_000_000, left: 10_000_000 } })).toBe([
      'PHIẾU CHI 19/12/2026 — Ứng thầu phụ lần 5', 'Thầu phụ: TPDN BÉ', 'Công trình: CT A', 'Nội dung: CK', 'Ứng lần 5: 10.000.000 đ',
      'Tổng đã ứng 5 lần: 50.000.000 đ', 'Giá trị HĐ: 60.000.000 đ', 'CÒN LẠI: 10.000.000 đ'].join('\n'));
    expect(paymentZaloText({ ...base, progress: { nth: 2, paid: 60, total: 60, left: 0 } })).toContain('ĐÃ ỨNG ĐỦ');
    expect(paymentZaloText({ ...base, progress: { nth: 2, paid: 70, total: 60, left: -10 } })).toContain('ỨNG DƯ: 10 đ');
    const none = paymentZaloText({ ...base, progress: { nth: 1, paid: 10_000_000, total: null, left: null } }); // chưa có hợp đồng
    expect(none).not.toMatch(/Giá trị HĐ|CÒN LẠI|Tổng đã ứng/);
  });
  it('phiếu chi bỏ dòng trống', () => {
    const t = paymentZaloText({ kind: 'Tạm ứng TP', date: '2026-11-07', party: 'TPDN HÀ', partyLabel: 'Thầu phụ', project: 'CT A Nhựt', note: null, amount: 8_000_000 });
    expect(t).toBe('PHIẾU CHI 07/11/2026 — Tạm ứng TP\nThầu phụ: TPDN HÀ\nCông trình: CT A Nhựt\nSố tiền: 8.000.000 đ');
  });
  it('đối chiếu NCC: chỉ hóa đơn còn nợ', () => {
    const t = supplierZaloText({ supplier: 'CH TRƯỜNG HẢI', today: '2026-11-13', creditInvoices: 300, paid: 200, debt: 100,
      open: [{ date: '2025-04-15', project: 'CT Cô Phụng', description: 'Keo BM', remaining: 100 }] });
    expect(t).toContain('CÒN NỢ: 100 đ');
    expect(t).toContain(' • 15/04/2025 · CT Cô Phụng · Keo BM: còn 100');
  });
});
