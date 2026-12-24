-- GĐ99 (24/12/2026): DỰ TOÁN đã chốt với khách, nằm trong hợp đồng chính → quyết toán đối chiếu từng dòng, tự ra phát sinh tăng / giảm.
-- Dự toán KHÔNG vào công thức doanh thu / lợi nhuận: giá trị hợp đồng (main_contracts.value) vẫn là nguồn duy nhất.

-- 1) Hợp đồng chính: số HĐ, tiền giữ bảo hành, các đợt thanh toán
alter table public.main_contracts
  add column if not exists contract_no      text,
  add column if not exists warranty_amount  bigint check (warranty_amount >= 0),   -- null = chưa ghi
  add column if not exists payment_stages   jsonb default '[]'::jsonb;             -- [{name, amount}] theo điều 3.3 của hợp đồng
comment on column public.main_contracts.contract_no is 'Số hợp đồng trên giấy, vd "03 - XDHT"';

-- 2) Dự toán: mỗi công trình 1 bản đã chốt
create table public.estimates (
  id            uuid primary key default gen_random_uuid(),
  company_id    uuid not null default public.current_company_id() references public.companies(id),
  project_id    uuid not null references public.projects(id),
  date          date,
  total_amount  bigint not null default 0,                 -- tổng các dòng (app tính)
  lines         jsonb not null default '[]'::jsonb,        -- nhóm / dòng [{id,type,name,unit,qty,price,note,scope}]; scope ở nhóm: fixed = khoán gọn, actual = quyết toán theo thực tế
  source_file   text,                                      -- tên file gốc (để tra lại)
  note          text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  deleted_at    timestamptz,
  deleted_by    uuid references auth.users(id),
  created_by    uuid references auth.users(id) default auth.uid()
);
comment on table public.estimates is 'Dự toán đã chốt với khách (mỗi công trình 1 bản)';
create unique index estimates_project_uq on public.estimates (project_id) where deleted_at is null;

alter table public.estimates enable row level security;
create trigger estimates_stamp before insert or update on public.estimates for each row execute function public.stamp_row();
create policy estimates_select on public.estimates for select to authenticated using (
  company_id = (select public.current_company_id()) and (select public.has_any_permission('{revenue,settlements}'::text[], 'view')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy estimates_insert on public.estimates for insert to authenticated with check (
  company_id = (select public.current_company_id()) and (select public.has_permission('revenue', 'add')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy estimates_update on public.estimates for update to authenticated using (
  company_id = (select public.current_company_id()) and public.can_edit_row('{revenue}'::text[], created_by) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())))
  with check (company_id = (select public.current_company_id()) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy estimates_delete on public.estimates for delete to authenticated using (
  company_id = (select public.current_company_id()) and deleted_at is not null and (select public.has_permission('revenue', 'full'))
  and (select public.has_special('purge_trash')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));

alter publication supabase_realtime add table public.estimates;

-- 3) Bảng quyết toán: bản chụp dự toán + số làm thật
alter table public.settlement_docs add column if not exists estimate jsonb;
comment on column public.settlement_docs.estimate is 'Bản chụp dự toán lúc lập + khối lượng / giá thực tế từng dòng; null = không đối chiếu dự toán';

-- Thùng rác (giữ nguyên các bảng cũ, thêm estimates)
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
    when 'estimates' then '{revenue}'
    else null end
$$;

-- Sao lưu / khôi phục
create or replace function public._backup_tables() returns text[]
language sql immutable as $$
  select array[
    'customers', 'employees', 'workers', 'subcontractors', 'suppliers', 'catalog_items', 'contact_private', 'projects',
    'profile_projects', 'expenses', 'expense_lines', 'timesheet_weeks', 'timesheet_lines', 'wage_advances', 'main_contracts',
    'subcontracts', 'settlements', 'receipts', 'payable_closures', 'payments', 'payment_allocations', 'equipment',
    'cost_allocations', 'schedule_templates', 'schedule_plans', 'schedule_phases', 'schedule_tasks', 'schedule_notes', 'settlement_docs', 'estimates'
  ]
$$;
revoke execute on function public._backup_tables() from public, anon, authenticated;

create or replace function public.admin_wipe_business_data(target_company uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.settlement_docs     where company_id = target_company;
  delete from public.estimates           where company_id = target_company;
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
