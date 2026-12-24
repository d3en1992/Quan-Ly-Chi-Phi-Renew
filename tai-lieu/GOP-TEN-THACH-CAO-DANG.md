# Gộp "TP THẠCH CAO A ĐẲNG" vào "TP THẠCH CAO ĐẲNG" — CHỜ ANH DUYỆT, chưa chạy

Soạn 25/12/2026. Số dưới đây đọc từ **kho trên máy**, chưa phải kho online → trước khi chạy phải đếm lại online (bước 1).

**Giữ tên:** TP THẠCH CAO ĐẲNG (nhiều hợp đồng và lần ứng hơn, tạo trước).

| Đổi từ A ĐẲNG sang ĐẲNG | Số dòng | Nội dung |
|---|---:|---|
| Hợp đồng thầu phụ | 1 | SC CH Quân Tuyền, 04/05/2026, 12.580.000 |
| Phiếu chi | 1 | SC CH Quân Tuyền, 16/05/2026, 12.580.000 |
| Tên trong danh bạ | 1 | TP THẠCH CAO A ĐẲNG vào Thùng rác (xóa mềm) |

Không đổi số tiền, ngày, công trình nào. Lãi lỗ và công nợ từng công trình giữ nguyên, vì hai tên không có chung công trình.

## Cách 1: làm tay trong app (nên dùng, chỉ 2 dòng)
1. Thầu Phụ & NCC › Thầu phụ: mở hợp đồng Quân Tuyền của A ĐẲNG → Sửa HĐ → đổi Thầu phụ thành TP THẠCH CAO ĐẲNG → Lưu.
2. Thầu Phụ & NCC › Phiếu chi: mở phiếu 16/05/2026 12.580.000 → đổi tên tương tự → Lưu.
3. Cài Đặt › Danh bạ › Thầu phụ: xóa TP THẠCH CAO A ĐẲNG.

Hoàn lại: khôi phục tên ở Thùng rác, đổi lại 2 dòng trên.

## Cách 2: chạy lệnh trên kho
```sql
-- Bước 1: chỉ đọc. Lưu kết quả lại để hoàn lại; số dòng khác bảng trên thì DỪNG, báo anh.
select id, name from subcontractors where name in ('TP THẠCH CAO ĐẲNG','TP THẠCH CAO A ĐẲNG') and deleted_at is null;
select 'subcontracts' bang, id from subcontracts where subcontractor_id = :'bo'
union all select 'payments', id from payments where subcontractor_id = :'bo'
union all select 'payable_closures', id from payable_closures where subcontractor_id = :'bo'
union all select 'contact_private', id from contact_private where subcontractor_id = :'bo';

-- Bước 2: chạy một lần, lỗi thì tự hủy hết. :'giu' = id ĐẲNG, :'bo' = id A ĐẲNG
begin;
update subcontracts     set subcontractor_id = :'giu' where subcontractor_id = :'bo';
update payments         set subcontractor_id = :'giu' where subcontractor_id = :'bo';
update payable_closures set subcontractor_id = :'giu' where subcontractor_id = :'bo';
update subcontractors   set deleted_at = now() where id = :'bo';
commit;
```
Mỗi thầu phụ chỉ có 1 dòng `contact_private` (SĐT, CCCD). Bước 1 thấy A ĐẲNG có dòng này thì xem tay, không tự chuyển.

Hoàn lại: đặt `subcontractor_id` = id A ĐẲNG cho **đúng các id đã lưu ở bước 1**, rồi `update subcontractors set deleted_at = null where id = :'bo'`.

## Sau khi gộp
Xóa dòng Đẳng trong `src/features/subcontractor-docs/same-person.ts`. Để lại cũng không sai số.
