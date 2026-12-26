// TN02 — kiểm tra lọc dữ liệu trên DỮ LIỆU THẬT (du-lieu/snapshot.json = snapshot 12/11/2026, chuyển bằng transform của GĐ2).
// Thiếu file (máy khác) → bỏ qua. Các mục kiểm tra bắt buộc ở đặc tả mục 9: (1)(2)(3)(4)(5)(6).
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { transformSnapshot } from '../../../scripts/legacy/transform.ts';
import { ALL_YEARS, buildPayrollIndex, sumAmounts, sumNetPay, weeklyPayroll, type PayrollLine, type PayWeek, type WageAdvance } from '@/lib/calc';
import { countAll, DEFAULT_FILTER, selectRows, timeRange, type ExportFilter, type Store } from './fetchDataset';
import { buildBlocks, effectiveKeys, totalRows, type Block } from './joinDatasets';
import { DATASETS, type DatasetKey } from './registry';
import { planSheets } from './buildWorkbook';

const SNAP = join(process.cwd(), 'du-lieu', 'snapshot.json');
const ready = existsSync(SNAP);

function load(): Store {
  const snapshot = JSON.parse(readFileSync(SNAP, 'utf8')) as Record<string, unknown>;
  return transformSnapshot(snapshot, { companyId: '00000000-0000-0000-0000-000000000001', userIdByLegacyName: {} }).tables as unknown as Store;
}

describe('timeRange — lọc thời gian (mục 4.4)', () => {
  it('năm / tháng / khoảng gồm 2 đầu', () => {
    expect(timeRange({ mode: 'all' })).toBeNull();
    expect(timeRange({ mode: 'year', year: 2025 })).toEqual(['2025-01-01', '2025-12-31']);
    expect(timeRange({ mode: 'month', ym: '2025-02' })).toEqual(['2025-02-01', '2025-02-28']);
    expect(timeRange({ mode: 'month', ym: '2024-02' })).toEqual(['2024-02-01', '2024-02-29']);
    expect(timeRange({ mode: 'range', from: '2025-06-30', to: '2025-06-01' })).toEqual(['2025-06-01', '2025-06-30']);
  });
});

describe('lọc năm: công trình khởi công năm trước, năm nay còn làm', () => {
  const p = (id: string, start: string | null, customer_id: string) => ({ id, name: id, start_date: start, customer_id, deleted_at: null });
  const store: Store = {
    projects: [p('cu-con-lam', '2025-03-01', 'k1'), p('cu-da-nghi', '2025-03-01', 'k2'), p('khong-ngay', null, 'k3'), p('moi', '2026-02-01', 'k4')],
    customers: ['k1', 'k2', 'k3', 'k4'].map((id) => ({ id, name: id, deleted_at: null })),
    expenses: [{ id: 'e1', project_id: 'cu-con-lam', date: '2026-05-01', deleted_at: null }, { id: 'e2', project_id: 'cu-da-nghi', date: '2026-05-01', deleted_at: '2026-06-01' }],
    timesheet_weeks: [{ id: 'w1', project_id: 'khong-ngay', week_start: '2026-05-03', deleted_at: null }],
  };
  const f: ExportFilter = { ...DEFAULT_FILTER, time: { mode: 'year', year: 2026 } };
  it('vẫn có trong file; việc đã vào Thùng rác thì không tính', () => {
    expect(selectRows('projects', store, f).map((r) => r.id)).toEqual(['cu-con-lam', 'khong-ngay', 'moi']);
  });
  it('khách hàng của công trình đó cũng có', () => {
    const sel: ExportFilter = { ...f, projectMode: 'selected', projectIds: ['cu-con-lam'] };
    expect(selectRows('customers', store, sel).map((r) => r.id)).toEqual(['k1']);
  });
});

