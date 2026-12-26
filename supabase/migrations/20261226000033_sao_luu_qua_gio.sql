-- 26/12/2026: Sao lưu / tải file / khôi phục trong app bị quá giờ khi dữ liệu lớn (4.835 hóa đơn, bản sao lưu ~10 MB).
-- Mỗi lệnh từ app chỉ được chạy 8 giây. 1) Gom dữ liệu nhanh hơn. 2) Riêng các hàm sao lưu được chạy tới 100 giây
-- (PostgREST đọc statement_timeout gắn trên hàm và áp cho đúng lượt gọi đó; các lệnh khác vẫn 8 giây).
-- Không đổi nội dung, không đổi định dạng bản sao lưu: bản cũ vẫn khôi phục được.

-- Trước: nối dần từng bảng vào một khối jsonb, mỗi lần nối chép lại cả khối. Nay ghép chữ rồi đổi sang jsonb 1 lần.
create or replace function public._snapshot_company(p_company uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  t text;
  part text;
  parts text[] := '{}';
begin
  foreach t in array public._backup_tables() loop
    execute format('select coalesce(json_agg(x)::text, ''[]'') from public.%I x where company_id = $1', t) into part using p_company;
    parts := parts || (to_json(t)::text || ':' || part);
  end loop;
  return jsonb_build_object(
    'app', 'qlcp', 'version', 1, 'taken_at', now(), 'company_id', p_company,
    'company', (select to_jsonb(c) from public.companies c where c.id = p_company),
    'tables', ('{' || array_to_string(parts, ',') || '}')::jsonb);
end $$;
revoke execute on function public._snapshot_company(uuid) from public, anon, authenticated;

alter function public.create_backup(text, text, uuid) set statement_timeout = '100s';
alter function public.export_company_snapshot() set statement_timeout = '100s';
alter function public.get_backup_data(uuid) set statement_timeout = '100s';
alter function public.restore_backup(jsonb) set statement_timeout = '100s';
notify pgrst, 'reload schema';
