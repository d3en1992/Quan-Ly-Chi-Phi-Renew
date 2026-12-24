-- GĐ99 (25/12/2026): VÁ LỖI MẤT / SAI DỮ LIỆU sau đợt quét bug 24/12/2026.
-- 1) Sao lưu / khôi phục đủ bảng: cửa hàng, việc bản vẽ, tên gọi thợ, vân tay ảnh (trước đây có cửa hàng nối NCC là khôi phục báo lỗi).
-- 2) Thiết bị chuyển hết / gộp dòng: dòng cũ không hiện ở Thùng rác nữa (khôi phục là số lượng tăng đôi).
-- 3) save_expenses: hóa đơn + dòng vật tư lưu trong MỘT giao dịch.
-- 4) delete_project: kiểm dữ liệu còn gắn ngay trong kho, không cho xóa CÔNG TY.
-- 5) Mẫu tiến độ có trong Thùng rác.
-- 6) replace_payment_allocations: chặn tài khoản không xem đủ dữ liệu, chặn số chia vô lý.

-- ============ 1) Sao lưu / khôi phục ============
create or replace function public._backup_tables() returns text[]
language sql immutable as $$
  select array[
    'customers', 'employees', 'workers', 'subcontractors', 'suppliers', 'catalog_items', 'contact_private', 'projects',
    'profile_projects', 'expenses', 'expense_lines', 'timesheet_weeks', 'timesheet_lines', 'wage_advances', 'main_contracts',
    'subcontracts', 'settlements', 'receipts', 'payable_closures', 'payments', 'payment_allocations', 'equipment',
    'cost_allocations', 'schedule_templates', 'schedule_plans', 'schedule_phases', 'schedule_tasks', 'schedule_notes', 'settlement_docs', 'project_files',
    'shops', 'drawing_jobs', 'worker_aliases', 'image_fingerprints'
  ]
$$;
revoke execute on function public._backup_tables() from public, anon, authenticated;

