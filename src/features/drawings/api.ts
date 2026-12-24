// Đọc / ghi cho tab Tối ưu bản vẽ. Gửi việc: Edge Function `drawing-jobs` tạo việc, trả link tạm → trình duyệt đưa file thẳng lên
// máy chủ bản vẽ → bấm chạy. Máy chủ không tự ghi vào kho: app hỏi lại 5 giây / lần khi còn việc đang chạy (`useSyncJobs`).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { fetchLive } from '@/features/reports/api';
import type { FeatureStep, StepFile } from './features';



const fileSchema = z.object({ name: z.string(), size: z.coerce.number().optional(), path: z.string().optional() });

const jobSchema = z.object({
  id: z.string(),
  project_id: z.string().nullable(),
  feature: z.string(),
  step: z.string().nullable(),
  title: z.string(),
  status: z.enum(['queued', 'running', 'done', 'failed', 'canceled']),
  progress: z.string().nullable(),
  options: z.object({ notes: z.array(z.string()).optional(), seconds: z.number().optional() }).passthrough(),
  input_files: z.array(fileSchema),
  output_files: z.array(fileSchema),
  error: z.string().nullable(),
  gemini_usd: z.coerce.number(),
  gemini_vnd: z.coerce.number(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
  created_at: z.string(),
  created_by: z.string().nullable(),
});
const projectSchema = z.object({ id: z.string(), name: z.string(), deleted_at: z.string().nullable() });
const profileSchema = z.object({ id: z.string(), display_name: z.string() });

export type DrawingJob = z.infer<typeof jobSchema>;
export type JobStatus = DrawingJob['status'];

export const JOB_STATUS: Record<JobStatus, { label: string; tone: 'good' | 'bad' | 'warn' | 'accent' | 'neutral' }> = {
  queued: { label: 'Chờ xử lý', tone: 'neutral' },
  running: { label: 'Đang làm', tone: 'accent' },
  done: { label: 'Xong', tone: 'good' },
  failed: { label: 'Lỗi', tone: 'bad' },
  canceled: { label: 'Đã hủy', tone: 'neutral' },
};

export type DrawingData = {
  jobs: DrawingJob[]; // mới nhất trước
  projects: { id: string; name: string }[]; // công trình còn dùng, để chọn khi gửi
  projectName: (id: string | null) => string;
  userName: (id: string | null) => string;
};

export const DRAWINGS_KEY = ['drawing-jobs'] as const;

async function fetchDrawingData(): Promise<DrawingData> {
  const [jobs, projects, profiles] = await Promise.all([
    fetchLive('drawing_jobs', jobSchema),
    fetchLive('projects', projectSchema, false),
    fetchLive('profiles', profileSchema, false).catch(() => [] as z.infer<typeof profileSchema>[]),
  ]);
  const pm = new Map(projects.map((p) => [p.id, p.name]));
  const um = new Map(profiles.map((p) => [p.id, p.display_name]));
  return {
    jobs: [...jobs].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    projects: projects.filter((p) => !p.deleted_at).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    projectName: (id) => (id ? pm.get(id) ?? '—' : 'Không gắn công trình'),
    userName: (id) => (id ? um.get(id) ?? '—' : '—'),
  };
}

export function useDrawingData() {
  return useQuery({ queryKey: DRAWINGS_KEY, queryFn: fetchDrawingData });
}

/** Gọi Edge Function drawing-jobs; lỗi trả về câu tiếng Việt từ máy chủ */
async function callServer<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('drawing-jobs', { body });
  if (!error) return data as T;
  let msg = 'Không gọi được máy chủ, kiểm tra mạng rồi thử lại';
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') {
    try { msg = ((await ctx.json()) as { error?: string }).error ?? msg; } catch { /* giữ câu chung */ }
  }
  throw new Error(msg);
}

/** Đưa một file lên link tạm, báo phần trăm (fetch không báo được tiến độ nên dùng XHR) */
function putFile(url: string, file: File, onLoaded: (bytes: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = (e) => onLoaded(e.loaded);
    x.onerror = () => reject(new Error('Mạng bị ngắt khi đang tải file lên. Gửi lại nhé.'));
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) return resolve();
      let msg = `Tải file lên lỗi (${x.status})`;
      try { msg = (JSON.parse(x.responseText) as { detail?: string }).detail ?? msg; } catch { /* giữ câu chung */ }
      reject(new Error(msg));
    };
    x.send(file);
  });
}

export type SendInput = {
  feature: string;
  step: FeatureStep;
  title: string;
  projectId: string | null;
  files: Partial<Record<StepFile['role'], File>>;
  options: { gemini?: boolean; nho_chi_tret?: boolean; ghi_chu?: string; thang_may?: string };
};

/** Gửi một bộ bản vẽ: tạo việc → tải file → bắt đầu. Tải hỏng giữa chừng thì hủy việc, không để treo. */
export function useSendJob(onProgress: (pct: number) => void) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SendInput) => {
      const files = input.step.files.flatMap((f) => { const file = input.files[f.role]; return file ? [[f.role, file] as const] : []; });
      onProgress(0);
      const job = await callServer<{ job_id: string; upload: Record<string, string> }>({
        action: 'create', feature: input.feature, step: input.step.key, title: input.title, project_id: input.projectId,
        files: Object.fromEntries(files.map(([r, f]) => [r, f.name])), sizes: Object.fromEntries(files.map(([r, f]) => [r, f.size])),
        options: { ...input.options, ten: input.title },
      });
      try {
        const total = files.reduce((s, [, f]) => s + f.size, 0);
        let before = 0;
        for (const [role, file] of files) {
          await putFile(job.upload[role]!, file, (b) => onProgress(Math.min(99, Math.round(((before + b) / total) * 100))));
          before += file.size;
        }
        await callServer({ action: 'start', job_id: job.job_id });
      } catch (e) {
        await callServer({ action: 'cancel', job_id: job.job_id }).catch(() => undefined);
        throw e;
      }
      return job.job_id;
    },
    onSettled: () => qc.invalidateQueries({ queryKey: DRAWINGS_KEY }),
  });
}

/** Còn việc chờ / đang làm thì hỏi máy chủ mỗi 5 giây rồi tải lại danh sách. Đóng app giữa chừng không sao: mở lại là hỏi tiếp. */
export function useSyncJobs(active: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: ['drawing-sync'],
    enabled: active,
    refetchInterval: 5000,
    staleTime: 4000,
    retry: false,
    queryFn: async () => {
      const r = await callServer<{ active: number }>({ action: 'sync' });
      await qc.invalidateQueries({ queryKey: DRAWINGS_KEY });
      return r.active;
    },
  });
}

/** Link tải từng file kết quả (sống 60 phút) */
export function useJobLinks(job: DrawingJob | null) {
  return useQuery({
    queryKey: ['drawing-links', job?.id],
    enabled: job?.status === 'done',
    staleTime: 50 * 60 * 1000,
    gcTime: 50 * 60 * 1000,
    retry: false,
    queryFn: async () => (await callServer<{ links: Record<string, string> }>({ action: 'links', job_id: job!.id })).links,
  });
}

/** Hủy việc còn chờ (máy xử lý chưa nhận) */
export function useCancelJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => callServer<{ ok: true }>({ action: 'cancel', job_id: id }),
    onSettled: () => qc.invalidateQueries({ queryKey: DRAWINGS_KEY }),
  });
}
