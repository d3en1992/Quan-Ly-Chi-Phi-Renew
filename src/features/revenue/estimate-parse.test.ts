import { describe, expect, it } from 'vitest';
import { numberOptions, parseEstimateText, readNumbers } from './estimate-parse';

describe('đọc bảng dự toán dán từ Excel', () => {
  it('phần thô theo m²: dòng không ghi đơn giá lấy đơn giá ở dòng TỔNG CỘNG (A Hoàng)', () => {
    const t = ['C- DIỆN TÍCH VÀ GIÁ TRỊ PHẦN THÔ CÔNG TRÌNH', 'I -DIỆN TÍCH & GIÁ TRỊ PHẦN THÔ', 'TT\tDIỆN TÍCH XÂY DỰNG\tĐV\tKL\tĐƠN GIÁ\tTHÀNH TIỀN',
      '1\tMÓNG ĐƠN : = (17,65*5,00)*30%\tm2\t26.48\t\t', '2\tTRỆT + SÂN\tm2\t83.13', '3\tLẦU 1\tm2\t83.00', '4\tLẦU 2 + ST\tm2\t50.00', '5\tMÁI (BTCT)\tm2\t8.50',
      '6\tTỔNG CỘNG\t\t251.10\t4,100,000\t1,029,510,000', '*\tGía trị phần thô làm tròn:\t\t\t\t1,029,500,000', 'Bằng chữ:'].join('\n');
    const r = parseEstimateText(t);
    expect(r.map((l) => l.type)).toEqual(['group', 'item', 'item', 'item', 'item', 'item']);
    expect(r[0]).toMatchObject({ name: 'DIỆN TÍCH & GIÁ TRỊ PHẦN THÔ', scope: 'fixed' });
    expect(r[1]).toMatchObject({ unit: 'm2', qty: 26.48, price: 4_100_000 });
  });

  it('phần hoàn thiện: nhóm có tổng, dòng có ghi chú, bỏ dòng diễn giải (Cô Sáu)', () => {
    const t = ['1\tVỆ SINH MẶT BẰNG THI CÔNG, ĐỊNH VỊ TIM, MÓNG.', 'STT\tTÊN VẬT TƯ VÀ QUY CÁCH\tĐV\tKL\tĐƠN GIÁ\t\tGHI CHÚ', 'I\tĐÁ HOA CƯƠNG VÀ GẠCH CÁC LOẠI\t\t\t\t374.940.000',
      '1\tĐá cầu thang\tm2\t40,527\t1.000.000\t40.527.000', '2\tGạch lát nền trệt\tm2\t82,305\t350.000\t28.806.750\tViglacera', 'II\tCỬA', '1\t"Cửa nhôm\ncác loại"\tTB\t1\t223.916.000\t223.916.000'].join('\r\n');
    const r = parseEstimateText(t);
    expect(r.map((l) => [l.type, l.name, l.unit, l.qty, l.price, l.note])).toEqual([
      ['group', 'ĐÁ HOA CƯƠNG VÀ GẠCH CÁC LOẠI', '', 0, 0, ''], ['item', 'Đá cầu thang', 'm2', 40.527, 1_000_000, ''], ['item', 'Gạch lát nền trệt', 'm2', 82.305, 350_000, 'Viglacera'],
      ['group', 'CỬA', '', 0, 0, ''], ['item', 'Cửa nhôm các loại', 'TB', 1, 223_916_000, ''],
    ]);
    expect(r[0]!.scope).toBe('actual');
  });

  it('dấu chấm / phẩy: dựa vào thành tiền', () => {
    expect(numberOptions('82.305')).toEqual([82305, 82.305]);
    expect(numberOptions('1.250.000')).toEqual([1_250_000]);
    expect(numberOptions('1,029,500.5')).toEqual([1_029_500.5]);
    expect(numberOptions('m2')).toEqual([]);
    const n = (...xs: string[]) => readNumbers(xs.map(numberOptions));
    expect(n('82.305', '350,000', '28,806,750')).toEqual({ qty: 82.305, price: 350_000 });
    expect(n('1.500', '1.200', '1.800.000')).toEqual({ qty: 1500, price: 1200 });
    // Tách VẬT TƯ | NC: 43 m² × (180.000 + 130.000)
    expect(n('43', '180.000', '130.000', '7.740.000', '5.590.000', '13.330.000')).toEqual({ qty: 43, price: 310_000 });
  });
});
