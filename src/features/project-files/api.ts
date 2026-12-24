// HỒ SƠ công trình: tệp hợp đồng, dự toán, quyết toán để tra lại (bảng project_files, migration …027; tệp ở kho documents).
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { docFromFile, removeDoc, uploadDoc } from '@/features/attachments/api';
import { fetchLive } from '@/features/reports/api';
import { supabase } from '@/lib/supabase';

const sb = supabase as unknown as SupabaseClient;
export const FILE_KINDS = ['contract', 'estimate', 'settlement'] as const;
export type FileKind = (typeof FILE_KINDS)[number];
export const FILE_KIND: Record<FileKind, string> = { contract: 'Hợp đồng', estimate: 'Dự toán', settlement: 'Quyết toán' };

const fileSchema = z.object({
  id: z.string(), project_id: z.string(), kind: z.enum(FILE_KINDS), name: z.string(), storage_path: z.string(), size_bytes: z.coerce.number(),
  amount: z.coerce.number().nullable().catch(null), note: z.string().nullable(), created_by: z.string().nullable(), created_at: z.string(),
});
export type ProjectFile = z.infer<typeof fileSchema>;

const KEY = ['project-files'] as const;
export const useProjectFiles = () => useQuery({ queryKey: KEY, staleTime: 60_000, queryFn: () => fetchLive('project_files', fileSchema) });

/** Xếp theo loại (hợp đồng → dự toán → quyết toán) rồi tên */
export const sortFiles = (xs: readonly ProjectFile[]) =>
  [...xs].sort((a, b) => FILE_KINDS.indexOf(a.kind) - FILE_KINDS.indexOf(b.kind) || a.name.localeCompare(b.name, 'vi', { numeric: true }));

const friendly = (e: { message: string; code?: string }) => new Error(e.code === '42501' ? 'Bạn không có quyền sửa hồ sơ công trình.' : e.message);

export function useAddProjectFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: { projectId: string; kind: FileKind; file: File; companyId: string }) => {
      const doc = await docFromFile(v.file);
      const path = await uploadDoc('documents', v.companyId, doc);
      const { error } = await sb.from('project_files').insert({ project_id: v.projectId, kind: v.kind, name: v.file.name, storage_path: path, size_bytes: doc.blob.size });
      if (error) { await removeDoc('documents', path); throw friendly(error); }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
/** Xóa mềm: tệp còn trong kho, khôi phục được ở Thùng rác */
export function useDeleteProjectFile() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await sb.from('project_files').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id');
      if (error) throw friendly(error);
      if (!data?.length) throw new Error('Không xóa được: tệp do người khác thêm.');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: KEY }),
  });
}
export async function fileUrl(path: string): Promise<string> {
  const { data, error } = await sb.storage.from('documents').createSignedUrl(path, 3600);
  if (error) throw new Error(`Không mở được tệp: ${error.message}`);
  return data.signedUrl;
}
