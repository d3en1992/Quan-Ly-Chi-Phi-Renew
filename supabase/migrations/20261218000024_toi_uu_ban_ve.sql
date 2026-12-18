-- GĐ99: Tab "Tối ưu bản vẽ" — đợt 1 (khung, chưa nối máy xử lý).
-- 1) Mục quyền mới `drawings`: Admin, Giám đốc toàn quyền; vai trò khác Ẩn (Admin bật thêm trong Phân quyền).
-- 2) drawing_jobs: mỗi lần gửi một bộ bản vẽ đi xử lý = 1 dòng. File DWG KHÔNG nằm ở Supabase: đợt 2 để ở Google Cloud Storage,
--    Cloud Run (`asia-east1`) xử lý rồi ghi trạng thái, kết quả, tiền Gemini vào đây (QLCP-RENEW-INFO.md mục 7).
--    Danh sách 10 chức năng nằm trong code: src/features/drawings/features.ts (feature = mã chức năng, step = phần con).

-- ============ 1) Mục quyền ============
insert into public.app_modules (key, label, sort_order) values ('drawings', 'Tối ưu bản vẽ', 145)
on conflict (key) do nothing;

insert into public.role_permissions (role_id, module, level, company_id)
select r.id, 'drawings', 'full', r.company_id
from public.roles r
where r.id in ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a2')
on conflict (role_id, module) do nothing;

-- ============ 2) Việc bản vẽ ============
create table public.drawing_jobs (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null default public.current_company_id() references public.companies(id),
  project_id    uuid references public.projects(id),
  feature       text not null check (feature ~ '^(0[1-9]|10)$'),           -- '01'..'10'
  step          text,                                                      -- phần con, vd 'chuan-hoa', 'lam-sach', 'mat-tien'
  title         text not null default '',                                  -- tên bộ bản vẽ (vd "Nhà anh Sơn Âu Cơ")
  status        text not null default 'queued'
                check (status in ('queued','running','done','failed','canceled')),
  progress      text,                                                      -- máy xử lý ghi bước đang làm
  options       jsonb not null default '{}'::jsonb,
  input_files   jsonb not null default '[]'::jsonb,                        -- [{name, size, path}]
  output_files  jsonb not null default '[]'::jsonb,
  error         text,
  external_id   text,                                                      -- mã việc bên Cloud Run
  gemini_usd    numeric(12,6) not null default 0 check (gemini_usd >= 0),
  gemini_vnd    bigint not null default 0 check (gemini_vnd >= 0),
  started_at    timestamptz,
  finished_at   timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    uuid references auth.users(id),
  created_by    uuid references auth.users(id) default auth.uid()
);
create index drawing_jobs_created_idx on public.drawing_jobs (company_id, created_at desc);
create index drawing_jobs_project_idx on public.drawing_jobs (project_id);

alter table public.drawing_jobs enable row level security;
create trigger drawing_jobs_stamp before insert or update on public.drawing_jobs for each row execute function public.stamp_row();
create policy drawing_jobs_select on public.drawing_jobs for select to authenticated using (
  company_id = (select public.current_company_id()) and (select public.has_permission('drawings', 'view'))
  and (project_id is null or (select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy drawing_jobs_insert on public.drawing_jobs for insert to authenticated with check (
  company_id = (select public.current_company_id()) and (select public.has_permission('drawings', 'add'))
  and (project_id is null or (select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy drawing_jobs_update on public.drawing_jobs for update to authenticated using (
  company_id = (select public.current_company_id()) and public.can_edit_row('{drawings}'::text[], created_by))
  with check (company_id = (select public.current_company_id()));
create policy drawing_jobs_delete on public.drawing_jobs for delete to authenticated using (
  company_id = (select public.current_company_id()) and deleted_at is not null
  and (select public.has_permission('drawings', 'full')) and (select public.has_special('purge_trash')));

-- Máy xử lý ghi trạng thái → máy đang mở tab tự tải lại
alter publication supabase_realtime add table public.drawing_jobs;