create or replace function public.admin_wipe_business_data(target_company uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.image_fingerprints  where company_id = target_company;
  delete from public.worker_aliases      where company_id = target_company;
  delete from public.drawing_jobs        where company_id = target_company;
  delete from public.shops               where company_id = target_company;
  delete from public.settlement_docs     where company_id = target_company;
  delete from public.project_files       where company_id = target_company;
  delete from public.schedule_notes      where company_id = target_company;
  delete from public.schedule_tasks      where company_id = target_company;
  delete from public.schedule_phases     where company_id = target_company;
  delete from public.schedule_plans      where company_id = target_company;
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

-- Khôi phục trong MỘT giao dịch (lỗi giữa chừng thì quay về như cũ).
-- • Bản sao lưu CŨ chưa có 4 bảng thêm sau: giữ dữ liệu hiện tại của 4 bảng đó, không xóa mất.
-- • Chỉ chèn các cột có trong bản sao lưu: cột thêm sau này lấy giá trị mặc định.
create or replace function public.restore_backup(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  co uuid := public.current_company_id();
  t text;
  rows jsonb;
  cols text;
  n int;
  tabs jsonb;
  report jsonb := '{}'::jsonb;
begin
  if not public.is_admin() then raise exception 'Chỉ Admin được khôi phục' using errcode = '42501'; end if;
  if p_data is null or p_data ->> 'app' is distinct from 'qlcp' or (p_data ->> 'version')::int is distinct from 1 or jsonb_typeof(p_data -> 'tables') is distinct from 'object' then
    raise exception 'File không phải bản sao lưu của app này';
  end if;
  if (p_data ->> 'company_id')::uuid is distinct from co then
    raise exception 'Bản sao lưu thuộc công ty khác';
  end if;
  tabs := p_data -> 'tables';
  foreach t in array public._backup_tables() loop
    if exists (select 1 from jsonb_array_elements(coalesce(tabs -> t, '[]'::jsonb)) r where (r ->> 'company_id')::uuid is distinct from co) then
      raise exception 'Bản sao lưu có dòng thuộc công ty khác (bảng %)', t;
    end if;
  end loop;
  foreach t in array array['shops', 'drawing_jobs', 'worker_aliases', 'image_fingerprints'] loop
    if not tabs ? t then
      execute format('select coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x where company_id = $1', t) into rows using co;
      tabs := tabs || jsonb_build_object(t, rows);
    end if;
  end loop;

  perform public.create_backup('before_restore', 'Tự lưu trước khi khôi phục');
  perform set_config('app.restoring', '1', true);
  perform public.admin_wipe_business_data(co);
  foreach t in array public._backup_tables() loop
    rows := coalesce(tabs -> t, '[]'::jsonb);
    -- Dòng trỏ tới thứ không còn: bỏ phần nối (hoặc bỏ dòng nếu dòng chỉ có nghĩa khi còn nối)
    if t = 'profile_projects' then
      select coalesce(jsonb_agg(r), '[]'::jsonb) into rows from jsonb_array_elements(rows) r
       where exists (select 1 from public.profiles p where p.id = (r ->> 'profile_id')::uuid);
    elsif t = 'worker_aliases' then
      select coalesce(jsonb_agg(r), '[]'::jsonb) into rows from jsonb_array_elements(rows) r
       where exists (select 1 from public.workers w where w.id = (r ->> 'worker_id')::uuid);
    elsif t = 'employees' then
      select coalesce(jsonb_agg(case when r ->> 'profile_id' is null or exists (select 1 from public.profiles p where p.id = (r ->> 'profile_id')::uuid)
                                     then r else r || '{"profile_id": null}' end), '[]'::jsonb) into rows from jsonb_array_elements(rows) r;
    elsif t = 'schedule_tasks' then
      select coalesce(jsonb_agg(case when r ->> 'assignee_id' is null or exists (select 1 from public.profiles p where p.id = (r ->> 'assignee_id')::uuid)
                                     then r else r || '{"assignee_id": null}' end), '[]'::jsonb) into rows from jsonb_array_elements(rows) r;
    elsif t = 'shops' then
      select coalesce(jsonb_agg(case when r ->> 'supplier_id' is null or exists (select 1 from public.suppliers s where s.id = (r ->> 'supplier_id')::uuid)
                                     then r else r || '{"supplier_id": null}' end), '[]'::jsonb) into rows from jsonb_array_elements(rows) r;
    elsif t = 'drawing_jobs' then
      select coalesce(jsonb_agg(case when r ->> 'project_id' is null or exists (select 1 from public.projects p where p.id = (r ->> 'project_id')::uuid)
                                     then r else r || '{"project_id": null}' end), '[]'::jsonb) into rows from jsonb_array_elements(rows) r;
    end if;
    n := 0;
    if jsonb_array_length(rows) > 0 then
      select string_agg(quote_ident(c.column_name), ', ' order by c.ordinal_position) into cols
        from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = t and c.is_generated = 'NEVER' and (rows -> 0) ? c.column_name;
      execute format('insert into public.%I (%s) select %s from jsonb_populate_recordset(null::public.%I, $1)', t, cols, cols, t) using rows;
      get diagnostics n = row_count;
    end if;
    report := report || jsonb_build_object(t, n);
  end loop;
  perform set_config('app.restoring', '0', true);
  return report;
end $$;
revoke execute on function public.restore_backup(jsonb) from public, anon;
grant execute on function public.restore_backup(jsonb) to authenticated, service_role;

-- ============ 2) Thiết bị: dòng đã dồn sang dòng khác ============
alter table public.equipment add column if not exists merged_into uuid;
comment on column public.equipment.merged_into is 'Số lượng đã dồn sang dòng này (chuyển hết / gộp khi sửa) → không phải bị xóa, không khôi phục được';
-- Dòng cũ: chuyển / gộp ghi deleted_at của dòng cũ TRÙNG TỪNG MICRO GIÂY với lúc tạo / cập nhật dòng nhận (cùng giao dịch)
update public.equipment o set merged_into = (
    select x.id from public.equipment x
    where x.id <> o.id and x.company_id = o.company_id and x.name_id = o.name_id and x.deleted_at is distinct from o.deleted_at
      and (x.created_at = o.deleted_at or x.updated_at = o.deleted_at) order by x.created_at limit 1)
where o.deleted_at is not null and o.merged_into is null;

create or replace function public.transfer_equipment(
  p_id uuid, p_location text, p_project_id uuid, p_qty numeric, p_condition text, p_date date, p_note text
) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  s public.equipment%rowtype;
  t_id uuid;
begin
  select * into s from public.equipment where id = p_id and deleted_at is null for update;
  if not found then raise exception 'Không tìm thấy thiết bị (có thể đã bị xóa)' using errcode = 'P0002'; end if;
  if p_location not in ('project', 'warehouse', 'scaffold') or (p_location = 'project') <> (p_project_id is not null) then
    raise exception 'Chọn nơi chuyển đến' using errcode = '22023';
  end if;
  if coalesce(p_qty, 0) <= 0 or p_qty > s.quantity then raise exception 'Số lượng chuyển phải từ 1 đến %', s.quantity using errcode = '22023'; end if;
  if p_location = s.location and p_project_id is not distinct from s.project_id
     and coalesce(p_condition, s.condition) = s.condition and public._equipment_note_key(p_note) = public._equipment_note_key(s.note) then
    raise exception 'Nơi chuyển đến trùng nơi đang đứng' using errcode = '22023';
  end if;
  t_id := public._equipment_put(s.name_id, p_location, p_project_id, p_qty, coalesce(p_condition, s.condition), coalesce(p_date, current_date), p_note, p_id);
  if p_qty = s.quantity then
    update public.equipment set deleted_at = now(), merged_into = t_id where id = p_id;
  else
    update public.equipment set quantity = quantity - p_qty where id = p_id;
  end if;
  if not found then raise exception 'Bạn không có quyền sửa dòng thiết bị này' using errcode = '42501'; end if;
  return t_id;
end $$;

create or replace function public.edit_equipment(p_id uuid, p_quantity numeric, p_condition text, p_note text)
returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  s public.equipment%rowtype;
  twin uuid;
  n text := nullif(btrim(regexp_replace(coalesce(p_note, ''), '\s+', ' ', 'g')), '');
begin
  select * into s from public.equipment where id = p_id and deleted_at is null for update;
  if not found then raise exception 'Không tìm thấy thiết bị (có thể đã bị xóa)' using errcode = 'P0002'; end if;
  if coalesce(p_quantity, 0) <= 0 then raise exception 'Số lượng phải lớn hơn 0 — muốn bỏ thiết bị thì dùng nút xóa' using errcode = '22023'; end if;
  if p_condition not in ('working', 'needs_maintenance', 'needs_repair') then raise exception 'Tình trạng không hợp lệ' using errcode = '22023'; end if;
  select id into twin from public.equipment
  where deleted_at is null and id <> p_id and name_id = s.name_id and location = s.location and project_id is not distinct from s.project_id
    and condition = p_condition and public._equipment_note_key(note) = public._equipment_note_key(n)
  order by created_at limit 1;
  if twin is not null then
    update public.equipment set quantity = quantity + p_quantity where id = twin and deleted_at is null;
    if not found then raise exception 'Không gộp được vào dòng trùng (dòng do người khác nhập)' using errcode = '42501'; end if;
    update public.equipment set deleted_at = now(), merged_into = twin where id = p_id;
    if not found then raise exception 'Bạn không có quyền sửa dòng thiết bị này' using errcode = '42501'; end if;
    return twin;
  end if;
  update public.equipment set quantity = p_quantity, condition = p_condition, note = n where id = p_id;
  if not found then raise exception 'Bạn không có quyền sửa dòng thiết bị này' using errcode = '42501'; end if;
  return p_id;
end $$;

-- Chặn khôi phục dòng đã dồn, kể cả khi gọi thẳng hoặc màn Thùng rác chưa tải lại
create or replace function public.guard_equipment_restore() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.deleted_at is not null and new.deleted_at is null and old.merged_into is not null
     and coalesce(current_setting('app.restoring', true), '') <> '1' then
    raise exception 'Thiết bị này đã chuyển đi hoặc gộp vào dòng khác, không phải bị xóa nên không khôi phục được' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger equipment_guard_restore before update on public.equipment for each row execute function public.guard_equipment_restore();
revoke all on function public.guard_equipment_restore() from public, anon;

-- ============ 3) Lưu hóa đơn + dòng vật tư ============
-- p_items: [{ id, is_new, row: {project_id, date, …}, lines: [...] | null }]; lines = null → không đụng dòng vật tư đang có.
-- Chạy bằng quyền người gọi (RLS như lưu từng bảng). Một dòng lỗi thì không dòng nào được lưu.
create or replace function public.save_expenses(p_items jsonb) returns int
language plpgsql security invoker set search_path = '' as $$
declare
  it jsonb;
  r  jsonb;
  e_id uuid;
  n  int := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' then raise exception 'Không có hóa đơn để lưu' using errcode = '22023'; end if;
  for it in select * from jsonb_array_elements(p_items) loop
    e_id := (it ->> 'id')::uuid;
    r := it -> 'row';
    if (it ->> 'is_new')::boolean then
      insert into public.expenses (id, project_id, date, expense_type_id, supplier_id, buyer_id, paid_at_purchase, description, amount, source, receipt_image_path)
      values (e_id, (r ->> 'project_id')::uuid, (r ->> 'date')::date, (r ->> 'expense_type_id')::uuid, (r ->> 'supplier_id')::uuid, (r ->> 'buyer_id')::uuid,
              (r ->> 'paid_at_purchase')::boolean, r ->> 'description', (r ->> 'amount')::bigint, r ->> 'source', r ->> 'receipt_image_path');
    else
      update public.expenses set
        project_id = (r ->> 'project_id')::uuid, date = (r ->> 'date')::date, expense_type_id = (r ->> 'expense_type_id')::uuid,
        supplier_id = (r ->> 'supplier_id')::uuid, buyer_id = (r ->> 'buyer_id')::uuid, paid_at_purchase = (r ->> 'paid_at_purchase')::boolean,
        description = r ->> 'description', amount = (r ->> 'amount')::bigint, source = r ->> 'source',
        receipt_image_path = case when r ? 'receipt_image_path' then r ->> 'receipt_image_path' else receipt_image_path end
      where id = e_id and deleted_at is null;
      if not found then
        raise exception 'Không sửa được: hóa đơn do người khác nhập (cần quyền "Sửa / xóa dòng người khác nhập") hoặc đã bị xóa.' using errcode = '42501';
      end if;
    end if;
    if jsonb_typeof(it -> 'lines') = 'array' then
      if not (it ->> 'is_new')::boolean then
        update public.expense_lines set deleted_at = now() where expense_id = e_id and deleted_at is null;
        -- Dòng do người khác nhập bị RLS bỏ qua → dừng, đừng để hóa đơn có cả dòng cũ lẫn mới
        if exists (select 1 from public.expense_lines where expense_id = e_id and deleted_at is null) then
          raise exception 'Không sửa được: hóa đơn có dòng vật tư do người khác nhập (cần quyền "Sửa / xóa dòng người khác nhập").' using errcode = '42501';
        end if;
      end if;
      insert into public.expense_lines (expense_id, position, name, unit, quantity, unit_price, discount, amount)
      select e_id, l.position, l.name, l.unit, l.quantity, l.unit_price, l.discount, l.amount
      from jsonb_to_recordset(it -> 'lines') as l(position int, name text, unit text, quantity numeric, unit_price numeric, discount text, amount bigint);
    end if;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.save_expenses(jsonb) from public, anon;
