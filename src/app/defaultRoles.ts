// Bảng quyền mặc định — CHÉP từ migration 20261111000002, sửa mức Quản lý theo 20261226000031.
// Chỉ dùng cho test; giá trị thật nằm trong kho, Admin sửa trong app.
// Cột: Admin, Giám đốc, Quản lý, Kế toán, Chỉ xem · f = Toàn quyền, a = Nhập, v = Xem, h = Ẩn
export const DEFAULT_ROLE_GRID: [string, string, string, string, string, string][] = [
  ['projects', 'f', 'f', 'f', 'v', 'v'],
  ['expenses', 'f', 'f', 'f', 'a', 'h'],
  ['expense_stats', 'f', 'f', 'f', 'v', 'v'],
  ['timesheets', 'f', 'f', 'f', 'a', 'h'],
  ['payments', 'f', 'f', 'f', 'a', 'h'],
  ['payables', 'f', 'f', 'f', 'v', 'h'],
  ['cost_allocation', 'f', 'f', 'f', 'h', 'h'],
  ['equipment', 'f', 'f', 'f', 'h', 'h'],
  ['schedule', 'f', 'f', 'f', 'v', 'v'],
  ['contacts', 'f', 'f', 'f', 'v', 'h'],
  ['revenue', 'f', 'f', 'v', 'h', 'h'], // Quản lý: xem giá trị hợp đồng, không xem tiền đã thu (anh chốt 26/12/2026)
  ['receipts', 'f', 'f', 'h', 'h', 'h'],
  ['settlements', 'f', 'f', 'f', 'h', 'h'],
  ['profit', 'f', 'f', 'h', 'h', 'h'],
  ['dashboard', 'f', 'f', 'h', 'h', 'h'],
  ['drawings', 'f', 'f', 'h', 'h', 'h'], // thêm 18/12/2026, migration 20261218000024
  ['catalog', 'f', 'v', 'v', 'h', 'h'],
  ['accounts', 'f', 'h', 'h', 'h', 'h'],
];
