import { describe, expect, it } from 'vitest';
import { blankPayRow, blankPayRows, checkPayRow, commitPayCell, isPayCellWrong, pastePayMatrix, payDates, type PayLists } from './pay-grid-model';

const tp: PayLists = { ncc: false, parties: [{ id: 't1', name: 'TPDN HÀ' }, { id: 't2', name: 'TP SẮT' }], projects: [{ id: 'p1', name: 'CT A Hoàng (Hóc Môn)' }] };
const ncc: PayLists = { ...tp, ncc: true };
const row = (x: Partial<ReturnType<typeof blankPayRow>>) => ({ ...blankPayRow(), ...x });

describe('lưới nhập phiếu chi', () => {
  it('chốt ô: tên gõ thường về đúng danh bạ, ngày 25/12, tiền có dấu chấm', () => {
    let r = commitPayCell(blankPayRow(), 'party', 'tpdn hà', tp, 2026);
    r = commitPayCell(r, 'date', '25/12', tp, 2026);
    r = commitPayCell(r, 'amount', '20.000.000 đ', tp, 2026);
    expect(r).toMatchObject({ party: 'TPDN HÀ', date: '25/12/2026', amount: '20000000' });
  });
  it('ngày trống lấy dòng trên, dòng đầu lấy hôm nay, gõ sai thì null', () => {
    expect(payDates([row({}), row({ date: '20/12/2026' }), row({}), row({ date: 'abc' })], '2026-12-26')).toEqual(['2026-12-26', '2026-12-20', '2026-12-20', null]);
  });
  it('thầu phụ bắt buộc có công trình; NCC để trống = trả theo cục', () => {
    expect(checkPayRow(row({ party: 'TPDN HÀ', amount: '5000000' }), '2026-12-26', tp)).toEqual({ state: 'invalid', bad: ['project'] });
    expect(checkPayRow(row({ party: 'TPDN HÀ', amount: '5000000' }), '2026-12-26', ncc)).toMatchObject({ state: 'valid', partyId: 't1', projectId: null, amount: 5_000_000 });
  });
  it('NCC gõ sai tên công trình: báo lỗi, không lặng lẽ thành trả theo cục', () => {
    const r = row({ party: 'TPDN HÀ', project: 'CT Không Có', amount: '5000000' });
    expect(checkPayRow(r, '2026-12-26', ncc)).toEqual({ state: 'invalid', bad: ['project'] });
    expect(isPayCellWrong(r, 'project', ncc, 2026)).toBe(true);
  });
  it('dán vùng từ Excel: tự thêm dòng, dòng chỉ có ngày coi là trống', () => {
    const rows = pastePayMatrix(blankPayRows(1), [['24/12/2026', 'tp sắt', 'ct a hoàng (hóc môn)', '1.500.000', 'Đợt 1'], ['25/12/2026']], 0, 0, tp, 2026);
    expect(rows).toHaveLength(2);
    expect(checkPayRow(rows[0]!, '2026-12-24', tp)).toEqual({ state: 'valid', date: '2026-12-24', partyId: 't2', projectId: 'p1', amount: 1_500_000, note: 'Đợt 1' });
    expect(checkPayRow(rows[1]!, '2026-12-25', tp)).toEqual({ state: 'blank' });
  });
});
