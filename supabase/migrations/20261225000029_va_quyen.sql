-- GĐ99 (25/12/2026): VÁ QUYỀN sau đợt quét bug 24/12/2026 (đợt 2). Không đổi dữ liệu, không đổi công thức.
-- 1) Dòng con (vật tư, chấm công, chia tiền, phiếu thu tự động): quyền sửa theo PHIẾU CHA.
-- 2) Tài khoản: chỉ Admin đụng được tài khoản / vai trò Admin; không ai tự nới quyền mình; luôn còn ít nhất 1 Admin.
-- 3) Kho tệp: tệp đang gắn phiếu thì không xóa được; mất quyền xem phiếu thì mất quyền xem tệp; Toàn quyền dọn được tệp đã gỡ.
-- 4) Thùng rác: xóa hẳn công trình theo phạm vi được giao; khôi phục mà sót dòng con thì báo, không làm nửa vời.
-- 5) Xóa kế hoạch / giai đoạn tiến độ trong 1 giao dịch.
-- 6) Bớt quyền thừa của anon / authenticated; ràng buộc nhỏ.

-- ============ 1) Dòng con theo phiếu cha ============
-- Trước: USING xét người nhập DÒNG CON → chủ tuần chấm công gỡ thợ do người khác thêm thì kho lặng lẽ bỏ qua, thợ vẫn nhận lương (H-03);
-- WITH CHECK chỉ xét công ty → dời được dòng của mình sang phiếu của người khác (C-08).
drop policy expense_lines_update on public.expense_lines;
create policy expense_lines_update on public.expense_lines for update to authenticated
  using (company_id = (select public.current_company_id()) and exists (select 1 from public.expenses x where x.id = expense_id and public.can_edit_row('{expenses}'::text[], x.created_by)))
  with check (company_id = (select public.current_company_id()) and exists (select 1 from public.expenses x where x.id = expense_id and public.can_edit_row('{expenses}'::text[], x.created_by)));
drop policy timesheet_lines_update on public.timesheet_lines;
create policy timesheet_lines_update on public.timesheet_lines for update to authenticated
  using (company_id = (select public.current_company_id()) and exists (select 1 from public.timesheet_weeks x where x.id = week_id and public.can_edit_row('{timesheets}'::text[], x.created_by)))
  with check (company_id = (select public.current_company_id()) and exists (select 1 from public.timesheet_weeks x where x.id = week_id and public.can_edit_row('{timesheets}'::text[], x.created_by)));
drop policy payment_allocations_update on public.payment_allocations;
create policy payment_allocations_update on public.payment_allocations for update to authenticated
  using (company_id = (select public.current_company_id()) and exists (select 1 from public.payments x where x.id = payment_id and public.can_edit_row('{payments}'::text[], x.created_by)))
  with check (company_id = (select public.current_company_id()) and exists (select 1 from public.payments x where x.id = payment_id and public.can_edit_row('{payments}'::text[], x.created_by)));
drop policy receipts_update on public.receipts;
create policy receipts_update on public.receipts for update to authenticated
  using (company_id = (select public.current_company_id()) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids()))
         and (public.can_edit_row('{revenue,settlements}'::text[], created_by)
              or (is_auto and exists (select 1 from public.settlements s where s.id = settlement_id and public.can_edit_row('{settlements}'::text[], s.created_by)))))
  with check (company_id = (select public.current_company_id()) and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));

-- Bấm Lưu quyết toán 2 lần không ra 2 phiếu thu tự động (kho đang có sẵn bản trùng thì bỏ qua, báo để dọn tay)
do $$
begin
  if exists (select 1 from public.receipts where is_auto and deleted_at is null and settlement_id is not null group by settlement_id having count(*) > 1) then
    raise warning 'Có quyết toán đang có 2 phiếu thu tự động — CHƯA tạo ràng buộc receipts_auto_uq, cần dọn trước';
  else
    create unique index receipts_auto_uq on public.receipts (settlement_id) where is_auto and deleted_at is null;
  end if;
end $$;

-- Phiếu chi: người có quyền Nhập phiếu chi thêm nhanh được nhà cung cấp (như thầu phụ)
drop policy suppliers_insert on public.suppliers;
create policy suppliers_insert on public.suppliers for insert to authenticated with check (
  company_id = (select public.current_company_id()) and (select public.has_any_permission('{contacts,catalog,expenses,payments,payables}'::text[], 'add')));