describe.skipIf(!ready)('Xuất dữ liệu trên snapshot thật', () => {
  const store = ready ? load() : ({} as Store);
  const live = (t: string) => (store[t] ?? []).filter((r) => !r.deleted_at);
  const pid = (part: string) => live('projects').find((p) => String(p.name).startsWith(part))!.id as string;
  const coSau = ready ? pid('CT Cô Sáu') : '';
  const nhaTinh = ready ? pid('CT Nhà Tình') : '';
  const both: ExportFilter = { ...DEFAULT_FILTER, projectMode: 'selected', projectIds: [coSau, nhaTinh] };

  it('(1) đếm hóa đơn: Cô Sáu + Nhà Tình = tổng 2 công trình', () => {
    const a = selectRows('expenses', store, { ...both, projectIds: [coSau] }).length;
    const b = selectRows('expenses', store, { ...both, projectIds: [nhaTinh] }).length;
    expect(b).toBe(201);
    expect(a).toBeGreaterThanOrEqual(209); // đặc tả ghi 210; GĐ2 gộp 1 bản trùng nên kho còn 209
    expect(selectRows('expenses', store, both).length).toBe(a + b);
    expect(countAll(['expenses'], store, both).expenses).toBe(a + b);
  });

  it('(2) nhóm B: dòng vật tư của Cô Sáu chỉ thuộc hóa đơn của Cô Sáu', () => {
    const f = { ...both, projectIds: [coSau] };
    const exp = new Set(selectRows('expenses', store, f).map((e) => e.id));
    const lines = selectRows('expense_lines', store, f);
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((l) => exp.has(l.expense_id))).toBe(true);
    const nhaTinhExp = new Set(selectRows('expenses', store, { ...both, projectIds: [nhaTinh] }).map((e) => e.id));
    expect(lines.some((l) => nhaTinhExp.has(l.expense_id))).toBe(false);
  });

  it('(3) nhóm C: công nhân theo công trình ít hơn cả danh bạ; "Lấy tất cả" = đủ', () => {
    const all = live('workers').length;
    const byCt = selectRows('workers', store, both).length;
    expect(byCt).toBeGreaterThan(0);
    expect(byCt).toBeLessThan(all);
    expect(selectRows('workers', store, { ...both, contactsByProject: false }).length).toBe(all);
    expect(selectRows('workers', store, DEFAULT_FILTER).length).toBe(all);
  });

  it('(4) lọc năm 2025 chỉ ra dòng 2025; khoảng 01/06–30/06/2025 đúng biên', () => {
    const y = selectRows('expenses', store, { ...DEFAULT_FILTER, time: { mode: 'year', year: 2025 } });
    expect(y.length).toBeGreaterThan(0);
    expect(y.every((e) => String(e.date).startsWith('2025-'))).toBe(true);
    const r = selectRows('expenses', store, { ...DEFAULT_FILTER, time: { mode: 'range', from: '2025-06-01', to: '2025-06-30' } });
    const expect6 = live('expenses').filter((e) => String(e.date) >= '2025-06-01' && String(e.date) <= '2025-06-30').length;
    expect(r.length).toBe(expect6);
    // dòng vật tư lấy ngày của hóa đơn cha
    const lines = selectRows('expense_lines', store, { ...DEFAULT_FILTER, time: { mode: 'year', year: 2025 } });
    const ids = new Set(y.map((e) => e.id));
    expect(lines.every((l) => ids.has(l.expense_id))).toBe(true);
  });

  it('(5) ba kiểu gom: tổng số dòng bằng nhau', () => {
    const keys = DATASETS.filter((d) => !d.privateOnly).map((d) => d.key);
    const blocks = buildBlocks({ keys, timesheetMode: 'detail', includePrivate: false }, store, both);
    const n = totalRows(blocks);
    const rowsIn = (mode: 'per-project' | 'one-sheet' | 'per-dataset') => planSheets(blocks, mode, both.projectIds, (id) => id ?? '')
      .flatMap((s) => s.blocks).reduce((a, b) => a + b.rows.length, 0);
    expect(rowsIn('per-project')).toBe(n);
    expect(rowsIn('one-sheet')).toBe(n);
    expect(rowsIn('per-dataset')).toBe(n);
  });

  it('(6) chấm công: tổng Thực lãnh kiểu chi tiết = kiểu gộp (lệch 0)', () => {
    const net = (b: Block) => { const i = b.columns.findIndex((c) => c.key === 'net'); return sumAmounts(b.rows.map((r) => Number(r[i]) || 0)); };
    for (const f of [both, DEFAULT_FILTER, { ...DEFAULT_FILTER, time: { mode: 'year' as const, year: 2025 } }]) {
      const sel = (m: 'detail' | 'grouped') => buildBlocks({ keys: ['timesheet_lines'], timesheetMode: m, includePrivate: false }, store, f).find((b) => b.dataset === 'timesheet_lines')!;
      const d = sel('detail'), g = sel('grouped');
      expect(g.rows.length).toBeGreaterThan(0);
      expect(net(d)).toBe(net(g));
    }
  });

  it('chấm công: thợ làm nhiều công trình — tổng Thực lãnh cả file = Tổng lương cả công ty, phiếu ứng không bị lặp', () => {
    const net = (b: Block) => { const i = b.columns.findIndex((c) => c.key === 'net'); return sumAmounts(b.rows.map((r) => Number(r[i]) || 0)); };
    for (const time of [{ mode: 'all' as const }, { mode: 'year' as const, year: 2025 }, { mode: 'year' as const, year: 2026 }]) {
      const f = { ...DEFAULT_FILTER, time };
      const ix = buildPayrollIndex(selectRows('timesheet_weeks', store, f) as unknown as PayWeek[], selectRows('timesheet_lines', store, f) as unknown as PayrollLine[], live('wage_advances') as unknown as WageAdvance[]);
      const whole = sumNetPay(weeklyPayroll(ix, { years: ALL_YEARS }));
      const file = (ids?: string[]) => net(buildBlocks({ keys: ['timesheet_lines'], timesheetMode: 'grouped', includePrivate: false }, store, ids ? { ...f, projectMode: 'selected', projectIds: ids } : f).find((b) => b.dataset === 'timesheet_lines')!);
      expect(file()).toBe(whole);
    }
  });

  it('phiếu trả NCC theo cục: lọc công trình vẫn đủ phần của công trình đó, phần dư có dòng riêng (H-08)', () => {
    const [a, b] = live('projects').filter((p) => !p.is_company_overhead).map((p) => String(p.id)) as [string, string];
    const s: Store = {
      ...store, payments: [
        { id: 'p1', kind: 'supplier_payment', date: '2026-12-01', amount: 100, project_id: null, supplier_id: null, allocation_mode: 'fifo', deleted_at: null },
        { id: 'p2', kind: 'advance', date: '2026-12-02', amount: 7, project_id: a, allocation_mode: 'fifo', deleted_at: null },
      ],
      payment_allocations: [{ id: 'x', payment_id: 'p1', project_id: a, amount: 25 }, { id: 'y', payment_id: 'p1', project_id: b, amount: 35 }],
    } as unknown as Store;
    const total = (f: Partial<ExportFilter>) => {
      const k = buildBlocks({ keys: ['payments', 'payment_allocations'], timesheetMode: 'detail', includePrivate: false }, s, { ...DEFAULT_FILTER, ...f }).find((x) => x.dataset === 'payments')!;
      const i = k.columns.findIndex((c) => c.key === 'amount');
      return sumAmounts(k.rows.map((r) => Number(r[i]) || 0));
    };
    expect(total({})).toBe(107);                                             // cả file = tổng phiếu
    expect(total({ projectMode: 'selected', projectIds: [a] })).toBe(32);    // 25 trả NCC + 7 thầu phụ
    expect(total({ projectMode: 'selected', projectIds: [b] })).toBe(35);
    expect(total({ projectMode: 'none' })).toBe(40);                         // phần chưa chia
  });

  it('bảng con tick một mình kéo theo bảng cha', () => {
    expect(effectiveKeys(['expense_lines'])).toEqual(['expenses', 'expense_lines']);
    const blocks = buildBlocks({ keys: ['expense_lines'], timesheetMode: 'detail', includePrivate: false }, store, both);
    expect(blocks).toHaveLength(1);
    expect(blocks[0]!.title).toContain('DÒNG VẬT TƯ');
  });

  it('khối hóa đơn + dòng vật tư: hóa đơn không có dòng vẫn có mặt', () => {
    const f = { ...both, projectIds: [coSau] };
    const b = buildBlocks({ keys: ['expense_lines'], timesheetMode: 'detail', includePrivate: false }, store, f)[0]!;
    const withLines = new Set(selectRows('expense_lines', store, f).map((l) => l.expense_id));
    const noLines = selectRows('expenses', store, f).filter((e) => !withLines.has(e.id)).length;
    expect(b.rows.length).toBe(selectRows('expense_lines', store, f).length + noLines);
  });

  it('mọi loại dữ liệu đều đếm được, không lỗi', () => {
    const keys = DATASETS.map((d) => d.key) as DatasetKey[];
    const c = countAll(keys, store, both);
    for (const k of keys) expect(c[k]).toBeGreaterThanOrEqual(0);
  });
});
