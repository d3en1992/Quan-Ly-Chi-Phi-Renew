# QUY CHUẨN GIAO DIỆN

Bắt buộc đọc trước khi đụng tới bất cứ thứ gì nhìn thấy trên màn hình: thêm tính năng, thêm / sửa / bỏ cột, đổi tên, đổi số, canh ô, thêm nút.
Mục đích: sửa chỗ nào cũng ra cùng một kiểu, anh không phải nhắc lại.

Đúc kết từ 3 đợt làm giao diện ngày 26/12/2026 (GĐ101 điện thoại, GĐ102 máy tính bảng + máy tính, GĐ103 rà soát) và GĐ104 (ô tiền).
Khi nguồn khác nhau, tin theo thứ tự: lời anh mới nhất → file này → app đang chạy → bản mẫu `thiet-ke/dong-bo/` → bản vẽ cũ `thiet-ke/giao-dien-mau.html`.

## 1. Bảy điều không được sai

1. **Dùng khuôn có sẵn** ở `src/components/ui/` (bảng tra mục 3). Không tự vẽ nút, ô, bảng, thẻ mới. Khuôn thiếu thì sửa khuôn, cả app được theo.
2. **Đủ 3 khổ máy trong cùng lần sửa:** máy tính ≥1024, máy tính bảng / Z Fold mở 640–1023, điện thoại <640. Máy của anh là Z Fold, mở ra rộng khoảng **812px**.
3. **Số tiền không bao giờ bị cắt**, kể cả trong ô đang nhập. Mức tối thiểu của ô nhập tiền trong bảng: hiện trọn `99.999.999`.
4. **Không kéo ngang cả trang.** Bảng phải vừa khung; chật thì ẩn cột phụ, không để cắt cột.
5. **Màu chỉ lấy từ token** (mục 2), để nền tối tự đúng.
6. **Chỉ sửa đúng chỗ anh nhờ.** Thấy chỗ khác lệch thì báo, đừng tiện tay đổi. Bỏ thứ gì thì phần còn lại tự lấp chỗ, không để khoảng trống.
7. **Xem ảnh chụp thật trước khi báo xong** (mục 9).

## 2. Cỡ chữ, màu, chiều cao

| Thứ | Máy tính | Máy tính bảng | Điện thoại |
|---|---|---|---|
| Tên trang | 22 đậm 700 | 22 | 20 |
| Tiêu đề thẻ | 16 đậm 600 | 16 | 16 |
| Chữ thường, bảng, nút | 14 | 14 | 14–15 |
| Đầu cột, nhãn ô, chữ phụ | 13 | 13 | 13 |
| Nhỏ nhất (nhãn tròn, chữ dưới biểu tượng) | 12 | 12 | 12 |
| Chữ trong ô nhập | 14 | **16** | **16** (nhỏ hơn thì iPhone tự phóng to) |
| Cao nút, ô nhập | 36 | **44** | **44**, nút chính ở đáy 48 |
| Cao hàng bảng | 42 | 48 | dùng danh sách, không dùng bảng |
| Lề trang | 24 | 20 | 16 |

- Khoảng cách giữa các khối: 16 (điện thoại 12). Bo góc: thẻ 12, nút và ô 8, nhãn tròn hết.
- Chữ phụ dùng `text-muted`. `text-faint` chỉ cho gạch ngang "—", chữ gợi ý trong ô, biểu tượng mờ.
- Token màu ở đầu `src/index.css`: `bg surface surface-2 line line-soft fg muted faint accent good bad warn` và bản `-soft`. Cấm mã màu viết tay (`#…`, `bg-blue-500`), trừ tờ giấy in `.qt-paper`.
- Nghĩa của màu, không dùng để trang trí:
  - `accent` xanh dương: nút chính, đang chọn. `good` xanh lá: lãi, thực lãnh, đã xong.
  - `bad` đỏ: lỗ, còn nợ, xóa, lỗi. `warn` cam: cần xem lại, AI không chắc.
- Chữ trên màn hình: tiếng Việt có dấu, viết hoa chữ đầu câu ("Lưu tuần", "Tổng lương & lịch sử"), không viết HOA cả dòng, không Hoa Từng Chữ. Từ viết tắt giữ hoa: HĐ, NCC, AI, QT.

## 3. Cần gì thì dùng khuôn nào

