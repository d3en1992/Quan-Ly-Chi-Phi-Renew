-- GĐ99: sửa lỗi Danh Bạ › Cửa hàng — bảng shops (000019) thiếu cột deleted_by mà hàm stamp_row ghi vào mỗi lần sửa / xóa,
-- nên sửa, xóa cửa hàng báo lỗi và Thùng Rác không đọc được cửa hàng đã xóa. Các bảng khác có cột này từ 000007.
alter table public.shops add column if not exists deleted_by uuid references auth.users(id);
