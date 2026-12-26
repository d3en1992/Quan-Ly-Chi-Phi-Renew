-- 26/12/2026 (anh duyệt): tự sao lưu mỗi đêm 02:17 giờ Việt Nam (19:17 UTC), ngay trong kho bằng pg_cron. Giữ 30 bản mỗi đêm gần nhất
-- (create_backup tự xóa bản 'nightly' cũ hơn; bản bấm tay không bị đụng). Thay cho scripts/backup-nightly.ts (chưa từng bật).
-- Xem lịch sử chạy: select * from cron.job_run_details order by start_time desc limit 10;
-- Tắt: select cron.unschedule('sao-luu-moi-dem');
create extension if not exists pg_cron with schema pg_catalog;

create or replace function public._nightly_backup() returns void
language plpgsql security definer set search_path = '' as $$
declare co uuid;
begin
  -- create_backup chỉ nhận Admin hoặc service_role; bộ hẹn giờ không có phiên đăng nhập nên khai vai trò trong đúng giao dịch này
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  for co in select id from public.companies where deleted_at is null loop
    perform public.create_backup('nightly', 'Tự động mỗi đêm', co);
  end loop;
  delete from cron.job_run_details where end_time < now() - interval '60 days';
end $$;
revoke all on function public._nightly_backup() from public, anon, authenticated, service_role;

select cron.schedule('sao-luu-moi-dem', '17 19 * * *', 'select public._nightly_backup()');
