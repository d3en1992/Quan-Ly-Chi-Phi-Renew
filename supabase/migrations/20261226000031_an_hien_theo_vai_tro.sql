-- GĐ99 (26/12/2026): ẨN HIỆN THEO VAI TRÒ (anh chốt 26/12/2026).
-- 1) Tách mục quyền `receipts` (Thu tiền) khỏi `revenue` (Hợp đồng chính, hồ sơ): Quản lý xem được giá trị hợp đồng nhưng KHÔNG xem tiền khách đã thu.
--    Khóa ngay ở kho: không có quyền Thu tiền (hoặc Lợi nhuận) thì không đọc được dòng phiếu thu nào.
-- 2) Quyết toán đang kèm phiếu thu tự động: người không có quyền Thu tiền không được đổi số / xóa / khôi phục (phiếu thu sẽ lệch mà họ không thấy).
-- 3) Tắt một mục cho cả công ty (companies.disabled_modules). Dashboard tắt sẵn.
-- 4) Mức mới của vai trò Quản lý. Vai trò khác giữ nguyên như đang dùng.
-- Không đổi dữ liệu tiền, không đổi công thức.

-- ============ 1) Mục quyền Thu tiền ============
insert into public.app_modules (key, label, sort_order) values ('receipts', 'Thu tiền (tiền khách đã trả)', 75) on conflict (key) do nothing;
update public.app_modules set label = 'Hợp đồng chính, hồ sơ' where key = 'revenue';
-- Ai đang có quyền Doanh thu ở mức nào thì có quyền Thu tiền mức đó (riêng Quản lý chỉnh ở mục 4)
insert into public.role_permissions (role_id, module, level, company_id)
select rp.role_id, 'receipts', rp.level, rp.company_id from public.role_permissions rp where rp.module = 'revenue'
on conflict (role_id, module) do nothing;

drop policy receipts_select on public.receipts;
create policy receipts_select on public.receipts for select to authenticated using (
  company_id = (select public.current_company_id()) and (select public.has_any_permission('{receipts,profit}'::text[], 'view'))
  and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
drop policy receipts_insert on public.receipts;
create policy receipts_insert on public.receipts for insert to authenticated with check (
  company_id = (select public.current_company_id()) and (select public.has_permission('receipts', 'add'))
  and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
drop policy receipts_update on public.receipts;
create policy receipts_update on public.receipts for update to authenticated
  using (company_id = (select public.current_company_id()) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids()))
         and (public.can_edit_row('{receipts}'::text[], created_by)
              or (is_auto and (select public.has_permission('receipts', 'add'))
                  and exists (select 1 from public.settlements s where s.id = settlement_id and public.can_edit_row('{settlements}'::text[], s.created_by)))))
  with check (company_id = (select public.current_company_id()) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));
drop policy receipts_delete on public.receipts;
create policy receipts_delete on public.receipts for delete to authenticated using (
  company_id = (select public.current_company_id()) and deleted_at is not null and (select public.has_permission('receipts', 'full'))
  and (select public.has_special('purge_trash')) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));

create or replace function public._trash_edit_mods(p_table text) returns text[]
language sql immutable set search_path = '' as $$
  select case p_table
    when 'expenses' then '{expenses}'::text[]
    when 'timesheet_weeks' then '{timesheets}'
    when 'wage_advances' then '{timesheets}'
    when 'payments' then '{payments}'
    when 'receipts' then '{receipts}'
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
    when 'schedule_templates' then '{schedule,catalog}'
    when 'shops' then '{contacts}'
    when 'settlement_docs' then '{settlements}'
    when 'project_files' then '{revenue}'
    else null end
$$;

-- Tệp phiếu thu: đọc tệp vẫn = đọc được phiếu đang giữ tệp
drop policy documents_select on storage.objects;
create policy documents_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (exists (select 1 from public.payments x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.receipts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.main_contracts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.subcontracts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.project_files x where x.storage_path = objects.name)
              -- vừa tải lên, chưa gắn phiếu; hoặc tệp đã gỡ khỏi phiếu, chờ dọn
              or ((owner_id = (select auth.uid())::text or (select public.has_any_permission('{payments,revenue,receipts,payables}'::text[], 'full')))
                  and not public.is_file_used('documents', objects.name))));
drop policy documents_delete on storage.objects;
create policy documents_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (owner_id = (select auth.uid())::text or (select public.has_any_permission('{payments,revenue,receipts,payables}'::text[], 'full')))
         and not public.is_file_used('documents', objects.name));
drop policy documents_insert on storage.objects;
create policy documents_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select public.current_company_id())::text
              and (select public.has_any_permission('{payments,revenue,receipts,payables,settlements}'::text[], 'add')));
drop policy image_fingerprints_select on public.image_fingerprints;
create policy image_fingerprints_select on public.image_fingerprints for select to authenticated
  using (company_id = (select public.current_company_id())
         and (select public.has_any_permission('{expenses,timesheets,payments,revenue,receipts,payables}'::text[], 'add')));
