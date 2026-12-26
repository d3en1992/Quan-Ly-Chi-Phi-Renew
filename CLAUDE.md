# CLAUDE.md — quy tắc cho AI làm trong `ban-moi`

App quản lý chi phí công trình (bản làm lại). Từ 13/11/2026 anh coi **bản này là app thật** (bỏ qua GĐ11). App cũ `../ban-dang-dung` — **chỉ đọc, cấm sửa**.

## ⚠️ Bắt buộc: ghi `QLCP-RENEW-INFO.md`
Sửa / thêm / bỏ bất cứ gì (tính năng, giao diện, công thức, kho, hàm AI, dữ liệu online) thì **ghi vào `QLCP-RENEW-INFO.md` ngay trong phiên đó, trước khi báo xong** — không chờ anh hỏi.
Mục 9 thêm 1 dòng (ngày, làm gì, file chính, mã commit) · mục 6 trạng thái (đã lên online chưa) · mục 7 việc dở / lỗi, xóa dòng đã xong · mục 8 quyết định nghiệp vụ · mục 2, 3, 5 nếu đổi tab / thư mục / cách chạy.
Commit / đẩy / deploy xong thì sửa lại dòng "chưa lên online". Câu trả lời cuối nói rõ đã ghi info.

## ⚠️ Bắt buộc: đọc `QUY-CHUAN-GIAO-DIEN.md` trước khi đụng giao diện
Thêm tính năng, thêm / sửa / bỏ cột, đổi tên, đổi số, canh ô, thêm nút… đều phải theo file đó và kiểm theo mục 9 của nó. Anh chốt quy tắc giao diện mới thì ghi thêm vào đó ngay trong phiên.

## Đọc trước khi làm
1. `QLCP-RENEW-INFO.md` — ngữ cảnh app, trạng thái, việc còn dở (chỉ có trên máy, không lên git).
2. `KE-HOACH-REFACTOR.md` — chỉ đọc mục 0 (nghiệp vụ), 2 (quy tắc vàng), mục 4 liên quan.
3. `TU-DIEN.md` — tên tiếng Việt ↔ tên trong code.
4. `thiet-ke/giao-dien-mau.html` — bản vẽ cũ, chỉ để tham khảo từng màn (chuẩn hiện nay là `QUY-CHUAN-GIAO-DIEN.md` + `thiet-ke/dong-bo/`). Tra `tai-lieu/BAN-DO-GIAO-DIEN.md` để đọc đúng đoạn.
5. App cũ: tra `tai-lieu/BAN-DO-APP-CU.md` (hàm → file:dòng) rồi chỉ đọc đúng hàm; dữ liệu cũ: `tai-lieu/DU-LIEU-CU.md`.

## Quy tắc vàng (KẾ HOẠCH mục 2)
- Không đụng app cũ, không đụng Firebase. Không sửa `../../du-lieu-goc`.
- **Công thức tiền chỉ ở `src/lib/calc/`**, mỗi công thức có test Vitest, so với số app cũ. Chỗ khác không tự cộng trừ tiền.
- Không ghi key vào code. `.env*` không commit (trừ `.env.example`). Không in key ra log.
- Cấm đọc / tìm / liệt kê `D:\99-BAO-MAT\`.
- Git: chỉ nhánh `dev`. Không đụng `main`, không force push, không xóa nhánh. Commit tiếng Việt `GĐx: …`.

## Bộ đồ nghề
Vite + React 18 + TypeScript strict · Tailwind v4 (token màu ở `src/index.css`, lấy từ mẫu) · component kiểu shadcn tự viết ở `src/components/ui/` (Radix) · React Router 6 · TanStack Query 5 · TanStack Table 8 · Zod · Supabase (Postgres + Auth + Edge Functions) · Vitest · Playwright.

## Cấu trúc
```
src/app/            khung: App (đường dẫn, chặn quyền), DesktopShell (≥640), PhoneShell (<640), nav.ts (menu + tab con + thanh dưới điện thoại, MỘT chỗ),
                    TabbedPage (dải tab con, chặn quyền theo tab con), auth.tsx, year.tsx
