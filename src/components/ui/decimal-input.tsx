// Ô số lẻ (diện tích, khối lượng, số ngày): giữ nguyên chữ đang gõ ("12," chưa xong) và báo số ra ngoài, rời ô mới viết lại cho gọn.
// Đừng đổi số → chữ → số ngay từng phím: dấu phẩy bị mất, "12,5" thành 125 (lỗi M-08, 25/12/2026).
import { useState } from 'react';
import { Input } from './input';

export const decimalText = (n: number | null | undefined) => (n ? String(n).replace('.', ',') : '');
/** "12,5" / "12.5" → 12.5; trống hoặc chưa ra số → null */
export function parseDecimal(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  if (!/\d/.test(t)) return null;
  const n = Number(t);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: number | null | undefined; onChange: (n: number | null) => void; bare?: boolean };
export function DecimalInput({ value, onChange, bare, onBlur, ...rest }: Props) {
  const [text, setText] = useState<string | null>(null);
  const props = {
    inputMode: 'decimal' as const, ...rest, value: text ?? decimalText(value),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      // Chỉ nhận chữ số và 1 dấu lẻ
      const v = e.target.value.replace(/[^\d.,]/g, '').replace(/^([^.,]*[.,])(.*)$/, (_, a: string, b: string) => a + b.replace(/[.,]/g, ''));
      setText(v);
      onChange(parseDecimal(v));
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => { setText(null); onBlur?.(e); },
  };
  return bare ? <input {...props} /> : <Input {...props} />;
}