grant execute on function public.save_expenses(jsonb) to authenticated;

-- ============ 4) Xóa công trình ============
create or replace function public.delete_project(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  p public.projects%rowtype;
  t text;
  used boolean;
  names jsonb := '{"expenses":"hóa đơn","timesheet_weeks":"chấm công","wage_advances":"ứng lương","payments":"phiếu chi","equipment":"thiết bị","receipts":"phiếu thu","main_contracts":"hợp đồng chính","subcontracts":"hợp đồng thầu phụ","settlements":"quyết toán","settlement_docs":"bảng quyết toán","project_files":"hồ sơ","drawing_jobs":"việc bản vẽ"}';
  still text[] := '{}';
begin
  select * into p from public.projects where id = p_id and company_id = public.current_company_id() and deleted_at is null for update;
  if not found or not (public.sees_all_projects() or p_id in (select public.my_project_ids())) then
    raise exception 'Không tìm thấy công trình (có thể đã bị xóa)' using errcode = 'P0002';
  end if;
  if not public.can_edit_row('{projects}'::text[], p.created_by) then
    raise exception 'Bạn không có quyền xóa công trình này' using errcode = '42501';
  end if;
  if p.is_company_overhead then raise exception 'CÔNG TY là nơi ghi chi phí chung, không xóa được' using errcode = '22023'; end if;
  for t in select jsonb_object_keys(names) loop
    execute format('select exists (select 1 from public.%I where project_id = $1 and deleted_at is null)', t) into used using p_id;
    if used then still := still || (names ->> t); end if;
  end loop;
  -- Phiếu trả NCC theo cục: phiếu không ghi công trình nhưng có phần chia vào công trình này
  if not ('phiếu chi' = any (still)) and exists (
    select 1 from public.payment_allocations a join public.payments y on y.id = a.payment_id where a.project_id = p_id and y.deleted_at is null) then
    still := still || 'phiếu chi'::text;
  end if;
  if cardinality(still) > 0 then
    raise exception 'Công trình còn dữ liệu: %. Xóa các dữ liệu đó trước!', array_to_string(still, ', ') using errcode = '23503';
  end if;
  update public.projects set deleted_at = now() where id = p_id;
end $$;
revoke all on function public.delete_project(uuid) from public, anon;
grant execute on function public.delete_project(uuid) to authenticated;

-- ============ 5) Thùng rác: thêm mẫu tiến độ ============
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
    when 'schedule_templates' then '{schedule,catalog}'
    when 'shops' then '{contacts}'
    when 'settlement_docs' then '{settlements}'
    when 'project_files' then '{revenue}'
    else null end
