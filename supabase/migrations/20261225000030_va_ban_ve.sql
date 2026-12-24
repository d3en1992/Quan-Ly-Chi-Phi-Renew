-- GĐ99 (25/12/2026): việc bản vẽ — cột do MÁY ghi (trạng thái, mã việc bên Google, tiền AI, tệp kết quả) người dùng không tự sửa được (C-10).
-- Trước đây ai có quyền Nhập ở Bản vẽ gọi thẳng API là xóa được số tiền AI đã tốn (vượt trần), hoặc trỏ sang việc của người khác để lấy file.
-- Hàm drawing-jobs bản mới ghi các cột này bằng quyền máy chủ → PHẢI deploy hàm drawing-jobs TRƯỚC khi chạy migration này.
create or replace function public.guard_drawing_jobs() returns trigger
language plpgsql set search_path = '' as $$
begin
  if auth.uid() is null or coalesce(current_setting('app.restoring', true), '') = '1' then return new; end if;
  if tg_op = 'INSERT' then
    new.status := 'queued'; new.progress := null; new.external_id := null; new.output_files := '[]'::jsonb; new.error := null;
    new.gemini_usd := 0; new.gemini_vnd := 0; new.started_at := null; new.finished_at := null;
  else
    new.status := old.status; new.progress := old.progress; new.external_id := old.external_id; new.output_files := old.output_files; new.error := old.error;
    new.gemini_usd := old.gemini_usd; new.gemini_vnd := old.gemini_vnd; new.started_at := old.started_at; new.finished_at := old.finished_at;
    new.options := old.options; new.feature := old.feature; new.step := old.step; new.input_files := old.input_files;
  end if;
  return new;
end $$;
revoke all on function public.guard_drawing_jobs() from public, anon;
create trigger drawing_jobs_guard before insert or update on public.drawing_jobs for each row execute function public.guard_drawing_jobs();

drop policy drawing_jobs_update on public.drawing_jobs;
create policy drawing_jobs_update on public.drawing_jobs for update to authenticated
  using (company_id = (select public.current_company_id()) and public.can_edit_row('{drawings}'::text[], created_by)
         and (project_id is null or (select public.sees_all_projects()) or project_id in (select public.my_project_ids())))
  with check (company_id = (select public.current_company_id())
         and (project_id is null or (select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
drop policy drawing_jobs_delete on public.drawing_jobs;
create policy drawing_jobs_delete on public.drawing_jobs for delete to authenticated
  using (company_id = (select public.current_company_id()) and deleted_at is not null
         and (select public.has_permission('drawings', 'full')) and (select public.has_special('purge_trash'))
         and (project_id is null or (select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
