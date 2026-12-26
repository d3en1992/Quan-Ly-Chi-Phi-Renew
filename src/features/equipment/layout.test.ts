import { describe, expect, it } from 'vitest';
import { countTypes, splitTwo } from './layout';

const place = (key: string, n: number) => ({ key, title: key, rows: Array.from({ length: n }, (_, i) => `${key}${i}`) });
const shape = (parts: ReturnType<typeof splitTwo<string>>) => parts.map((h) => h.map((g) => `${g.key}:${g.rows.length}/${g.all.length}${g.continued ? '+' : ''}`));

describe('Thiết bị: chia 2 bảng', () => {
  it('đếm loại theo tên, 2 dòng cùng tên là 1 loại', () => {
    expect(countTypes([{ name_id: 'bom' }, { name_id: 'bom' }, { name_id: 'cheo' }])).toBe(2);
  });
  it('cắt ở ranh giới giữa 2 nơi khi gần giữa', () => {
    expect(shape(splitTwo([place('a', 11), place('b', 9)], true))).toEqual([['a:11/11'], ['b:9/9']]);
  });
  it('một nơi quá dài thì cắt giữa, nửa sau ghi tiếp theo', () => {
    expect(shape(splitTwo([place('a', 20)], true))).toEqual([['a:10/20'], ['a:10/20+']]);
    expect(shape(splitTwo([place('a', 2), place('b', 30), place('c', 2)], true))).toEqual([['a:2/2', 'b:15/30'], ['b:15/30+', 'c:2/2']]);
  });
  it('màn hẹp hoặc ít dòng thì một bảng', () => {
    expect(shape(splitTwo([place('a', 20)], false))).toEqual([['a:20/20']]);
    expect(shape(splitTwo([place('a', 5)], true))).toEqual([['a:5/5']]);
  });
  it('không mất, không lặp dòng', () => {
    const src = [place('a', 7), place('b', 1), place('c', 19), place('d', 4)];
    expect(splitTwo(src, true).flat().flatMap((g) => g.rows)).toEqual(src.flatMap((g) => g.rows));
  });
});
