// Dữ liệu 1 bảng quyết toán gửi khách (bảng settlement_docs, migration …025), kiểm tra bằng Zod khi đọc từ kho.
import { z } from 'zod';
import type { DocLine } from '@/lib/calc';

const money = z.coerce.number();
const lineSchema: z.ZodType<DocLine, z.ZodTypeDef, unknown> = z.object({
  id: z.string(), type: z.enum(['group', 'item']), name: z.string().catch(''), unit: z.string().catch(''), qty: money.catch(0), price: money.catch(0),
  note: z.string().catch(''), base: z.number().nullable().catch(null), key: z.string().catch(''), edited: z.boolean().catch(false),
});
export const headerSchema = z.object({
  company: z.string().catch(''), title: z.string().catch(''), owner: z.string().catch(''), address: z.string().catch(''), scope: z.string().catch(''),
  /** Căn cứ hợp đồng: "Hợp đồng số 03 - XDHT ngày 08/03/2025" */
  basis: z.string().catch(''),
  place: z.string().catch('TP HCM'),
  /** Số "khách đã ứng" từ đâu ra: app = lấy từ phiếu thu; hand = người không có quyền Thu tiền tự gõ. Bản cũ không ghi = coi như app. */
  advanceFrom: z.enum(['app', 'hand']).optional().catch(undefined),
  rounding: z.object({ mode: z.enum(['none', 'auto', 'manual']), value: money }).catch({ mode: 'none', value: 0 }),
});
export type DocHeader = z.infer<typeof headerSchema>;

export const docSchema = z.object({
  id: z.string(), project_id: z.string(), kind: z.enum(['repair', 'contract']), status: z.enum(['draft', 'sent']), doc_no: z.string(), date: z.string(),
  header: headerSchema,
  lines: z.object({ up: z.array(lineSchema).catch([]), down: z.array(lineSchema).catch([]) }).catch({ up: [], down: [] }),
  contract_value: money, advance_amount: money, warranty_amount: money, total_amount: money,
  updated_at: z.string(), created_by: z.string().nullable(),
});
export type SettlementDoc = z.infer<typeof docSchema>;
/** Phần người dùng sửa được */
export type DocDraft = Omit<SettlementDoc, 'id' | 'updated_at' | 'created_by' | 'total_amount'>;
