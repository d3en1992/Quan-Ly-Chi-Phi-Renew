// Đọc / ghi bảng quyết toán gửi khách. Lưu có kiểm tra phiên bản (updated_at): người khác vừa sửa thì báo, không ghi đè.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSingleFlight } from '@/lib/single-flight';
import type { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { fetchLive } from '@/features/reports/api';
import { docTotals } from '@/lib/calc';
import { supabase } from '@/lib/supabase';
import { moneyOf } from './model';
import { docSchema, type DocDraft, type SettlementDoc } from './schema';

const sb = supabase as unknown as SupabaseClient;
export const DOCS_KEY = ['settlement-docs'] as const;
const COLS = Object.keys(docSchema.shape).join(',');

export function useSettlementDocs() {
  return useQuery({ queryKey: DOCS_KEY, staleTime: 15_000, queryFn: () => fetchLive('settlement_docs', docSchema) });
}

/** Vai trò công nhân theo Danh Bạ (C / T / P) để chia công thợ và công phụ */
export function useWorkerRoles() {
  return useQuery({
    queryKey: ['worker-roles'], staleTime: 60_000,
    queryFn: async () => new Map((await fetchLive('workers', z.object({ id: z.string(), role: z.string().nullable() }))).map((w) => [w.id, w.role ?? ''])),
  });
}

function friendly(e: { message: string; code?: string }): Error {
  if (e.code === '42501') return new Error('Bạn không có quyền lập / sửa bảng quyết toán này.');
  return new Error(e.message);
}
const rowOf = (d: DocDraft) => ({
  project_id: d.project_id, kind: d.kind, status: d.status, doc_no: d.doc_no.trim(), date: d.date, header: d.header, lines: d.lines,
  contract_value: Math.round(d.contract_value), advance_amount: Math.round(d.advance_amount), warranty_amount: Math.round(d.warranty_amount), total_amount: docTotals(moneyOf(d)).total,
});

export async function createDoc(d: DocDraft): Promise<SettlementDoc> {
  const { data, error } = await sb.from('settlement_docs').insert(rowOf(d)).select(COLS).single();
  if (error) throw friendly(error);
  return docSchema.parse(data);
}

export class ConflictError extends Error {}
export async function saveDoc(id: string, version: string, d: DocDraft): Promise<SettlementDoc> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date)) throw new Error('Chọn ngày quyết toán');
  const { data, error } = await sb.from('settlement_docs').update(rowOf(d)).eq('id', id).eq('updated_at', version).is('deleted_at', null).select(COLS);
  if (error) throw friendly(error);
  if (!data?.length) throw new ConflictError('Bản này vừa được sửa / xóa ở máy khác, hoặc do người khác lập.');
  return docSchema.parse(data[0]);
}

/** Đọc thẳng bản mới nhất trong kho; null = đã bị xóa */
export async function fetchDoc(id: string): Promise<SettlementDoc | null> {
  const { data, error } = await sb.from('settlement_docs').select(COLS).eq('id', id).is('deleted_at', null).maybeSingle();
  if (error) throw friendly(error);
  return data ? docSchema.parse(data) : null;
}

export function useDocCache() {
  const qc = useQueryClient();
  return (row: SettlementDoc) => qc.setQueryData<SettlementDoc[]>(DOCS_KEY, (xs) => (xs ? [...xs.filter((x) => x.id !== row.id), row] : xs));
}
export function useCreateDoc() {
  const put = useDocCache();
  return useSingleFlight(useMutation({ mutationFn: createDoc, onSuccess: put }));
}
export function useDeleteDoc() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await sb.from('settlement_docs').update({ deleted_at: new Date().toISOString() }).eq('id', id).select('id');
      if (error) throw friendly(error);
      if (!data?.length) throw new Error('Không xóa được: bản này do người khác lập (cần quyền "Sửa / xóa dòng người khác nhập").');
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: DOCS_KEY }),
  });
}