-- Khách hàng của công trình đã xóa: không hiện với người không có quyền Danh bạ
drop policy customers_select on public.customers;
create policy customers_select on public.customers for select to authenticated using (
  company_id = (select public.current_company_id()) and ((select public.has_permission('contacts', 'view'))
    or exists (select 1 from public.projects p where p.customer_id = customers.id and p.deleted_at is null)));

-- ============ 2) Tài khoản ============
create or replace function public.guard_profiles() returns trigger
language plpgsql as $$
begin
  if auth.uid() is null then return new; end if;  -- service role (hàm admin-users) tự kiểm
  if new.id = auth.uid() and (new.role_id <> old.role_id or new.is_locked or new.deleted_at is not null) then
    raise exception 'Không tự khóa hoặc tự đổi vai trò của mình được';
  end if;
  if new.username <> old.username or new.company_id <> old.company_id then
    raise exception 'Không đổi được tên đăng nhập / công ty';
  end if;
  if new.is_locked <> old.is_locked then
    raise exception 'Khóa / mở khóa phải qua chức năng Khóa tài khoản';
  end if;
  if not exists (select 1 from public.roles r where r.id = new.role_id and r.company_id = new.company_id and r.deleted_at is null) then
    raise exception 'Vai trò không hợp lệ';
  end if;
  if not public.is_admin() and exists (select 1 from public.roles r where r.id in (old.role_id, new.role_id) and r.is_admin)
     and (new.role_id, new.display_name, new.project_scope, new.deleted_at) is distinct from (old.role_id, old.display_name, old.project_scope, old.deleted_at) then
    raise exception 'Chỉ Admin sửa được tài khoản Admin' using errcode = '42501';
  end if;
  if new.id = auth.uid() and new.project_scope <> old.project_scope and not public.is_admin() then
    raise exception 'Không tự đổi phạm vi công trình của mình được' using errcode = '42501';
  end if;
  return new;
end $$;

create or replace function public.guard_role_permissions() returns trigger
language plpgsql as $$
declare rid uuid := coalesce(new.role_id, old.role_id);
begin
  if auth.uid() is not null then
    if exists (select 1 from public.roles where id = rid and is_admin) then
      raise exception 'Admin luôn toàn quyền, không sửa được';
    end if;
    if tg_op <> 'DELETE' and not exists (select 1 from public.roles r where r.id = new.role_id and r.company_id = new.company_id) then
      raise exception 'Vai trò không hợp lệ' using errcode = '42501';
    end if;
    if not public.is_admin() and exists (select 1 from public.profiles p where p.id = auth.uid() and p.role_id = rid) then
      raise exception 'Không tự đổi quyền của vai trò mình đang dùng được' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end $$;

create or replace function public.guard_roles() returns trigger
language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.is_admin then raise exception 'Không xóa được vai trò Admin'; end if;
    if exists (select 1 from public.profiles where role_id = old.id and deleted_at is null) then
      raise exception 'Vai trò đang có người dùng, không xóa được';
    end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.is_admin and (not new.is_admin or new.deleted_at is not null) then
    raise exception 'Không sửa được vai trò Admin';
  end if;
  if tg_op = 'INSERT' and new.is_admin and auth.uid() is not null then
    raise exception 'Không tạo thêm vai trò Admin được';
  end if;
  if tg_op = 'UPDATE' and not old.is_admin and new.is_admin then
    raise exception 'Không biến vai trò thường thành Admin được';
  end if;
  if tg_op = 'UPDATE' and old.deleted_at is null and new.deleted_at is not null
     and exists (select 1 from public.profiles where role_id = old.id and deleted_at is null) then
    raise exception 'Vai trò đang có người dùng, không xóa được';
  end if;
  return new;
end $$;

-- Giao công trình: tài khoản và công trình phải cùng công ty (kể cả khi hàm máy chủ ghi)
create or replace function public.guard_profile_projects() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = new.profile_id and p.company_id = new.company_id)
     or not exists (select 1 from public.projects j where j.id = new.project_id and j.company_id = new.company_id) then
    raise exception 'Tài khoản hoặc công trình không thuộc công ty này' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function public.guard_profile_projects() from public, anon, authenticated;
create trigger profile_projects_guard before insert or update on public.profile_projects for each row execute function public.guard_profile_projects();

