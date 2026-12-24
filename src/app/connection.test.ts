import { describe, expect, it } from 'vitest';
import { connState } from './connection';

describe('trạng thái mạng', () => {
  it('mất mạng thắng mọi trạng thái khác', () => {
    expect(connState(false, 'on', true)).toBe('offline');
    expect(connState(false, 'off', false)).toBe('offline');
  });
  it('có mạng nhưng rớt máy chủ → đang nối lại, không báo xanh', () => {
    expect(connState(true, 'off', false)).toBe('reconnecting');
  });
  it('đang lưu, mới mở app, bình thường', () => {
    expect(connState(true, 'on', true)).toBe('saving');
    expect(connState(true, 'connecting', false)).toBe('connecting');
    expect(connState(true, 'on', false)).toBe('online');
  });
});
