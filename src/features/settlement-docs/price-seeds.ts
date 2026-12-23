// Đơn giá gợi ý khi gõ tên việc (trọn gói vật tư phụ + nhân công, chưa gồm gạch / đá nếu không ghi).
// Rút từ dự toán + quyết toán công ty 2024–2026 (ổ G: DU TOAN, QUYET TOAN). Chỉ là mức tham khảo: bảng đã lập trên app được ưu tiên hơn.
export type PriceHint = { name: string; unit: string; price: number };
export const PRICE_SEEDS: PriceHint[] = [
  { name: 'Nhân công thợ hồ', unit: 'Công', price: 700_000 },
  { name: 'Nhân công phụ hồ', unit: 'Công', price: 550_000 },
  { name: 'Nhân công điện nước', unit: 'Công', price: 750_000 },
  { name: 'Nhân công sơn nước', unit: 'Công', price: 700_000 },
  { name: 'Xây tường 100', unit: 'm2', price: 370_000 },
  { name: 'Xây tường 200', unit: 'm2', price: 800_000 },
  { name: 'Tô tường', unit: 'm2', price: 160_000 },
  { name: 'Cán nền vữa', unit: 'm3', price: 2_115_000 },
  { name: 'Lát gạch nền (chưa gồm gạch)', unit: 'm2', price: 255_000 },
  { name: 'Ốp gạch tường (chưa gồm gạch)', unit: 'm2', price: 240_000 },
  { name: 'Nhân công ốp gạch tường', unit: 'm2', price: 210_000 },
  { name: 'Ốp len chân tường', unit: 'md', price: 120_000 },
  { name: 'Chống thấm sàn', unit: 'm2', price: 230_000 },
  { name: 'Chống thấm máng xối', unit: 'md', price: 140_000 },
  { name: 'Đóng trần thạch cao', unit: 'm2', price: 165_000 },
  { name: 'Sơn nước tường', unit: 'm2', price: 75_000 },
  { name: 'Đá hoa cương (gồm đá)', unit: 'm2', price: 1_300_000 },
  { name: 'Tháo dỡ tường', unit: 'm2', price: 65_000 },
  { name: 'Tháo dỡ cửa', unit: 'Bộ', price: 120_000 },
  { name: 'Xây bếp', unit: 'md', price: 800_000 },
  { name: 'Vận chuyển xà bần, rác', unit: 'Xe', price: 250_000 },
  { name: 'Vận chuyển coppha, máy thi công', unit: 'Xe', price: 500_000 },
];