-- ============ 3) Kho tệp ============
/* Tệp có đang gắn vào bản ghi nào không (kể cả bản ghi trong Thùng rác, kể cả bản ghi người gọi không được xem) */
create or replace function public.is_file_used(p_bucket text, p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case p_bucket
    when 'documents' then exists (select 1 from public.payments x where p_path = any (x.attachment_paths))
                       or exists (select 1 from public.receipts x where p_path = any (x.attachment_paths))
                       or exists (select 1 from public.main_contracts x where p_path = any (x.attachment_paths))
                       or exists (select 1 from public.subcontracts x where p_path = any (x.attachment_paths))
                       or exists (select 1 from public.project_files x where x.storage_path = p_path)
    when 'id-cards' then exists (select 1 from public.contact_private x where p_path = any (x.id_image_paths))
    when 'receipts' then exists (select 1 from public.expenses x where x.receipt_image_path = p_path)
                      or exists (select 1 from public.timesheet_weeks x where x.sheet_image_path = p_path)
    when 'shop-photos' then exists (select 1 from public.shops x where x.photo_path = p_path)
    else true end
$$;
revoke all on function public.is_file_used(text, text) from public, anon;
grant execute on function public.is_file_used(text, text) to authenticated;

drop policy documents_select on storage.objects;
create policy documents_select on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (exists (select 1 from public.payments x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.receipts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.main_contracts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.subcontracts x where objects.name = any (x.attachment_paths))
              or exists (select 1 from public.project_files x where x.storage_path = objects.name)
              -- vừa tải lên, chưa gắn phiếu; hoặc tệp đã gỡ khỏi phiếu, chờ dọn
              or ((owner_id = (select auth.uid())::text or (select public.has_any_permission('{payments,revenue,payables}'::text[], 'full')))
                  and not public.is_file_used('documents', objects.name))));
drop policy documents_delete on storage.objects;
create policy documents_delete on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (owner_id = (select auth.uid())::text or (select public.has_any_permission('{payments,revenue,payables}'::text[], 'full')))
         and not public.is_file_used('documents', objects.name));
drop policy documents_insert on storage.objects;
create policy documents_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (storage.foldername(name))[1] = (select public.current_company_id())::text
              and (select public.has_any_permission('{payments,revenue,payables,settlements}'::text[], 'add')));

drop policy id_cards_select on storage.objects;
create policy id_cards_select on storage.objects for select to authenticated
  using (bucket_id = 'id-cards' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (select public.has_permission('contacts', 'view')) and (select public.has_special('see_contact_ids'))
         and (exists (select 1 from public.contact_private x where objects.name = any (x.id_image_paths))
              or ((owner_id = (select auth.uid())::text or (select public.has_permission('contacts', 'full'))) and not public.is_file_used('id-cards', objects.name))));
drop policy id_cards_delete on storage.objects;
create policy id_cards_delete on storage.objects for delete to authenticated
  using (bucket_id = 'id-cards' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (select public.has_special('see_contact_ids'))
         and (owner_id = (select auth.uid())::text or (select public.has_permission('contacts', 'full')))
         and not public.is_file_used('id-cards', objects.name));

drop policy receipts_select on storage.objects;
create policy receipts_select on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (select public.has_any_permission('{expenses,expense_stats,projects,payables,cost_allocation,profit,dashboard,timesheets}'::text[], 'view'))
         and ((select public.sees_all_projects())
              or exists (select 1 from public.expenses x where x.receipt_image_path = objects.name)
              or exists (select 1 from public.timesheet_weeks x where x.sheet_image_path = objects.name)
              or (owner_id = (select auth.uid())::text and not public.is_file_used('receipts', objects.name))));
drop policy receipts_delete on storage.objects;
create policy receipts_delete on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (owner_id = (select auth.uid())::text or (select public.has_any_permission('{expenses,timesheets}'::text[], 'full')))
         and not public.is_file_used('receipts', objects.name));
drop policy shop_photos_delete on storage.objects;
create policy shop_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'shop-photos' and (storage.foldername(name))[1] = (select public.current_company_id())::text
         and (owner_id = (select auth.uid())::text or (select public.has_permission('contacts', 'full')))
         and not public.is_file_used('shop-photos', objects.name));

