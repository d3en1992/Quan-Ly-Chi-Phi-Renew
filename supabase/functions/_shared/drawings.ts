// Quy đổi giữa máy chủ bản vẽ (Cloud Run, tiếng Việt) và bảng drawing_jobs. Hàm thuần, có test: src/features/drawings/server.test.ts

/** Trạng thái một việc bên máy chủ: cad-automation\trien-khai-ban-ve\chuc-nang\01-chuan-hoa\dong-goi\may-chu\main.py */
export type ServerJob = {
  id: string;
  trang_thai: 'cho-file' | 'cho' | 'dang-lam' | 'xong' | 'loi' | 'huy';
  buoc?: string | null;
  loi?: string | null;
  ket_qua?: string[];
  co?: number[];
  ghi_chu?: string[];
  giay?: number;
  chi_phi?: { usd?: number; vnd?: number };
};

export type JobRow = {
  id: string;
  status: string;
  progress: string | null;
  external_id: string | null;
  options: Record<string, unknown>;
  started_at: string | null;
  created_at: string;
};

const UPLOAD_TIMEOUT_MS = 60 * 60 * 1000;
const isResult = (name: string) => /\.(dwg|png)$/i.test(name);

/** Cột cần đổi trong drawing_jobs theo trạng thái máy chủ; null = không có gì mới (khỏi báo realtime vô ích). */
export function patchFromServer(row: JobRow, s: ServerJob | null, now: Date): Record<string, unknown> | null {
  const iso = now.toISOString();
  if (!s) return { status: 'failed', error: 'Máy chủ không còn giữ việc này. Gửi lại file.', progress: null, finished_at: iso };
  const cost = { gemini_usd: s.chi_phi?.usd ?? 0, gemini_vnd: Math.round(s.chi_phi?.vnd ?? 0) };
  switch (s.trang_thai) {
    case 'cho-file':
      return now.getTime() - new Date(row.created_at).getTime() > UPLOAD_TIMEOUT_MS
        ? { status: 'failed', error: 'File chưa tải lên xong. Gửi lại.', progress: null, finished_at: iso } : null;
    case 'cho':
      return row.progress === 'Chờ tới lượt' ? null : { progress: 'Chờ tới lượt' };
    case 'dang-lam': {
      const progress = (s.buoc ?? 'Đang làm').replace(/\s+\d+\/\d+$/, ''); // "Xuất ảnh xem 3/8" → bỏ số, mỗi bước báo một lần
      return row.status === 'running' && row.progress === progress ? null : { status: 'running', progress, started_at: row.started_at ?? iso };
    }
    case 'xong':
      return {
        status: 'done', progress: null, error: null, finished_at: iso, ...cost,
        output_files: (s.ket_qua ?? []).map((name, i) => ({ name, size: s.co?.[i] ?? 0 })).filter((f) => isResult(f.name)),
        options: { ...row.options, notes: s.ghi_chu ?? [], seconds: s.giay ?? 0 },
      };
    case 'huy':
      return { status: 'canceled', progress: null, finished_at: iso };
    default:
      return { status: 'failed', error: s.loi ?? 'Lỗi không rõ', progress: null, finished_at: iso, ...cost };
  }
}

/** Phần đã có bên máy chủ, theo chức năng. Khớp `steps` ở src/features/drawings/features.ts (có test). */
const ELECTRIC = ['dien-tu-dong', 'dien-chi-tiet']; // điện động lực, chiếu sáng ra chung một bộ
const STEPS: Record<string, string[]> = { '01': ['chuan-hoa', 'lam-sach', 'mat-tien'], '02': ['cua-tu-dong'], '03': ELECTRIC, '04': ELECTRIC, '05': ['nuoc-tu-dong', 'nuoc-chi-tiet'], '06': ['tran-theo-den', 'tran-tu-dong'], '07': ['gach-tu-dong'] };
export const stepAllowed = (feature: string, step: string) => Object.hasOwn(STEPS, feature) && STEPS[feature]!.includes(step);

/** Tùy chọn gửi sang máy chủ: chỉ nhận đúng những ô có trên form của phần đó */
export function jobOptions(step: string, o: Record<string, unknown>): { gemini: boolean; ten: string; nho_chi_tret?: boolean; ghi_chu?: string; thang_may?: string } {
  const ten = String(o.ten ?? '').trim().slice(0, 200);
  if (step === 'chuan-hoa') return { gemini: o.gemini === true, ten };
  if (step.startsWith('cua-')) return { gemini: false, ten }; // không gọi AI
  if (step.startsWith('dien-') || step === 'tran-tu-dong') return { gemini: false, ten, thang_may: o.thang_may === 'co' || o.thang_may === 'khong' ? o.thang_may : '' }; // không gọi AI; rỗng = máy tự nhận theo bản vẽ
  if (step.startsWith('tran-') || step.startsWith('gach-')) return { gemini: false, ten }; // không gọi AI
  if (step.startsWith('nuoc-')) return { gemini: true, ten }; // AI chỉ gọi tên khối lạ (bồn cầu, chậu rửa); hàm drawing-jobs tắt khi chạm trần
  return { gemini: true, ten, nho_chi_tret: o.nho_chi_tret === true, ghi_chu: String(o.ghi_chu ?? '').trim().slice(0, 500) };
}
