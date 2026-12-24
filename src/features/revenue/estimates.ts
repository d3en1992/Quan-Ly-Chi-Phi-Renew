// Đọc / ghi DỰ TOÁN đã chốt (bảng estimates, migration …027): mỗi công trình 1 bản, nằm trong hợp đồng chính.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { fetchLive } from '@/features/reports/api';
import { estimateTotal, newLineId, type EstimateLine } from '@/lib/calc';
import { supabase } from '@/lib/supabase';
import type { ParsedLine } from './estimate-parse';

const sb = supabase as unknown as SupabaseClient;
const num = z.coerce.number().catch(0);
const text = z.string().catch('');
export const estimateLineSchema = z.object({
  id: z.string(), type: z.enum(['group', 'item']), name: text, unit: text, qty: num, price: num, note: text, scope: z.enum(['fixed', 'actual']).optional().catch(undefined),
});
const estimateSchema = z.object({
  id: z.string(), project_id: z.string(), date: z.string().nullable(), total_amount: z.coerce.number(), lines: z.array(estimateLineSchema).catch([]),
  source_file: z.string().nullable(), note: z.string().nullable(), updated_at: z.string(), created_by: z.string().nullable(),
});
export type Estimate = z.infer<typeof estimateSchema>;

export const ESTIMATES_KEY = ['estimates'] as const;
export const useEstimates = () => useQuery({ queryKey: ESTIMATES_KEY, staleTime: 30_000, queryFn: () => fetchLive('estimates', estimateSchema) });

export const fromParsed = (rows: readonly ParsedLine[]): EstimateLine[] => rows.map((r) => ({ id: newLineId(), ...r }));

function friendly(e: { message: string; code?: string }): Error {
  if (e.code === '42501') return new Error('Bạn không có quyền sửa dự toán này.');
  if (e.code === '23505') return new Error('Công trình này đã có dự toán. Tải lại trang rồi sửa bản đó.');
  return new Error(e.message);
}
/** Bỏ dòng trống trước khi lưu */
const tidy = (lines: readonly EstimateLine[]) => lines.filter((l) => l.name.trim() || l.qty || l.price)
  .map(({ id, type, name, unit, qty, price, note, scope }) => ({ id, type, name: name.trim(), unit, qty, price, note, ...(type === 'group' ? { scope: scope ?? 'actual' } : {}) }));

export type EstimateInput = { projectId: string; lines: EstimateLine[]; note: string; old: Pick<Estimate, 'id' | 'updated_at'> | null };
export function useSaveEstimate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (v: EstimateInput) => {
      const lines = tidy(v.lines);
      if (!lines.some((l) => l.type === 'item')) throw new Error('Dự toán chưa có dòng nào.');
      const row = { project_id: v.projectId, lines, total_amount: estimateTotal(lines), note: v.note.trim() || null };
      if (!v.old) {
        const { error } = await sb.from('estimates').insert(row);
        if (error) throw friendly(error);
        return;
      }
      const { data, error } = await sb.from('estimates').update(row).eq('id', v.old.id).eq('updated_at', v.old.updated_at).is('deleted_at', null).select('id');
      if (error) throw friendly(error);
      if (!data?.length) throw new Error('Dự toán vừa được sửa ở máy khác, hoặc do người khác nhập. Đóng rồi mở lại để xem bản mới.');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ESTIMATES_KEY }),
  });
}
export function useDeleteEstimate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await sb.from('estimates').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id');
      if (error) throw friendly(error);
      if (!data?.length) throw new Error('Không xóa được: dự toán do người khác nhập.');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ESTIMATES_KEY }),
  });
}