drop policy image_fingerprints_insert on public.image_fingerprints;
create policy image_fingerprints_insert on public.image_fingerprints for insert to authenticated
  with check (company_id = (select public.current_company_id()) and created_by = (select auth.uid())
              and (select public.has_any_permission('{expenses,timesheets,payments,revenue,receipts,payables}'::text[], 'add')));

-- ============ 2) Quyết toán có phiếu thu tự động ============
create or replace function public.guard_settlement_receipt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or public.has_permission('receipts', 'add') then return new; end if;
  if (new.project_id, new.date, new.kind, new.amount, new.deleted_at) is distinct from (old.project_id, old.date, old.kind, old.amount, old.deleted_at)
     and exists (select 1 from public.receipts r where r.settlement_id = old.id and r.is_auto and r.deleted_at is not distinct from old.deleted_at) then
    raise exception 'Quyết toán này đang kèm phiếu thu tự động. Nhờ người có quyền Thu tiền sửa để số thu không bị lệch.' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_settlement_receipt() from public, anon, authenticated;
create trigger settlements_receipt_guard before update on public.settlements for each row execute function public.guard_settlement_receipt();

-- ============ 3) Tắt mục cho cả công ty ============
alter table public.companies add column disabled_modules text[] not null default '{dashboard}'
  constraint companies_disabled_modules_ok check (disabled_modules <@ '{dashboard,equipment,cost_allocation,drawings,settlements,profit}'::text[]);
comment on column public.companies.disabled_modules is 'Mục đang tắt cho CẢ công ty, kể cả Admin (Cài đặt > Phân quyền, cột Đang dùng). Dữ liệu và mức quyền giữ nguyên.';

create or replace function public.has_permission(module text, level text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select not (has_permission.module = any (c.disabled_modules))
       and (r.is_admin or public.level_rank(coalesce(rp.level, 'none')) >= public.level_rank(has_permission.level))
    from public.profiles p
    join public.companies c on c.id = p.company_id
    join public.roles r on r.id = p.role_id and r.deleted_at is null
    left join public.role_permissions rp on rp.role_id = r.id and rp.module = has_permission.module
    where p.id = auth.uid() and not p.is_locked and p.deleted_at is null
  ), false)
$$;

create or replace function public.get_my_access() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'profile', jsonb_build_object(
      'id', p.id, 'username', p.username, 'display_name', p.display_name,
      'must_change_password', p.must_change_password, 'project_scope', p.project_scope,
      'company_id', p.company_id),
    'company', jsonb_build_object('id', c.id, 'name', c.name, 'short_name', c.short_name, 'slug', c.slug, 'logo_url', c.logo_url, 'disabled_modules', to_jsonb(c.disabled_modules)),
    'role', jsonb_build_object('id', r.id, 'name', r.name, 'is_admin', r.is_admin),
    'special', jsonb_build_object(
      'see_contact_ids', r.is_admin or r.see_contact_ids,
      'edit_others', r.is_admin or r.edit_others,
      'purge_trash', r.is_admin or r.purge_trash),
    'permissions', coalesce((
      select jsonb_object_agg(m.key, case when m.key = any (c.disabled_modules) then 'none' when r.is_admin then 'full' else coalesce(rp.level, 'none') end)
      from public.app_modules m
      left join public.role_permissions rp on rp.role_id = r.id and rp.module = m.key
    ), '{}'::jsonb),
    'project_ids', coalesce((
      select jsonb_agg(pp.project_id) from public.profile_projects pp where pp.profile_id = p.id
    ), '[]'::jsonb)
  )
  from public.profiles p
  join public.roles r on r.id = p.role_id
  join public.companies c on c.id = p.company_id
  where p.id = auth.uid() and not p.is_locked and p.deleted_at is null
$$;

-- ============ 4) Mức mới của Quản lý ============
insert into public.role_permissions (role_id, module, level, company_id)
select r.id, v.module, v.level, r.company_id from public.roles r,
  (values ('revenue', 'view'), ('receipts', 'none'), ('profit', 'none'), ('dashboard', 'none')) as v(module, level)
where r.id = '00000000-0000-0000-0000-0000000000a3'
on conflict (role_id, module) do update set level = excluded.level;

update public.app_modules as m set sort_order = v.o from (values
  ('projects', 10), ('timesheets', 20), ('expenses', 30), ('expense_stats', 40), ('payables', 50), ('payments', 60), ('equipment', 70),
  ('settlements', 80), ('revenue', 90), ('receipts', 100), ('profit', 110), ('dashboard', 120), ('cost_allocation', 130), ('schedule', 140),
  ('drawings', 150), ('contacts', 160), ('catalog', 170), ('accounts', 180)) as v(k, o) where m.key = v.k;