$$;

-- ============ 6) Chia tiền trả NCC ============
-- Công thức chia vẫn ở app (src/lib/calc/payables.ts). App chỉ chia đúng khi đọc được MỌI hóa đơn nợ + phiếu trả của NCC,
-- nên tài khoản chỉ xem vài công trình (hoặc không xem được hóa đơn / phiếu chi) không được ghi lại cách chia.
create or replace function public.replace_payment_allocations(p_payment_ids uuid[], p_allocs jsonb)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  co  uuid := public.current_company_id();
  n   int;
begin
  if co is null or not public.has_any_permission('{payments,payables,expenses}'::text[], 'add') then
    raise exception 'Bạn không có quyền ghi phiếu chi / hóa đơn' using errcode = '42501';
  end if;
  if not public.sees_all_projects()
     or not public.has_any_permission('{expenses,expense_stats,projects,payables,cost_allocation,profit,dashboard}'::text[], 'view')
     or not public.has_any_permission('{payments,payables,projects,cost_allocation,profit,dashboard}'::text[], 'view') then
    raise exception 'Tài khoản không xem đủ công trình nên không chia được tiền trả nhà cung cấp. Nhờ người xem đủ mọi công trình mở phiếu và lưu lại.' using errcode = '42501';
  end if;
  if p_payment_ids is null or cardinality(p_payment_ids) = 0 then return 0; end if;
  if p_allocs is null or jsonb_typeof(p_allocs) <> 'array' then
    raise exception 'Dữ liệu chia tiền không hợp lệ' using errcode = '22023';
  end if;
  -- Hai người lưu cùng lúc thì lần lượt từng người
  perform pg_advisory_xact_lock(hashtextextended('chia-tien-ncc:' || co::text, 0));

  -- Mọi phiếu phải là phiếu Trả nợ NCC của công ty
  if exists (
    select 1 from unnest(p_payment_ids) as x(id)
    left join public.payments p on p.id = x.id and p.company_id = co and p.kind = 'supplier_payment'
    where p.id is null
  ) then
    raise exception 'Có phiếu chi không hợp lệ' using errcode = '22023';
  end if;

  -- Mỗi dòng chia: thuộc một phiếu còn sống trong danh sách, cùng dấu với phiếu; hóa đơn (nếu có) còn sống, là hóa đơn nợ, cùng NCC, cùng công trình
  if exists (
    select 1
    from jsonb_to_recordset(p_allocs) as a(payment_id uuid, expense_id uuid, project_id uuid, amount bigint)
    left join public.payments p on p.id = a.payment_id and p.deleted_at is null
    left join public.expenses e on e.id = a.expense_id and e.deleted_at is null and not e.paid_at_purchase
    left join public.projects j on j.id = a.project_id and j.company_id = co
    where a.payment_id is null or p.id is null or not (a.payment_id = any (p_payment_ids)) or a.amount is null or j.id is null
       or sign(a.amount) * sign(p.amount) < 0
       or (a.expense_id is not null and (e.id is null or e.company_id <> co
           or e.supplier_id is distinct from p.supplier_id or e.project_id <> a.project_id))
  ) then
    raise exception 'Dòng chia tiền không khớp phiếu chi / hóa đơn' using errcode = '22023';
  end if;

  -- Không chia quá số tiền của phiếu
  if exists (
    select 1
    from (select a.payment_id, sum(a.amount) as s
          from jsonb_to_recordset(p_allocs) as a(payment_id uuid, amount bigint) group by a.payment_id) t
    join public.payments p on p.id = t.payment_id
    where p.amount >= 0 and t.s > p.amount
  ) then
    raise exception 'Chia quá số tiền của phiếu chi' using errcode = '22023';
  end if;

  -- Không chia quá số tiền của hóa đơn (cộng cả phần các phiếu khác đã chia vào)
  if exists (
    select 1
    from (select a.expense_id, sum(a.amount) as s
          from jsonb_to_recordset(p_allocs) as a(expense_id uuid, amount bigint) where a.expense_id is not null group by a.expense_id) t
    join public.expenses e on e.id = t.expense_id
    where e.amount >= 0 and t.s + coalesce((
      select sum(o.amount) from public.payment_allocations o join public.payments op on op.id = o.payment_id and op.deleted_at is null
      where o.expense_id = t.expense_id and not (o.payment_id = any (p_payment_ids))), 0) > e.amount
  ) then
    raise exception 'Chia quá số tiền của hóa đơn (có người vừa lưu phiếu khác). Tải lại rồi lưu lại.' using errcode = '22023';
  end if;

  delete from public.payment_allocations where payment_id = any (p_payment_ids);
  insert into public.payment_allocations (company_id, payment_id, expense_id, project_id, amount, created_by)
  select co, a.payment_id, a.expense_id, a.project_id, a.amount, auth.uid()
  from jsonb_to_recordset(p_allocs) as a(payment_id uuid, expense_id uuid, project_id uuid, amount bigint)
  where a.amount <> 0;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.replace_payment_allocations(uuid[], jsonb) from public, anon;
grant execute on function public.replace_payment_allocations(uuid[], jsonb) to authenticated;