| Cần | Dùng | Ở file |
|---|---|---|
| Tên trang + nút | `PageHeader` | `misc.tsx` |
| Thẻ, tiêu đề thẻ | `Card`, `CardHeader` | `misc.tsx` |
| Tab con của trang / tab lồng bên trong | `TabbedPage` / `SubTabs seg` | `app/`, `misc.tsx` |
| Nút, biểu tượng | `Button`, `Icon` | `button.tsx` |
| Ô nhập, ô tiền, ô chọn, ô tích, nhãn ô | `Input`, `MoneyInput`, `Select`, `Checkbox`, `Field` | `input.tsx` |
| Số lẻ (công, khối lượng) | `DecimalInput` | `decimal-input.tsx` |
| Ô gõ có gợi ý, có "+ Tạo mới" | `Combo` | `combo.tsx` |
| Thanh lọc máy tính, máy tính bảng | `FilterBar` + `SearchBox` + `FilterSelect` | `data.tsx` |
| Thanh lọc điện thoại | `PhoneFilters` | `data.tsx` |
| Dải số tổng | `KpiStrip`; điện thoại: `PhoneKpis` | `data.tsx` |
| Số tiền chỉ xem trong bảng | `Money` (số 0 thành "—") | `data.tsx` |
| Nhãn trạng thái / lãi lỗ | `Pill` / `ProfitPill` | `misc.tsx`, `data.tsx` |
| Chọn 1 trong vài mục | `Segmented` | `data.tsx` |
| Danh sách trên điện thoại | `MobileList` + `MobileCard` + `MobileRow` | `phone.tsx`, `data.tsx` |
| Bảng con trong phiếu trên điện thoại | `MiniList` | `data.tsx` |
| Nút chính / nút phụ trên điện thoại | `PhoneAction` / `PhoneHeaderActions` | `phone.tsx` |
| Phiếu nhập / hàng nút Lưu | `Sheet` / `FormActions` | `sheet.tsx` |
| Hỏi lại trước khi xóa | `ConfirmDialog` | `confirm.tsx` |
| Báo đã lưu, báo lỗi | `useToast()` | `toast.tsx` |
| Đang tải / trống / lỗi | `LoadingState`, `EmptyState`, `ErrorState` | `misc.tsx` |
| Ghi chú / phím tắt cất gọn | `Note` / `KeyHelp` | `misc.tsx` |
| Lưới nhập kiểu Excel | `useSheetGrid` | `sheet-grid.tsx` |

## 4. Bố cục một trang

**Máy tính, máy tính bảng**, từ trên xuống:
1. Tên trang bên trái, nút bên phải, cùng một hàng. Nút chính (xanh) nằm ngoài cùng bên phải, mỗi trang chỉ một nút xanh.
2. Dải tab con ngay dưới.
3. Thanh lọc, một hàng nếu đủ chỗ.
4. Dải số tổng.
5. Thẻ chứa bảng.

**Điện thoại:**
- Tên trang ở đầu màn; nút phụ gom vào ⋮ góc phải.
- Ô lọc cất trong nút **Lọc**, không bày ra trang.
- Dải số 2 cột, rồi tới danh sách: một khung, các dòng ngăn bằng kẻ mảnh. Mỗi dòng: trên là tên + số tiền đậm, dưới là chữ phụ xám.
- Nút chính cố định ở đáy bằng `PhoneAction`.

**Ô tìm trong trang** chỉ thêm khi danh sách dài và thật sự cần. Phần **Chấm công không có ô tìm công nhân** (anh bỏ 26/12/2026), đừng thêm lại. Đã có ô tìm chung ở đầu màn.

**Ô lọc và năm đang chọn** (anh chốt 26/12/2026):
- Ô lọc có mặc định riêng ("Đang chạy + Hoàn thành", "Còn nợ") chỉ dùng mặc định đó khi xem đúng một mình năm hiện tại. Chọn năm cũ, từ 2 năm trở lên hoặc "Tất cả các năm" thì tự về **"Tất cả"**. Luôn dùng `useYearDefault()` (`src/app/year.tsx`), đừng `useState('live')`.
- Hai ô lọc liên quan nhau (Tuần và Công trình ở Tổng lương) thì **lọc theo nhau**: chọn ô này, ô kia chỉ còn mục có dữ liệu. Không để người dùng chọn ra bảng trống.
- Trang chỉ có dữ liệu lúc này (Thiết bị): thêm `nowOnly` trong `nav.ts`. Không chọn năm hiện tại thì mục mờ đi trên menu, trang hiện lời báo và nút về năm nay.

**Phiếu thêm / sửa** luôn mở `Sheet`: từ bên phải (máy tính, máy tính bảng), từ dưới lên (điện thoại). Không xổ form ra giữa trang. Nút Lưu ở đáy phiếu, đang lưu thì khóa nút và ghi "Đang lưu…". Xóa thì hỏi lại, và là xóa mềm.

**Bảng xem chi tiết** có nút Sửa thì có luôn nút **Xóa** (bên trái, màu đỏ, hỏi lại, đúng quyền), khỏi phải bấm Sửa mới xóa được.

**Tin chép qua Zalo** (anh chốt 26/12/2026): ngắn, dòng lặp lại chỉ ghi một lần, dòng cần nhìn nhất viết HOA ở cuối.
- Phiếu lương từ 2 người: một dòng tuần, một dòng công ty, mỗi người vài dòng, cuối cùng là tổng cộng thực lãnh.
- Hợp đồng thầu phụ: chỉ giá trị hợp đồng. Phiếu ứng thầu phụ: lần ứng thứ mấy, tổng đã ứng, giá trị hợp đồng, còn lại.

## 5. Bảng

