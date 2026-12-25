import { describe, expect, it } from 'vitest';
import { jobOptions, patchFromServer, stepAllowed, type JobRow } from '../../../supabase/functions/_shared/drawings.ts';
import { DRAWING_FEATURES, fileProblem } from './features';

const now = new Date('2026-12-19T05:00:00Z');
const row: JobRow = { id: 'a', status: 'queued', progress: null, external_id: 'x', options: { gemini: true }, started_at: null, created_at: '2026-12-19T04:59:00Z' };

describe('patchFromServer', () => {
  it('đang làm: bỏ số đếm, cùng bước thì không ghi lại', () => {
    const p = patchFromServer(row, { id: 'x', trang_thai: 'dang-lam', buoc: 'Xuất ảnh xem 3/8' }, now);
    expect(p).toMatchObject({ status: 'running', progress: 'Xuất ảnh xem', started_at: now.toISOString() });
    expect(patchFromServer({ ...row, status: 'running', progress: 'Xuất ảnh xem' }, { id: 'x', trang_thai: 'dang-lam', buoc: 'Xuất ảnh xem 4/8' }, now)).toBeNull();
  });
  it('xong: giữ DWG và ảnh, bỏ báo cáo máy, giữ tùy chọn cũ, ghi tiền', () => {
    const p = patchFromServer(row, { id: 'x', trang_thai: 'xong', ket_qua: ['a.dwg', 'a.bao-cao.json', 'KT-01.png'], co: [10, 20, 30], ghi_chu: ['g'], giay: 9, chi_phi: { usd: 0.05, vnd: 1315 } }, now)!;
    expect(p.output_files).toEqual([{ name: 'a.dwg', size: 10 }, { name: 'KT-01.png', size: 30 }]);
    expect(p).toMatchObject({ status: 'done', gemini_usd: 0.05, gemini_vnd: 1315, options: { gemini: true, notes: ['g'], seconds: 9 } });
  });
  it('lỗi vẫn ghi tiền đã tốn; máy chủ mất việc thì báo gửi lại', () => {
    expect(patchFromServer(row, { id: 'x', trang_thai: 'loi', loi: 'hỏng', chi_phi: { usd: 0.01, vnd: 263 } }, now)).toMatchObject({ status: 'failed', error: 'hỏng', gemini_vnd: 263 });
    expect(patchFromServer(row, null, now)).toMatchObject({ status: 'failed' });
  });
  it('chờ file: quá 1 giờ mới coi là lỗi', () => {
    expect(patchFromServer(row, { id: 'x', trang_thai: 'cho-file' }, now)).toBeNull();
    expect(patchFromServer({ ...row, created_at: '2026-12-19T03:00:00Z' }, { id: 'x', trang_thai: 'cho-file' }, now)).toMatchObject({ status: 'failed' });
  });
});

describe('stepAllowed, jobOptions', () => {
  it('máy chủ nhận đúng các phần app cho gửi', () => {
    for (const f of DRAWING_FEATURES) for (const s of f.steps ?? []) expect(stepAllowed(f.code, s.key), `${f.code} ${s.key}`).toBe(true);
    expect(stepAllowed('01', 'nuoc-tu-dong')).toBe(false);
    expect(stepAllowed('02', 'chuan-hoa')).toBe(false);
    expect(stepAllowed('05', 'dien-tu-dong')).toBe(false);
    expect(stepAllowed('06', 'dien-tu-dong')).toBe(false);
    expect(stepAllowed('07', 'tran-tu-dong')).toBe(false);
    expect(stepAllowed('constructor', 'x')).toBe(false);
  });
  it('mỗi phần chỉ gửi tùy chọn của mình', () => {
    expect(jobOptions('chuan-hoa', { gemini: false, ten: ' a ', ghi_chu: 'x' })).toEqual({ gemini: false, ten: 'a' });
    expect(jobOptions('mat-tien', { nho_chi_tret: true, ghi_chu: ' x ' })).toEqual({ gemini: true, ten: '', nho_chi_tret: true, ghi_chu: 'x' });
    expect(jobOptions('dien-tu-dong', { gemini: true, thang_may: 'co', ghi_chu: 'x' })).toEqual({ gemini: false, ten: '', thang_may: 'co' });
    expect(jobOptions('cua-tu-dong', { gemini: true, ten: 'Nhà A', ghi_chu: 'x' })).toEqual({ gemini: false, ten: 'Nhà A' });
    expect(jobOptions('tran-theo-den', { gemini: true, ten: 'Nhà A', thang_may: 'co' })).toEqual({ gemini: false, ten: 'Nhà A' });
    expect(jobOptions('tran-tu-dong', { gemini: true, thang_may: 'khong' })).toEqual({ gemini: false, ten: '', thang_may: 'khong' });
    expect(jobOptions('gach-tu-dong', { gemini: true, ten: 'Nhà A', thang_may: 'co', ghi_chu: 'x' })).toEqual({ gemini: false, ten: 'Nhà A' });
    expect(jobOptions('dien-chi-tiet', { thang_may: 'xyz' })).toEqual({ gemini: false, ten: '', thang_may: '' });
    expect(jobOptions('nuoc-chi-tiet', { gemini: false, ten: 'Nhà A', ghi_chu: 'x' })).toEqual({ gemini: true, ten: 'Nhà A' });
  });
});

describe('chức năng 6 trần la phông, 7 ốp lát gạch', () => {
  it('bản kết cấu gửi kèm được nhưng không bắt buộc', () => {
    for (const s of DRAWING_FEATURES.filter((f) => f.code === '06' || f.code === '07').flatMap((f) => f.steps!)) {
      expect(s.files.filter((x) => !x.optional).map((x) => x.role)).toEqual(['ban-ve']);
      expect(s.files.find((x) => x.optional)?.role).toBe('ket-cau');
    }
  });
});

describe('fileProblem', () => {
  const steps = DRAWING_FEATURES[0]!.steps!;
  const dwg = steps[0]!.files[0]!;
  const photo = steps.find((s) => s.key === 'mat-tien')!.files[1]!;
  it('đúng đuôi (không phân biệt hoa thường), đúng cỡ', () => {
    expect(fileProblem(dwg, { name: 'NHA.DWG', size: 1000 })).toBeNull();
    expect(fileProblem(dwg, { name: 'nha.pdf', size: 1000 })).toContain('.dwg');
    expect(fileProblem(dwg, { name: 'nha.dwg', size: 40 * 1024 * 1024 })).toContain('31 MB');
    expect(fileProblem(dwg, { name: 'nha.dwg', size: 0 })).toContain('trống');
    expect(fileProblem(photo, { name: 'IMG_1.JPG', size: 5 })).toBeNull();
    expect(fileProblem(photo, { name: 'IMG_1.HEIC', size: 5 })).toContain('.jpg');
  });
});
