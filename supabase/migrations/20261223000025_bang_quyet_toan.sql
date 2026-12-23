-- GĐ99: Thu & Lãi › BẢNG QUYẾT TOÁN — tờ quyết toán gửi khách (1 trang: tổng hợp + chi tiết), lập từ chi phí thật rồi sửa trên app.
-- Khác bảng `settlements` (sổ quyết toán: 1 con số làm đổi giá trị HĐ). Bảng này KHÔNG vào công thức doanh thu / lợi nhuận.
-- Số trong `lines` là số CHỤP LẠI lúc lập: chi phí đổi sau đó không làm đổi tờ đã gửi khách.
-- `lines` có giá gốc nội bộ (base) → chỉ mục quyền settlements đọc được; file gửi khách do app bỏ phần này trước khi xuất.
create table public.settlement_docs (
  id               uuid primary key default gen_random_uuid(),
  company_id       uuid not null default public.current_company_id() references public.companies(id),
  project_id       uuid not null references public.projects(id),
  kind             text not null check (kind in ('repair', 'contract')),        -- sửa chữa theo chi phí / hợp đồng + phát sinh
  status           text not null default 'draft' check (status in ('draft', 'sent')),
  doc_no           text not null default '',
  date             date not null,
  header           jsonb not null default '{}'::jsonb,                          -- tiêu đề, chủ đầu tư, địa chỉ, hạng mục, căn cứ HĐ, cách làm tròn
  lines            jsonb not null default '{"up": [], "down": []}'::jsonb,       -- up = chi tiết / phát sinh tăng, down = giảm trừ / phát sinh giảm
  contract_value   bigint not null default 0,
  advance_amount   bigint not null default 0,                                   -- khách đã ứng
  warranty_amount  bigint not null default 0 check (warranty_amount >= 0),      -- giữ lại bảo hành
  total_amount     bigint not null default 0,                                   -- tổng giá trị quyết toán (app tính, để hiện danh sách)
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  deleted_at       timestamptz,
  deleted_by       uuid references auth.users(id),
  created_by       uuid references auth.users(id) default auth.uid()
);
comment on table public.settlement_docs is 'Bảng quyết toán gửi khách (nhiều bản / công trình)';
create index settlement_docs_project_idx on public.settlement_docs (project_id, date);

alter table public.settlement_docs enable row level security;
create trigger settlement_docs_stamp before insert or update on public.settlement_docs for each row execute function public.stamp_row();
create policy settlement_docs_select on public.settlement_docs for select to authenticated using (
  company_id = (select public.current_company_id()) and (select public.has_permission('settlements', 'view')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy settlement_docs_insert on public.settlement_docs for insert to authenticated with check (
  company_id = (select public.current_company_id()) and (select public.has_permission('settlements', 'add')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy settlement_docs_update on public.settlement_docs for update to authenticated using (
  company_id = (select public.current_company_id()) and public.can_edit_row('{settlements}'::text[], created_by) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())))
  with check (company_id = (select public.current_company_id()) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
create policy settlement_docs_delete on public.settlement_docs for delete to authenticated using (
  company_id = (select public.current_company_id()) and deleted_at is not null and (select public.has_permission('settlements', 'full'))
  and (select public.has_special('purge_trash')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));

alter publication supabase_realtime add table public.settlement_docs;

-- Thùng rác (giữ nguyên các bảng cũ, thêm settlement_docs)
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
    else null end
$$;

-- Sao lưu / khôi phục
create or replace function public._backup_tables() returns text[]
language sql immutable as $$
  select array[
    'customers', 'employees', 'workers', 'subcontractors', 'suppliers', 'catalog_items', 'contact_private', 'projects',
    'profile_projects', 'expenses', 'expense_lines', 'timesheet_weeks', 'timesheet_lines', 'wage_advances', 'main_contracts',
    'subcontracts', 'settlements', 'receipts', 'payable_closures', 'payments', 'payment_allocations', 'equipment',
    'cost_allocations', 'schedule_templates', 'schedule_plans', 'schedule_phases', 'schedule_tasks', 'schedule_notes', 'settlement_docs'
  ]
$$;
revoke execute on function public._backup_tables() from public, anon, authenticated;

create or replace function public.admin_wipe_business_data(target_company uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.settlement_docs     where company_id = target_company;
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
