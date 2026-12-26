-- GĐ100 (26/12/2026, anh chốt): khóa nốt 2 chỗ người không có quyền Thu tiền (Quản lý) còn biết được tiền khách đã trả.
-- 1) Tệp quyết toán cũ trong Hồ sơ. 2) Số "khách đã ứng" trong bảng quyết toán do người khác lập từ phiếu thu.

-- ============ 1) Hồ sơ: tệp loại Quyết toán ============
-- Đọc tệp trong kho documents = đọc được dòng hồ sơ giữ tệp đó, nên chặn ở đây là chặn luôn tệp.
drop policy project_files_select on public.project_files;
create policy project_files_select on public.project_files for select to authenticated using (
  company_id = (select public.current_company_id()) and (select public.has_any_permission('{revenue,settlements}'::text[], 'view'))
  and (kind <> 'settlement' or (select public.has_permission('receipts', 'view')))
  and ((select public.sees_all_projects()) or project_id in (select public.my_project_ids())));

-- ============ 2) Bảng quyết toán: cột advance_amount ============
-- Không ai đọc thẳng cột này nữa; app đọc qua settlement_doc_advances() (null = đang ẩn với người gọi).
do $$
declare cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols from information_schema.columns
   where table_schema = 'public' and table_name = 'settlement_docs' and column_name <> 'advance_amount';
  revoke select on public.settlement_docs from authenticated;
  execute format('grant select (%s) on public.settlement_docs to authenticated', cols);
end $$;
comment on column public.settlement_docs.advance_amount is 'Khách đã ứng. authenticated KHÔNG đọc thẳng được, dùng settlement_doc_advances(). Thêm cột mới vào bảng này thì nhớ grant select cột đó.';

create or replace function public.settlement_doc_advances(p_id uuid default null)
returns table (id uuid, amount bigint)
language sql stable security definer set search_path = '' as $$
  select d.id, case when (select public.has_permission('receipts', 'view')) or d.header ->> 'advanceFrom' = 'hand' then d.advance_amount::bigint end
  from public.settlement_docs d
  where d.company_id = (select public.current_company_id()) and d.deleted_at is null and (p_id is null or d.id = p_id)
    and (select public.has_permission('settlements', 'view'))
    and ((select public.sees_all_projects()) or d.project_id in (select public.my_project_ids()))
$$;
revoke all on function public.settlement_doc_advances(uuid) from public, anon;
grant execute on function public.settlement_doc_advances(uuid) to authenticated, service_role;

-- Người không có quyền Thu tiền lưu bảng: chỉ nhận số họ TỰ GÕ (header.advanceHand); chưa gõ thì giữ nguyên số đang có.
-- Không tin cờ advanceFrom = 'hand' suông: đổi cờ mà không gõ số thì không lòi được số thật.
create or replace function public.guard_doc_advance() returns trigger
language plpgsql security definer set search_path = '' as $$
declare typed text := new.header ->> 'advanceHand';
begin
  if auth.uid() is not null and not public.has_permission('receipts', 'view') then
    if new.header ->> 'advanceFrom' = 'hand' then
      if typed ~ '^\d{1,15}$' then new.advance_amount := typed::bigint;
      elsif tg_op = 'INSERT' or old.header ->> 'advanceFrom' is distinct from 'hand' then new.advance_amount := 0;
      else new.advance_amount := old.advance_amount; end if;
    elsif tg_op = 'INSERT' then
      new.advance_amount := 0;
      new.header := new.header || '{"advanceFrom": "hand"}';
    else
      new.advance_amount := old.advance_amount;
      new.header := (new.header - 'advanceFrom') || case when old.header ? 'advanceFrom' then jsonb_build_object('advanceFrom', old.header -> 'advanceFrom') else '{}'::jsonb end;
    end if;
  end if;
  new.header := new.header - 'advanceHand';
  return new;
end $$;
revoke all on function public.guard_doc_advance() from public, anon, authenticated;
create trigger settlement_docs_advance before insert or update on public.settlement_docs for each row execute function public.guard_doc_advance();

-- ============ 3) Quản lý lập được bảng quyết toán ============
-- Kho online đang để Quản lý = Ẩn ở mục Quyết toán: mở mức Nhập (thêm, sửa bảng của mình). Đang cao hơn thì giữ nguyên.
insert into public.role_permissions (role_id, module, level, company_id)
select r.id, 'settlements', 'add', r.company_id from public.roles r where r.id = '00000000-0000-0000-0000-0000000000a3'
on conflict (role_id, module) do update set level = 'add' where public.role_permissions.level in ('none', 'view');
