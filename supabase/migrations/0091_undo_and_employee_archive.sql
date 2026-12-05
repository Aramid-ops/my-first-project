-- SPEC §77. Ուղղել/չեղարկել սխալ գրառումները և աշխատողի արխիվ
-- 1) Մուտք դրսից / թափոն / դուրս գրում. գրողը (կամ տնօրենը) ուղղում կամ չեղարկում է 48 ժամում
create or replace function _move_editable(p_id bigint) returns place_moves
language plpgsql stable security definer set search_path = public as $$
declare m place_moves;
begin
  select * into m from place_moves where id = p_id and kind in ('manual_in', 'waste', 'writeoff');
  if m.id is null or not can_use_place(m.place_id)
     or not (m.by_user = auth.uid() or is_business_owner((select business_id from shops where id = m.place_id))) then
    raise exception 'Չեք կարող';
  end if;
  if m.created_at < now() - interval '48 hours' then raise exception 'Ուղղել կարելի է միայն 48 ժամվա ընթացքում'; end if;
  return m;
end $$;
revoke execute on function _move_editable(bigint) from public, anon, authenticated;

create or replace function edit_place_move(p_id bigint, p_qty numeric, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare m place_moves := _move_editable(p_id);
begin
  if coalesce(p_qty, 0) <= 0 then raise exception 'Քանակը պետք է լինի 0-ից մեծ'; end if;
  if m.kind <> 'manual_in' and coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  update place_moves set qty = case when m.kind = 'manual_in' then p_qty else -p_qty end,
    note = nullif(trim(p_note), '') where id = p_id;
end $$;

-- ↺ Չեղարկել. ձեռքով գրառումը (48 ժամ) կամ խանութի վերադարձը, քանի դեռ պահեստը չի ընդունել
create or replace function undo_place_move(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m place_moves;
begin
  select * into m from place_moves where id = p_id;
  if m.kind = 'return_out' then
    if not can_use_place(m.place_id) then raise exception 'Չեք կարող'; end if;
    delete from place_moves where id = m.ref and kind = 'return_in' and status = 'pending';
    if not found then raise exception 'Պահեստն արդեն ընդունել է վերադարձը'; end if;
    delete from place_moves where id = p_id;
  else
    perform _move_editable(p_id);
    delete from place_moves where id = p_id;
  end if;
end $$;

-- 2) Ներքին պատվեր. «Տվեցի»-ից հետո ↺ 48 ժամ (պահեստի ելքն ու խանութի մուտքը հետ են գնում, պատվերը նորից «ուղարկված» է)
create or replace function undo_internal_order(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o internal_orders;
begin
  select * into o from internal_orders where id = p_id and status = 'issued';
  if o.id is null or not can_use_place(o.warehouse_id) then raise exception 'Չեք կարող'; end if;
  if o.issued_at < now() - interval '48 hours' then raise exception 'Չեղարկել կարելի է միայն 48 ժամվա ընթացքում'; end if;
  delete from place_moves where order_id = o.id and kind in ('out', 'internal_in');
  update internal_orders set status = 'sent', issued_at = null,
    items = (select jsonb_agg(x - 'issued') from jsonb_array_elements(items) x) where id = p_id;
  perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id), '↺ Պահեստը չեղարկեց «Տվեցի»-ն', 'Քանակները կուղղվեն', jsonb_build_object('shopId', o.shop_id));
end $$;

do $$
declare f text;
begin
  foreach f in array array['edit_place_move(bigint, numeric, text)', 'undo_place_move(bigint)', 'undo_internal_order(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

-- 3) Ֆիրմայի աշխատող՝ արխիվ (ղեկավարը; առանց ղեկավարի ֆիրմայում՝ մենեջերը իր թիմի աշխատողներին/վարորդներին)
alter table archive_items drop constraint if exists archive_items_kind_check;
alter table archive_items add constraint archive_items_kind_check check (kind in ('product', 'link', 'staff', 'warehouse', 'shop', 'employee'));

create or replace function _archive_allowed(p_kind text, p_ref uuid, p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'product' then has_perm('products', (select firm_id from products where id = p_ref))
    when 'link' then is_shop_member(p_shop) and exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = p_ref)
    when 'staff' then is_business_owner((select business_id from business_staff where id = p_ref))
    when 'warehouse' then is_business_owner((select business_id from shops where id = p_ref and is_warehouse))
    when 'shop' then is_business_owner((select business_id from shops where id = p_ref and not is_warehouse))
    when 'employee' then exists (select 1 from employees t join employees me on me.firm_id = t.firm_id and me.user_id = auth.uid() and me.active and not me.pending
      where t.id = p_ref and t.id <> me.id and t.role <> 'admin'
        and (me.role = 'admin' or (me.role = 'manager' and t.role in ('staff', 'driver')
             and not exists (select 1 from employees a where a.firm_id = t.firm_id and a.role = 'admin' and a.active and not a.pending))))
    else false end
