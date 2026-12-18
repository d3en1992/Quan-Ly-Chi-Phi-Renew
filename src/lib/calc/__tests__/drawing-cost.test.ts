import { describe, expect, it } from 'vitest';
import { summarizeDrawingCost, vnMonth, type DrawingCostJob } from '../drawing-cost';

const job = (p: Partial<DrawingCostJob>): DrawingCostJob => ({
  feature: '01', status: 'done', created_at: '2026-12-18T03:00:00Z', gemini_usd: 0, gemini_vnd: 0, ...p,
});

describe('tiền Gemini tab Tối ưu bản vẽ', () => {
  it('tháng theo giờ Việt Nam', () => {
    expect(vnMonth('2026-12-31T16:59:59Z')).toBe('2026-12');
    expect(vnMonth('2026-12-31T17:00:00Z')).toBe('2027-01');
  });

  it('cộng theo tháng, theo chức năng; bỏ việc hủy; việc lỗi vẫn tính', () => {
    const s = summarizeDrawingCost([
      // 3 việc thử 18/12/2026 trên 4 file hết 0,243 USD ≈ 6.400đ (README chức năng 1)
      job({ gemini_usd: 0.081, gemini_vnd: 2133 }),
      job({ gemini_usd: 0.081, gemini_vnd: 2133, status: 'failed' }),
      job({ gemini_usd: 0.081, gemini_vnd: 2134 }),
      job({ gemini_usd: 5, gemini_vnd: 131000, status: 'canceled' }),
      job({ feature: '03', created_at: '2027-01-02T01:00:00Z', gemini_usd: 0.1, gemini_vnd: 2600 }),
    ]);
    expect(s.jobs).toBe(4);
    expect(s.totalUsd).toBe(0.343);
    expect(s.totalVnd).toBe(9000);
    expect(s.capPct).toBeCloseTo(0.8575, 6);
    expect(s.byMonth).toEqual([
      { key: '2027-01', jobs: 1, usd: 0.1, vnd: 2600 },
      { key: '2026-12', jobs: 3, usd: 0.243, vnd: 6400 },
    ]);
    expect(s.byFeature.map((b) => b.key)).toEqual(['01', '03']);
  });

  it('không có việc nào', () => {
    const s = summarizeDrawingCost([]);
    expect(s).toMatchObject({ jobs: 0, totalUsd: 0, totalVnd: 0, capPct: 0, byMonth: [], byFeature: [] });
  });
});
