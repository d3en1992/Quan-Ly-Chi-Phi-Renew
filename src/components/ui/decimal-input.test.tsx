import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { DecimalInput, parseDecimal } from './decimal-input';

function Box({ log }: { log: (n: number | null) => void }) {
  const [v, setV] = useState<number | null>(null);
  return <DecimalInput aria-label="kl" value={v} onChange={(n) => { setV(n); log(n); }} />;
}

describe('ô số lẻ (M-08)', () => {
  it('gõ từng phím "12,5" ra 12.5, không thành 125; rời ô viết lại gọn', () => {
    const seen: (number | null)[] = [];
    render(<Box log={(n) => seen.push(n)} />);
    const el = screen.getByLabelText('kl') as HTMLInputElement;
    for (const ch of '12,5') fireEvent.change(el, { target: { value: el.value + ch } });
    expect(el.value).toBe('12,5');
    expect(seen).toEqual([1, 12, 12, 12.5]);
    fireEvent.change(el, { target: { value: '7,' } });
    fireEvent.blur(el);
    expect(el.value).toBe('7');
  });
  it('chữ lạ, trống → null', () => expect([',', '', 'abc', '0,75'].map(parseDecimal)).toEqual([null, null, null, 0.75]));
});