-- ============ 4) Thùng rác ============
create or replace function public.trash_restore(p_table text, p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  ts timestamptz;
  n  int;
  pid uuid;
  left_over boolean := false;
begin
  if public._trash_edit_mods(p_table) is null then raise exception 'Loại dữ liệu không hỗ trợ khôi phục' using errcode = '22023'; end if;
  execute format('select deleted_at from public.%I where id = $1 and deleted_at is not null', p_table) into ts using p_id;
  if ts is null then raise exception 'Không tìm thấy bản ghi trong Thùng rác (có thể đã được khôi phục)' using errcode = 'P0002'; end if;
  begin
    if p_table = 'payable_closures' then
      update public.payable_closures set deleted_at = null, undone_at = null where id = p_id;
    else
      execute format('update public.%I set deleted_at = null where id = $1', p_table) using p_id;
    end if;
    get diagnostics n = row_count;   -- (FOUND không đổi sau EXECUTE nên phải đếm dòng)
    if n = 0 then raise exception 'Bạn không có quyền khôi phục bản ghi này (dòng do người khác nhập)' using errcode = '42501'; end if;
    if p_table = 'timesheet_weeks' then
      update public.timesheet_lines set deleted_at = null where week_id = p_id and deleted_at = ts;
      update public.wage_advances set deleted_at = null where source_week_id = p_id and deleted_at = ts;
      left_over := exists (select 1 from public.timesheet_lines where week_id = p_id and deleted_at = ts)
                or exists (select 1 from public.wage_advances where source_week_id = p_id and deleted_at = ts);
    elsif p_table = 'settlements' then
      update public.receipts set deleted_at = null where settlement_id = p_id and is_auto and deleted_at = ts;
      left_over := exists (select 1 from public.receipts where settlement_id = p_id and is_auto and deleted_at = ts);
    elsif p_table = 'payable_closures' then
      update public.payments set deleted_at = null where closure_id = p_id and deleted_at = ts;
      left_over := exists (select 1 from public.payments where closure_id = p_id and deleted_at = ts);
    elsif p_table = 'schedule_plans' then
      select project_id into pid from public.schedule_plans where id = p_id;
      update public.schedule_phases set deleted_at = null where project_id = pid and deleted_at = ts;
      update public.schedule_tasks set deleted_at = null where project_id = pid and deleted_at = ts;
      left_over := exists (select 1 from public.schedule_phases where project_id = pid and deleted_at = ts)
                or exists (select 1 from public.schedule_tasks where project_id = pid and deleted_at = ts);
    elsif p_table = 'schedule_phases' then
      update public.schedule_tasks set deleted_at = null where phase_id = p_id and deleted_at = ts;
      left_over := exists (select 1 from public.schedule_tasks where phase_id = p_id and deleted_at = ts);
    end if;
    if left_over then
      raise exception 'Chưa khôi phục: có dòng bên trong do người khác nhập (cần quyền "Sửa / xóa dòng người khác nhập")' using errcode = '42501';
    end if;
  exception when unique_violation then
    raise exception 'Không khôi phục được: đã có bản ghi khác đang dùng thay cho bản này (cùng công trình / cùng tuần / cùng tên). Xóa hoặc sửa bản đang dùng trước.' using errcode = '23505';
  end;
end $$;

create or replace function public.trash_purge(p_table text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  co   uuid := public.current_company_id();
  mods text[] := public._trash_edit_mods(p_table);
  has_project boolean;
  ok   boolean;
  ts   timestamptz;
  pid  uuid;
begin
  if mods is null then raise exception 'Loại dữ liệu không hỗ trợ xóa vĩnh viễn' using errcode = '22023'; end if;
  if co is null or not public.has_special('purge_trash') or not public.has_any_permission(mods, 'full') then
    raise exception 'Bạn không có quyền xóa vĩnh viễn' using errcode = '42501';
  end if;
  select exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = p_table and column_name = 'project_id') into has_project;
  if p_table = 'projects' then
    select exists (select 1 from public.projects where id = p_id and company_id = co and deleted_at is not null
                   and (public.sees_all_projects() or id in (select public.my_project_ids()))) into ok;
  elsif has_project then
    execute format('select exists (select 1 from public.%I where id = $1 and company_id = $2 and deleted_at is not null
                    and (project_id is null or public.sees_all_projects() or project_id in (select public.my_project_ids())))', p_table)
      into ok using p_id, co;
  else
    execute format('select exists (select 1 from public.%I where id = $1 and company_id = $2 and deleted_at is not null)', p_table) into ok using p_id, co;
  end if;
  if not ok then raise exception 'Không tìm thấy bản ghi trong Thùng rác' using errcode = 'P0002'; end if;
  begin
    if p_table = 'expenses' then
      delete from public.payment_allocations where expense_id = p_id;
      delete from public.expense_lines where expense_id = p_id;
    elsif p_table = 'timesheet_weeks' then
      delete from public.wage_advances where source_week_id = p_id and deleted_at is not null;
      delete from public.timesheet_lines where week_id = p_id;
    elsif p_table = 'payments' then
      delete from public.payment_allocations where payment_id = p_id;
    elsif p_table = 'settlements' then
      delete from public.receipts where settlement_id = p_id and is_auto and deleted_at is not null;
    elsif p_table = 'payable_closures' then
      delete from public.payments where closure_id = p_id and deleted_at is not null;
    elsif p_table = 'schedule_plans' then
      select deleted_at, project_id into ts, pid from public.schedule_plans where id = p_id;
      delete from public.schedule_tasks where project_id = pid and deleted_at = ts;
      delete from public.schedule_phases where project_id = pid and deleted_at = ts;
    end if;
    execute format('delete from public.%I where id = $1', p_table) using p_id;
  exception when foreign_key_violation then
    raise exception 'Còn dữ liệu khác đang dùng bản ghi này nên chưa xóa vĩnh viễn được' using errcode = '23503';
  end;
end $$;

-- ============ 5) Xóa kế hoạch / giai đoạn tiến độ ============
-- p_kind: 'plan' | 'phase'. Kiểm quyền trên bản ghi mẹ TRƯỚC, rồi mới xóa cả việc bên trong, cùng 1 mốc deleted_at.
create or replace function public.delete_schedule(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  pid uuid;
  own uuid;
begin
  if p_kind = 'plan' then
    select project_id, created_by into pid, own from public.schedule_plans where id = p_id and company_id = public.current_company_id() and deleted_at is null;
  elsif p_kind = 'phase' then
    select project_id, created_by into pid, own from public.schedule_phases where id = p_id and company_id = public.current_company_id() and deleted_at is null;
  end if;
  if pid is null or not (public.sees_all_projects() or pid in (select public.my_project_ids())) then
    raise exception 'Không tìm thấy (có thể đã bị xóa)' using errcode = 'P0002';
  end if;
  if not public.can_edit_row('{schedule}'::text[], own) then
    raise exception 'Không xóa được: do người khác lập (cần quyền "Sửa / xóa dòng người khác nhập")' using errcode = '42501';
  end if;
  if p_kind = 'plan' then
    update public.schedule_tasks  set deleted_at = now() where project_id = pid and deleted_at is null;
    update public.schedule_phases set deleted_at = now() where project_id = pid and deleted_at is null;
    update public.schedule_plans  set deleted_at = now() where id = p_id;
  else
    update public.schedule_tasks  set deleted_at = now() where phase_id = p_id and deleted_at is null;
    update public.schedule_phases set deleted_at = now() where id = p_id;
  end if;
end $$;
revoke all on function public.delete_schedule(text, uuid) from public, anon;
grant execute on function public.delete_schedule(text, uuid) to authenticated;

-- ============ 6) Quyền thừa, ràng buộc nhỏ ============
-- Chưa đăng nhập thì không cần đụng bảng nào; đã đăng nhập thì không cần TRUNCATE (lệnh này bỏ qua RLS)
revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke truncate, references, trigger on all tables in schema public from authenticated;
alter default privileges in schema public revoke all on tables from anon;
do $$
declare r record;
begin
  for r in select p.oid::regprocedure as fn from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in ('search_norm', 'search_hit') loop
    execute format('revoke execute on function %s from public, anon', r.fn);
    execute format('grant execute on function %s to authenticated, service_role', r.fn);
  end loop;
end $$;

-- Số lượng thiết bị phải > 0 (áp cho dòng thêm / sửa từ nay; dòng cũ không bị kiểm)
alter table public.equipment add constraint equipment_quantity_positive check (quantity > 0) not valid;

-- Tên gọi thợ: ghi người / giờ sửa như các bảng khác, báo máy khác tự cập nhật
alter table public.worker_aliases add column if not exists deleted_by uuid references auth.users(id);
create trigger worker_aliases_stamp before insert or update on public.worker_aliases for each row execute function public.stamp_row();
alter publication supabase_realtime add table public.worker_aliases;
