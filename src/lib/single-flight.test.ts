import { describe, expect, it } from 'vitest';
import { singleFlight } from './single-flight';

describe('chặn lưu 2 lần', () => {
  it('2 lần gọi liền nhau trong cùng một nhịp: chỉ chạy 1; xong rồi thì gọi lại được', () => {
    const go = singleFlight();
    let n = 0; let finish = () => {};
    const run = (done: () => void) => { n++; finish = done; };
    expect(go(run)).toBe(true);
    expect(go(run)).toBe(false);
    expect(n).toBe(1);
    finish();
    expect(go(run)).toBe(true);
    expect(n).toBe(2);
  });
  it('lỗi ngay lúc gọi thì không kẹt khóa', () => {
    const go = singleFlight();
    expect(() => go(() => { throw new Error('x'); })).toThrow('x');
    expect(go(() => {})).toBe(true);
  });
});
