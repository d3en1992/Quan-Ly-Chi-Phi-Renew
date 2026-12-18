// Đọc / ghi cho tab Tối ưu bản vẽ. Đợt 1 (18/12/2026): chỉ đọc danh sách việc và hủy việc đang chờ.
// Gửi việc (tải DWG lên Google Cloud Storage, gọi Cloud Run qua Edge Function) làm ở đợt 2.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { supabase } from '@/lib/supabase';
import { fetchLive } from '@/features/reports/api';

const sb = supabase as unknown as SupabaseClient;

const fileSchema = z.object({ name: z.string(), size: z.coerce.number().optional(), path: z.string().optional() });

const jobSchema = z.object({
  id: z.string(),
  project_id: z.string().nullable(),
  feature: z.string(),
  step: z.string().nullable(),
  title: z.string(),
  status: z.enum(['queued', 'running', 'done', 'failed', 'canceled']),
  progress: z.string().nullable(),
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
const projectSchema = z.object({ id: z.string(), name: z.string() });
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
    projectName: (id) => (id ? pm.get(id) ?? '—' : 'Không gắn công trình'),
    userName: (id) => (id ? um.get(id) ?? '—' : '—'),
  };
}

export function useDrawingData() {
  return useQuery({ queryKey: DRAWINGS_KEY, queryFn: fetchDrawingData });
}

/** Hủy việc còn chờ (máy xử lý chưa nhận) */
export function useCancelJob() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await sb.from('drawing_jobs').update({ status: 'canceled' }).eq('id', id).eq('status', 'queued').select('id');
      if (error) throw new Error(error.message);
      if (!data?.length) throw new Error('Việc đã được nhận xử lý, không hủy được nữa');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: DRAWINGS_KEY }),
  });
}