- Khuôn: `<Card><div className="tbl"><table>…`. Đừng tự đặt cỡ chữ, chiều cao hàng, đường kẻ.
- **Canh cột:** chữ canh trái; số và tiền canh phải kèm lớp `num`; nhãn, ô ngày canh giữa. Đầu cột canh giống ô bên dưới.
- Hàng tổng để trong `<tfoot>`. Thêm / bỏ cột thì sửa đủ **đầu cột, thân, hàng tổng, `colSpan`** và danh sách trên điện thoại.
- **Cột tên:** thêm lớp `cap` (khóa trần bề rộng). **Cột chữ dài** (địa chỉ, nội dung): `max-w-0 truncate` ở ô, `w-[…%]` ở đầu cột. Hai loại đều kèm `title` để rê chuột đọc đủ.
- **Cột phụ** tự ẩn khi chật: `col-wide` ẩn dưới 1344, `col-pc` ẩn dưới 1280, `col-tab` ẩn dưới 768. Ẩn cột quan trọng thì phải xem được ở chỗ khác (dưới tên, hoặc bấm vào dòng).
- **Danh sách dài mà ít cột** thì chia 2 bảng cạnh nhau từ 1280 để đỡ thưa, dưới 1280 một bảng (mẫu: Thiết bị, `equipment/layout.ts`). Chật thì ngày, ghi chú xuống dòng nhỏ dưới tên.
- Đầu nhóm thiết bị ghi theo loại: "20 loại thiết bị (210 món)"; cùng tên là một loại. Điện thoại: "20 loại (210 món)".
- Tên trong kho thật dài tới 36 chữ, ô điện thoại có khi ghi 2 số. Luôn thử với chữ dài.
- Bấm được cả dòng thì có `cursor-pointer`, `tabIndex={0}`, và Enter cũng mở.
- Được cuộn ngang trong khung: lưới Nhập nhanh, dòng vật tư, Phiếu chi, Phân quyền, Tỉ trọng, Sổ chấm công khi bật "Hiện phụ cấp, HĐ lẻ". Bảng khác thì không.

## 6. Ô tiền

- Nhập tiền luôn dùng `MoneyInput`: tự thêm dấu chấm, canh phải. Hiện tiền dùng `Money` hoặc `formatMoney`.
- **Ô nhập tiền trong bảng dùng lớp `money-cell`** (112px; dưới 1024 là 126px vì chữ to hơn). Không đặt `w-[88px]`, `w-[104px]` riêng từng ô: chính cách đó đã làm "680.000" bị cắt trên Z Fold.
- Bảng Chấm công chật nên cột Lương ngày thêm `cc-wage`: hẹp hơn nhưng vẫn đủ `99.999.999`. Chỉnh bề rộng trong `src/index.css`, không chỉnh ở từng màn.
- Cộng trừ tiền chỉ nằm ở `src/lib/calc/`. Tiền hợp đồng, đã thu, lãi lỗ phải hỏi `moneyView()` trước khi hiện.

## 7. Bảng chấm công

Có 2 chỗ, phải giống nhau: **Sổ chấm công** (`WeekSheet.tsx`) và **AI đọc phiếu** (`ScanTimesheet.tsx`). Sửa cột ở một chỗ thì xem chỗ kia.
Cả hai dùng lớp `cc-grid`; bản AI thêm `cc-narrow` vì nằm cạnh ảnh phiếu. Trên Z Fold mở phải thấy đủ tên, CN–T7, tổng công, lương ngày, thực lãnh mà không kéo ngang.

## 8. Khi anh nhờ sửa, làm theo thứ tự này

1. Tìm đúng màn, xem nó đang dùng khuôn nào. Tìm luôn màn giống nó để theo cho đồng bộ.
2. Đổi **tên** cột / nút: tìm khắp app chữ cũ (đầu cột, nhãn ô, bản điện thoại, file Excel, lời báo, bài kiểm), đổi chỗ nào cùng nghĩa. Khác nghĩa thì để yên.
3. Thêm / bỏ / nới **cột**: tính lại tổng bề rộng ở 812px. Nới cột này thì phải lấy chỗ ở cột khác, không để bảng tràn.
4. Thêm **màn mới**: ưu tiên làm tab con trong `src/app/nav.ts`, làm đủ 3 khổ, 3 trạng thái tải / trống / lỗi, kiểm quyền.
5. Yêu cầu của anh trái file này thì làm theo anh, rồi **sửa lại file này** cho khớp.

## 9. Kiểm trước khi báo xong

```
npm run typecheck && npm test && npm run build
npx playwright test gd101 gd102 --workers=2 --trace off
```

- `gd101`: điện thoại 360px. `gd102`: 1440 / 1280 / 1180 / 1024 / 820, nền tối, dữ liệu dài. Bắt được: tràn ngang, cắt cột, cắt số, nút thấp, chữ nhỏ, chữ mờ.
- Màn mới phải thêm vào danh sách `SCREENS` của cả hai bài. Bài kiểm đỏ thì sửa giao diện, không nới bài kiểm cho qua.
- Mở app, chụp màn vừa sửa ở **1440, 812, 390**, tự nhìn ảnh, thử một số tiền hàng chục triệu và một tên dài.
- Ghi `QLCP-RENEW-INFO.md`. Quy tắc giao diện nào mới chốt với anh thì thêm vào file này.
