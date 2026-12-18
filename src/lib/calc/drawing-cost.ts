// Tiền Gemini của tab Tối ưu bản vẽ: cộng theo tháng, theo chức năng, so với trần.
// Số tiền từng việc do máy xử lý ghi vào drawing_jobs (gemini_usd, gemini_vnd); ở đây chỉ cộng.
// Việc bị hủy không cộng (chưa chạy Gemini). Việc lỗi vẫn cộng (đã tốn token).

/** Trần tiền Gemini cho cả bộ công cụ bản vẽ (cad-automation README mục 5) */
export const DRAWING_GEMINI_CAP_USD = 40;

export type DrawingCostJob = {
  feature: string;
  status: string;
  created_at: string;
  gemini_usd: number;
  gemini_vnd: number;
};

export type DrawingCostBucket = { key: string; jobs: number; usd: number; vnd: number };

export type DrawingCostSummary = {
  totalUsd: number;
  totalVnd: number;
  jobs: number;
  /** Phần trăm trần đã dùng (0–100+, chưa làm tròn) */
  capPct: number;
  byMonth: DrawingCostBucket[];   // 'YYYY-MM', mới nhất trước
  byFeature: DrawingCostBucket[]; // '01'..'10', tốn nhiều nhất trước
};

/** Tháng theo giờ Việt Nam (UTC+7) của một mốc thời gian ISO */
export function vnMonth(iso: string): string {
  const d = new Date(new Date(iso).getTime() + 7 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// USD lẻ tới 6 chữ số: cộng theo micro-USD (số nguyên) cho khỏi sai số
const toMicro = (usd: number) => Math.round(usd * 1e6);
const fromMicro = (m: number) => m / 1e6;

function bucketize(rows: DrawingCostJob[], keyOf: (r: DrawingCostJob) => string): DrawingCostBucket[] {
  const map = new Map<string, { jobs: number; micro: number; vnd: number }>();
  for (const r of rows) {
    const k = keyOf(r);
    const b = map.get(k) ?? { jobs: 0, micro: 0, vnd: 0 };
    b.jobs += 1; b.micro += toMicro(r.gemini_usd); b.vnd += r.gemini_vnd;
    map.set(k, b);
  }
  return [...map].map(([key, b]) => ({ key, jobs: b.jobs, usd: fromMicro(b.micro), vnd: b.vnd }));
}

export function summarizeDrawingCost(jobs: DrawingCostJob[], capUsd: number = DRAWING_GEMINI_CAP_USD): DrawingCostSummary {
  const rows = jobs.filter((j) => j.status !== 'canceled');
  const micro = rows.reduce((s, r) => s + toMicro(r.gemini_usd), 0);
  const totalUsd = fromMicro(micro);
  return {
    totalUsd,
    totalVnd: rows.reduce((s, r) => s + r.gemini_vnd, 0),
    jobs: rows.length,
    capPct: capUsd > 0 ? (totalUsd / capUsd) * 100 : 0,
    byMonth: bucketize(rows, (r) => vnMonth(r.created_at)).sort((a, b) => b.key.localeCompare(a.key)),
    byFeature: bucketize(rows, (r) => r.feature).sort((a, b) => b.usd - a.usd || a.key.localeCompare(b.key)),
  };
}
