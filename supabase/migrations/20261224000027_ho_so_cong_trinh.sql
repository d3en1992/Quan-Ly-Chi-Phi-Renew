-- GĐ99 (24/12/2026): HỒ SƠ CÔNG TRÌNH — lưu trữ hợp đồng, dự toán, quyết toán (tệp gốc) từ 2019. Mỗi tệp 1 dòng.
-- Chỉ để tra lại, KHÔNG vào công thức tiền nào. Bảng chỉ có tên + đường dẫn nên nhẹ; tệp nằm ở kho `documents`, bấm xem mới tải.

-- 1) Hợp đồng chính: số HĐ + tiền giữ bảo hành → bảng quyết toán tự điền căn cứ hợp đồng
alter table public.main_contracts
  add column if not exists contract_no     text,
  add column if not exists warranty_amount bigint check (warranty_amount >= 0);   -- null = chưa ghi
comment on column public.main_contracts.contract_no is 'Số hợp đồng trên giấy, vd "03 - XDHT"';

-- 2) Hồ sơ
create table public.project_files (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null default public.current_company_id() references public.companies(id),
  project_id    uuid not null references public.projects(id),
  kind          text not null check (kind in ('contract', 'estimate', 'settlement')),   -- hợp đồng / dự toán / quyết toán
  name          text not null,                       -- tên tệp gốc
  storage_path  text not null unique,                -- kho documents
  size_bytes    int not null default 0,
  amount        bigint,                              -- giá trị ghi trong tệp (nếu biết)
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    uuid references auth.users(id),
  created_by    uuid references auth.users(id) default auth.uid()
);
comment on table public.project_files is 'Hồ sơ công trình: tệp hợp đồng, dự toán, quyết toán (lưu trữ)';
create index project_files_project_idx on public.project_files (project_id);

alter table public.project_files enable row level security;
create trigger project_files_stamp before insert or update on public.project_files for each row execute function public.stamp_row();
create policy project_files_select on public.project_files for select to authenticated using (
  company_id = (select public.current_company_id()) and (select public.has_any_permission('{revenue,settlements}'::text[], 'view')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy project_files_insert on public.project_files for insert to authenticated with check (
  company_id = (select public.current_company_id()) and (select public.has_permission('revenue', 'add')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy project_files_update on public.project_files for update to authenticated using (
  company_id = (select public.current_company_id()) and public.can_edit_row('{revenue}'::text[], created_by) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())))
  with check (company_id = (select public.current_company_id()) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy project_files_delete on public.project_files for delete to authenticated using (
  company_id = (select public.current_company_id()) and deleted_at is not null and (select public.has_permission('revenue', 'full'))
  and (select public.has_special('purge_trash')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
alter publication supabase_realtime add table public.project_files;

-- Đọc tệp = đọc được dòng hồ sơ đang giữ tệp đó
drop policy if exists documents_select on storage.objects;
create policy documents_select on storage.objects for select to authenticated
  using (bucket_id = 'documents'
         and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (owner_id = (select auth.uid())::text
              or exists (select 1 from public.payments x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.receipts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.main_contracts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.subcontracts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.project_files x where x.storage_path = objects.name)));

drop policy if exists documents_delete on storage.objects;
create policy documents_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents'
         and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and owner_id = (select auth.uid())::text
         and not exists (select 1 from public.payments x where objects.name = any (x.attachment_paths))
         and not exists (select 1 from public.receipts x where objects.name = any (x.attachment_paths))
         and not exists (select 1 from public.main_contracts x where objects.name = any (x.attachment_paths))
         and not exists (select 1 from public.subcontracts x where objects.name = any (x.attachment_paths))
         and not exists (select 1 from public.project_files x where x.storage_path = objects.name));

-- Thùng rác (giữ nguyên các bảng cũ, thêm project_files)
create or replace function public._trash_edit_mods(p_table text) returns text[]
language sql immutable set search_path = '' as $$
  select case p_table
    when 'expenses' then '{expenses}'::text[]
    when 'timesheet_weeks' then '{timesheets}'
    when 'wage_advances' then '{timesheets}'
    when 'payments' then '{payments}'
    when 'receipts' then '{revenue,settlements}'
    when 'main_contracts' then '{revenue}'
    when 'subcontracts' then '{payables}'
    when 'settlements' then '{settlements}'
    when 'payable_closures' then '{payables}'
    when 'equipment' then '{equipment}'
    when 'cost_allocations' then '{cost_allocation}'
    when 'projects' then '{projects}'
    when 'customers' then '{contacts}'
    when 'employees' then '{contacts}'
    when 'workers' then '{contacts,timesheets}'
    when 'subcontractors' then '{contacts,catalog}'
    when 'suppliers' then '{contacts,catalog,expenses}'
    when 'catalog_items' then '{catalog}'
    when 'schedule_plans' then '{schedule}'
    when 'schedule_phases' then '{schedule}'
    when 'schedule_tasks' then '{schedule}'
    when 'shops' then '{contacts}'
    when 'settlement_docs' then '{settlements}'
    when 'project_files' then '{revenue}'
    else null end
$$;

-- Sao lưu / khôi phục
create or replace function public._backup_tables() returns text[]
language sql immutable as $$
  select array[
    'customers', 'employees', 'workers', 'subcontractors', 'suppliers', 'catalog_items', 'contact_private', 'projects',
    'profile_projects', 'expenses', 'expense_lines', 'timesheet_weeks', 'timesheet_lines', 'wage_advances', 'main_contracts',
    'subcontracts', 'settlements', 'receipts', 'payable_closures', 'payments', 'payment_allocations', 'equipment',
    'cost_allocations', 'schedule_templates', 'schedule_plans', 'schedule_phases', 'schedule_tasks', 'schedule_notes', 'settlement_docs', 'project_files'
  ]
$$;
revoke execute on function public._backup_tables() from public, anon, authenticated;

create or replace function public.admin_wipe_business_data(target_company uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.settlement_docs     where company_id = target_company;
  delete from public.project_files       where company_id = target_company;
  delete from public.schedule_notes      where company_id = target_company;
  delete from public.schedule_tasks      where company_id = target_company;
  delete from public.schedule_phases     where company_id = target_company;
  delete from public.schedule_templates  where company_id = target_company;
  delete from public.cost_allocations    where company_id = target_company;
  delete from public.equipment           where company_id = target_company;
  delete from public.payment_allocations where company_id = target_company;
  delete from public.payments            where company_id = target_company;
  delete from public.payable_closures    where company_id = target_company;
  delete from public.receipts            where company_id = target_company;
  delete from public.settlements         where company_id = target_company;
  delete from public.subcontracts        where company_id = target_company;
  delete from public.main_contracts      where company_id = target_company;
  delete from public.wage_advances       where company_id = target_company;
  delete from public.timesheet_lines     where company_id = target_company;
  delete from public.timesheet_weeks     where company_id = target_company;
  delete from public.expense_lines       where company_id = target_company;
  delete from public.expenses            where company_id = target_company;
  delete from public.profile_projects    where company_id = target_company;
  delete from public.projects            where company_id = target_company;
  delete from public.contact_private     where company_id = target_company;
  delete from public.catalog_items       where company_id = target_company;
  delete from public.suppliers           where company_id = target_company;
  delete from public.subcontractors      where company_id = target_company;
  delete from public.workers             where company_id = target_company;
  delete from public.employees           where company_id = target_company;
  delete from public.customers           where company_id = target_company;
end $$;
revoke execute on function public.admin_wipe_business_data(uuid) from public, anon, authenticated;
grant execute on function public.admin_wipe_business_data(uuid) to service_role;