src/components/ui/  nút, ô nhập, bảng trượt (Sheet), hộp xác nhận, dropdown, thẻ, pill, trạng thái tải/trống/lỗi, toast,
                    data.tsx = dải số tổng (KpiStrip), thanh lọc, HBarList, ProfitPill, Money, Pager, MobileCard, PhoneKpis (dùng lại, đừng viết mới)
                    phone.tsx = KHUÔN ĐIỆN THOẠI (GĐ101): PhoneAction (nút chính ở đáy), PhoneHeaderActions (⋮ góc phải), MobileList (1 khung, kẻ mảnh);
                    bộ lọc luôn dùng PhoneFilters, nút Lưu trong phiếu dùng FormActions (sheet.tsx). Màn mới phải thêm vào e2e/gd101-dien-thoai.spec.ts
                    misc.tsx = KHUÔN MÁY TÍNH / MÁY TÍNH BẢNG (GĐ102): PageHeader đưa nút lên cùng hàng tên trang (TabbedPage đặt chỗ sẵn, `own` = trang có tên riêng),
                    SubTabs `seg` cho tab lồng bên trong, KeyHelp cất phím tắt. Bảng: ô dài `max-w-0 truncate` + `w-[%]` ở <th>, cột tên thêm `cap`, cột phụ thêm lớp `col-wide` / `col-pc` / `col-tab`
                    (index.css). Phiếu nhập luôn mở Sheet. Chữ nhỏ nhất 12px. Màn mới phải thêm vào e2e/gd102-may-tinh.spec.ts (có bài thử tên / SĐT dài như kho thật)
src/features/reports/  Lợi nhuận, Dashboard, Tra cứu chi phí (chỉ xem) + api.ts `useReportData()` đọc mọi bảng cho công thức
src/features/cost-allocation/  Tỉ Trọng & Định Mức (công thức ở lib/calc/cost-allocation.ts; jsonb giữ tên trường app cũ: nhomTay, theoHdtp, nhomLoai…)
src/features/project-files/  Hồ sơ: tệp hợp đồng, dự toán, quyết toán theo công trình (chỉ lưu trữ, không vào công thức tiền; bấm mới tải tệp)
src/features/settlement-docs/  Bảng quyết toán gửi khách (công thức ở lib/calc/settlement-doc.ts; file Excel + bản in CHỈ nhận `CustomerDoc` từ model.ts
                    → đừng đưa giá gốc / hệ số vào đó; tự lưu + kiểm phiên bản ở DocEditor.tsx)
src/features/equipment/  Theo Dõi TB (thêm / chuyển / sửa qua hàm kho save_equipment, transfer_equipment, edit_equipment)
src/features/schedule/ Tiến Độ (logic.ts = lịch làm việc, trễ / chậm, mẫu giai đoạn, Gantt, báo cáo Zalo — hàm thuần có test; kế hoạch ở schedule_plans)
src/features/search/   Tìm kiếm chung (ô tìm thanh trên = app/CommandPalette.tsx): api.ts gọi hàm kho search_all + Edge Function search-assist,
                       targets.ts = nhóm → trang đích; app/search-intent.ts = bấm kết quả → trang lọc sẵn + tô sáng; logic chung ở supabase/functions/_shared/search.ts
src/features/trash/    Thùng Rác (thêm loại dữ liệu mới: thêm 1 dòng vào DEFS ở api.ts + `_trash_edit_mods` trong migration)
src/lib/            supabase.ts, format.ts, permissions.ts, calc/ (công thức tiền)
src/features/<tab>/ mỗi tab 1 thư mục tên tiếng Anh: api.ts (đọc/ghi), schema.ts (Zod), các màn .tsx
supabase/migrations/  file .sql tạo bảng, RLS, dữ liệu ban đầu
supabase/functions/   Edge Function (admin-users), _shared/ dùng chung với app
scripts/            seed-users.mjs (tạo tài khoản tạm), local-supabase.mjs, migrate-legacy.ts + compare-counts.ts (chuyển dữ liệu app cũ),
                    legacy/transform.ts (quy tắc chuyển, hàm thuần có test), gen-types.mjs