$$;
revoke execute on function _archive_allowed(text, uuid, uuid) from public, anon, authenticated;

create or replace function archive_item(p_kind text, p_ref uuid, p_code text, p_shop uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare r archive_items; pr products; em employees; l shop_firm_links; bs business_staff; w shops;
begin
  if not check_my_code(p_code) then raise exception 'Կոդը սխալ է'; end if;
  if not coalesce(_archive_allowed(p_kind, p_ref, p_shop), false) then raise exception 'Թույլտվություն չունեք'; end if;
  if exists (select 1 from archive_items where kind = p_kind and ref_id = p_ref and (p_kind <> 'link' or shop_id = p_shop) and deleted_at is null) then raise exception 'Արդեն արխիվում է'; end if;
  r.kind := p_kind; r.ref_id := p_ref; r.archived_by := auth.uid();
  if p_kind = 'product' then
    select * into pr from products where id = p_ref;
    update products set archived_at = now(), in_stock = false where id = p_ref;
    r.firm_id := pr.firm_id; r.label := pr.name;
  elsif p_kind = 'link' then
    select * into l from shop_firm_links where shop_id = p_shop and firm_id = p_ref;
    update shop_firm_links set archived_at = now(), status = 'paused' where shop_id = p_shop and firm_id = p_ref;
    r.shop_id := l.shop_id; r.label := (select name from firms where id = l.firm_id);
    perform push_to_users(array(select user_id from employees where firm_id = l.firm_id and active and user_id is not null and (role = 'admin' or id = l.manager_id)),
      '👋 Խանութը հեռացավ', (select name from shops where id = l.shop_id), '{}'::jsonb);
  elsif p_kind = 'employee' then
    select * into em from employees where id = p_ref;
    update employees set active = false where id = p_ref;
    r.firm_id := em.firm_id; r.label := '👤 ' || em.name;
    if em.user_id is not null then perform push_to_users(array[em.user_id], '👋 Դուք հեռացվեցիք թիմից', (select name from firms where id = em.firm_id), '{}'::jsonb); end if;
  elsif p_kind = 'staff' then
    select * into bs from business_staff where id = p_ref;
    update business_staff set archived_at = now() where id = p_ref;
    perform _worker_membership(bs, false);
    r.business_id := bs.business_id;
    r.label := coalesce(bs.name, '') || ' · ' || _staff_label(bs);
  else
    select * into w from shops where id = p_ref;
    if p_kind = 'shop' then
      if not exists (select 1 from shops where business_id = w.business_id and id <> w.id and not is_warehouse and archived_at is null) then
        raise exception 'Սա ձեր միակ խանութն է. արխիվացնել չի կարելի';
      end if;
      if exists (select 1 from orders where shop_id = w.id and status::text in ('sent', 'accepted', 'preparing', 'on_the_way'))
         or exists (select 1 from internal_orders where (shop_id = w.id or warehouse_id = w.id) and status = 'sent') then
        raise exception 'Խանութն ունի բաց պատվերներ. նախ ավարտեք կամ չեղարկեք դրանք';
      end if;
    end if;
    update shops set archived_at = now(), listed = false where id = p_ref;
    r.business_id := w.business_id; r.label := case when w.is_warehouse then '📦 ' else '🏪 ' end || w.name;
  end if;
  insert into archive_items (kind, ref_id, firm_id, shop_id, business_id, label, archived_by)
    values (r.kind, r.ref_id, r.firm_id, r.shop_id, r.business_id, r.label, r.archived_by) returning id into r.id;
  return r.id;
end $$;

create or replace function restore_item(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a archive_items; bs business_staff;
begin
  select * into a from archive_items where id = p_id and deleted_at is null;
  if a.id is null then raise exception 'Չի գտնվել'; end if;
  if not coalesce(_archive_allowed(a.kind, a.ref_id, a.shop_id), false) then raise exception 'Թույլտվություն չունեք'; end if;
  if a.kind = 'product' then update products set archived_at = null where id = a.ref_id;
  elsif a.kind = 'link' then update shop_firm_links set archived_at = null, status = 'active' where shop_id = a.shop_id and firm_id = a.ref_id;
  elsif a.kind = 'employee' then update employees set active = true where id = a.ref_id;
  elsif a.kind = 'staff' then
    update business_staff set archived_at = null where id = a.ref_id returning * into bs;
    perform _worker_membership(bs, true);
  else update shops set archived_at = null where id = a.ref_id;
  end if;
  delete from archive_items where id = p_id;
end $$;