src/types/db.ts     kiểu TypeScript TỰ SINH từ schema (npm run gen:types) — không sửa tay
e2e/                test Playwright (ảnh ra anh-chup/, không lên git)
tai-lieu/           bản đồ app cũ, dữ liệu cũ, bản đồ giao diện mẫu, đặc tả Xuất Dữ Liệu
```

## Kiểu viết
- Tên trong code tiếng Anh theo `TU-DIEN.md`: bảng/cột `snake_case`, biến/hàm `camelCase`, component `PascalCase`, thư mục `kebab-case`.
- Giao diện, thông báo, comment nghiệp vụ: **tiếng Việt có dấu**.
- Mọi bảng nghiệp vụ có: `id, company_id, created_at, updated_at, deleted_at, created_by`. Xóa = **xóa mềm** (`deleted_at`) + hỏi xác nhận.
- Mọi bảng bật **RLS**, chính sách dùng `public.has_permission(module, level)` và `public.current_company_id()`. Bảng nghiệp vụ (GĐ2) có sẵn 4 chính sách + trigger `stamp_row` (tự ghi `created_by`, `updated_at`); bảng có `project_id` còn lọc theo phạm vi công trình. Thêm bảng mới thì làm theo mẫu `_apply_rls` trong migration `…000003`.
  Mức: `none` (Ẩn) < `view` (Xem) < `add` (Nhập: thêm + sửa dòng của mình) < `full` (Toàn quyền). Quyền đặc biệt: `has_special('see_contact_ids' | 'edit_others' | 'purge_trash')`.
- Tiền trong kho là `bigint` (đồng). Script `.ts` chạy thẳng bằng `node` (Node ≥ 23), import phải ghi đuôi `.ts`, dùng `import type` cho kiểu.
- Mỗi màn có trạng thái đang tải / trống / lỗi (`LoadingState`, `EmptyState`, `ErrorState`).
- Menu 12 tab (xếp lại 26/12/2026, gốc ở `tai-lieu/KE-HOACH-GOP-TAB.md`). Quyền gắn với **mục quyền**, mỗi tab con 1 mục. Thêm màn mới = thêm **tab con**
  vào tab hợp lý ở `NAV_TABS` (`src/app/nav.ts`) + trang vào `SUB_PAGES` trong `src/app/App.tsx`; hạn chế thêm tab chính.
  Ô số của mục khác nằm trong trang thì kiểm tra quyền mục đó (`hasLevel`). Tiền hợp đồng / đã thu / còn phải thu / lãi lỗ: LUÔN hỏi `moneyView()`
  (`src/lib/permissions.ts`); người không có quyền `receipts` thì mảng phiếu thu rỗng, đừng tính "còn phải thu" từ đó. Ẩn thứ gì thì phần còn lại phải tự lấp chỗ.
- 3 khổ: máy tính ≥1024 (menu chữ), máy tính bảng 640–1023 (menu 92px: biểu tượng + chữ nhỏ, khối 1 cột, nút cao 44), điện thoại <640 (thẻ, thanh dưới). Không kéo ngang cả trang; bảng rộng thì cuộn trong `.tbl`.
- Dữ liệu đọc qua TanStack Query, kiểm tra bằng Zod trong `api.ts`.

## Chạy
```
npm i
npx supabase start          # Supabase trong Docker
npm run seed:users          # tạo tinh / chay / lam, mật khẩu tạm ở du-lieu/tai-khoan-tam.txt
npm run migrate:legacy      # (CHỈ trên máy — cấm --online, ghi đè dữ liệu thật) đổ dữ liệu app cũ (du-lieu/snapshot.json) vào Supabase trên máy + báo cáo so sánh
npm run so-chuan            # chạy code app cũ trong Node trên du-lieu/snapshot.json → du-lieu/so-chuan.json (npm test so từng đồng)
npm run gen:types           # sau khi thêm / sửa migration: npx supabase migration up → sinh lại src/types/db.ts
npm run dev                 # http://localhost:5173
npm run typecheck && npm test && npm run build
npm run test:e2e            # Playwright (cần supabase start)
```
Đăng nhập: tên đăng nhập → email ẩn `<tên>@nguyenhuu.qlcp` (`supabase/functions/_shared/username.ts`).
