-- SPEC §76. «Իմ բիզնեսը»՝ ցանցի կառավարում.
-- 1. Ճյուղի աշխատող (business_staff.role = 'worker' + place_id). ընդունելիս դառնում է այդ ճյուղի անդամ, տեսնում է միայն այն
-- 2. Խանութի արխիվացում (ինչպես պահեստը). վերջին խանութը և բաց պատվերով խանութը՝ ոչ
-- 3. Տնօրենի ամփոփում. բոլոր ճյուղերի պատվերները (ով, ինչ, որտեղից)

-- ───────────── 1. Ճյուղի աշխատող ─────────────
alter table business_staff add column if not exists place_id uuid references shops(id) on delete cascade;
alter table business_staff drop constraint if exists business_staff_role_check;
alter table business_staff add constraint business_staff_role_check check (role in ('accountant', 'storekeeper', 'worker'));
alter table business_staff drop constraint if exists business_staff_worker_place;
alter table business_staff add constraint business_staff_worker_place check ((role = 'worker') = (place_id is not null));
drop index if exists business_staff_once;
create unique index if not exists business_staff_once on business_staff (business_id, role, user_id, coalesce(place_id, '00000000-0000-0000-0000-000000000000'::uuid)) where user_id is not null;

drop function if exists business_invite(uuid, text);
create or replace function business_invite(p_business uuid, p_role text, p_place uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_business_owner(p_business) then raise exception 'Միայն տնօրենը'; end if;
  if p_role not in ('accountant', 'storekeeper', 'worker') then raise exception 'Սխալ դեր'; end if;
  if p_role = 'worker' and not exists (select 1 from shops where id = p_place and business_id = p_business and archived_at is null) then raise exception 'Ընտրեք ճյուղը'; end if;
  if p_role <> 'worker' then p_place := null; end if;
  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from employees where invite_code = c) and not exists (select 1 from business_staff where invite_code = c);
  end loop;
  delete from business_staff where business_id = p_business and role = p_role and user_id is null and place_id is not distinct from p_place;
  insert into business_staff (business_id, role, place_id, invite_code, invite_expires_at) values (p_business, p_role, p_place, c, now() + interval '48 hours');
  return c;
end $$;
revoke execute on function business_invite(uuid, text, uuid) from public, anon;
grant execute on function business_invite(uuid, text, uuid) to authenticated;

create or replace function _staff_label(bs business_staff) returns text
language sql stable security definer set search_path = public as $$
  select case bs.role when 'accountant' then 'հաշվետար' when 'storekeeper' then 'պահեստապետ'
    else 'աշխատող · ' || coalesce((select name from shops where id = bs.place_id), '') end
$$;
revoke execute on function _staff_label(business_staff) from public, anon, authenticated;

-- աշխատողը՝ ճյուղի անդամ (տնօրենին չի դիպչում)
create or replace function _worker_membership(bs business_staff, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if bs.role <> 'worker' or bs.user_id is null or bs.place_id is null then return; end if;
  if p_on then
    insert into shop_members (shop_id, user_id) values (bs.place_id, bs.user_id) on conflict do nothing;
  elsif bs.user_id <> (select owner from businesses where id = bs.business_id) then
    delete from shop_members where shop_id = bs.place_id and user_id = bs.user_id;
  end if;
end $$;
revoke execute on function _worker_membership(business_staff, boolean) from public, anon, authenticated;

create or replace function accept_invite(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  e employees;
  bs business_staff;
  fname text;
begin
  if auth.uid() is null then raise exception 'Մուտք գործեք'; end if;
  select * into bs from business_staff where invite_code = trim(p_code) and user_id is null;
  if bs.id is not null then
    if bs.invite_expires_at < now() then raise exception 'Հրավերի ժամկետը (48 ժամ) անցել է. խնդրեք նորը'; end if;
    if exists (select 1 from business_staff where business_id = bs.business_id and role = bs.role and user_id = auth.uid()
               and place_id is not distinct from bs.place_id and archived_at is null) then
      raise exception 'Դուք արդեն այս բիզնեսում եք';
    end if;
    update business_staff set user_id = auth.uid(), invite_code = null, invite_expires_at = null,
      name = coalesce((select name from freelancers where user_id = auth.uid()), (select name from employees where user_id = auth.uid() limit 1),
                      (select name from driver_profiles where user_id = auth.uid()), (select code from user_codes where user_id = auth.uid()))
      where id = bs.id returning * into bs;
    perform _worker_membership(bs, true);
    perform push_to_users(array(select owner from businesses where id = bs.business_id),
      '🏢 ' || case bs.role when 'accountant' then 'Հաշվետարը' when 'storekeeper' then 'Պահեստապետը' else 'Աշխատողը' end || ' միացավ',
      coalesce(bs.name, '') || case when bs.role = 'worker' then ' · ' || coalesce((select name from shops where id = bs.place_id), '') else '' end, '{}'::jsonb);
    return (select name from businesses where id = bs.business_id);
  end if;
  if exists (select 1 from employees where user_id = auth.uid() and active) then
    raise exception 'Դուք արդեն ֆիրմայի աշխատող եք';
  end if;
  select * into e from employees where invite_code = trim(p_code) and user_id is null;
  if e.id is null then raise exception 'Կոդը սխալ է կամ արդեն օգտագործված'; end if;
  if e.invite_expires_at is not null and e.invite_expires_at < now() then raise exception 'Հրավերի ժամկետը (48 ժամ) անցել է. խնդրեք նորը'; end if;
  -- §55. նախկին աշխատողը վերադառնում է նույն ֆիրմա՝ իր հին գրառմամբ
  if exists (select 1 from employees where firm_id = e.firm_id and former_user_id = auth.uid() and user_id is null) then
    delete from employees where id = e.id;
    update employees set user_id = auth.uid(), active = true, left_at = null, former_user_id = null,
      role = e.role, department = coalesce(e.department, department), phone = coalesce(e.phone, phone)
      where id = (select id from employees where firm_id = e.firm_id and former_user_id = auth.uid() and user_id is null order by left_at desc limit 1)
      returning * into e;
  else
  update employees set user_id = auth.uid(), invite_code = null, invite_expires_at = null,
    name = coalesce((select name from driver_profiles where user_id = auth.uid()), (select name from freelancers where user_id = auth.uid()), name),
    phone = coalesce(phone, (select phone from driver_profiles where user_id = auth.uid()), (select phone from freelancers where user_id = auth.uid()))
    where id = e.id;
  end if;
  delete from freelancers where user_id = auth.uid();
  delete from employees where user_id = auth.uid() and pending;
  select name into fname from firms where id = e.firm_id;
  return fname;
end $$;
grant execute on function accept_invite(text) to authenticated;

create or replace function business_remove_staff(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare bs business_staff;
begin
  select * into bs from business_staff where id = p_id;
  if bs.id is null or not (is_business_owner(bs.business_id) or bs.user_id = auth.uid()) then raise exception 'Չեք կարող'; end if;
  perform _worker_membership(bs, false);
  delete from business_staff where id = p_id;
end $$;

-- ───────────── 2. Արխիվ՝ նաև խանութ և ճյուղի աշխատող ─────────────
alter table archive_items drop constraint if exists archive_items_kind_check;
alter table archive_items add constraint archive_items_kind_check check (kind in ('product', 'link', 'staff', 'warehouse', 'shop'));

create or replace function _archive_allowed(p_kind text, p_ref uuid, p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'product' then has_perm('products', (select firm_id from products where id = p_ref))
    when 'link' then is_shop_member(p_shop) and exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = p_ref)
    when 'staff' then is_business_owner((select business_id from business_staff where id = p_ref))
    when 'warehouse' then is_business_owner((select business_id from shops where id = p_ref and is_warehouse))
    when 'shop' then is_business_owner((select business_id from shops where id = p_ref and not is_warehouse))
    else false end
$$;
revoke execute on function _archive_allowed(text, uuid, uuid) from public, anon, authenticated;

create or replace function archive_item(p_kind text, p_ref uuid, p_code text, p_shop uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare r archive_items; pr products; l shop_firm_links; bs business_staff; w shops;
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
  elsif a.kind = 'staff' then
    update business_staff set archived_at = null where id = a.ref_id returning * into bs;
    perform _worker_membership(bs, true);
  elsif a.kind = 'shop' then update shops set archived_at = null, listed = true where id = a.ref_id;
  else update shops set archived_at = null where id = a.ref_id;
  end if;
  delete from archive_items where id = p_id;
end $$;

create or replace function _purge_item(a archive_items) returns void
language plpgsql security definer set search_path = public as $$
begin
  if a.kind = 'product' then update products set deleted_at = now() where id = a.ref_id;
  elsif a.kind = 'staff' then delete from business_staff where id = a.ref_id;
  elsif a.kind in ('warehouse', 'shop') then
    begin delete from shops where id = a.ref_id;
    exception when foreign_key_violation then null;   -- պատմություն ունի (պատվերներ)՝ մնում է թաքցված
    end;
  end if;
  update archive_items set deleted_at = now() where id = a.id;
end $$;
revoke execute on function _purge_item(archive_items) from public, anon, authenticated;

-- ───────────── my_businesses. աշխատողը տեսնում է միայն իր ճյուղերը, անձնակազմը՝ միայն տնօրենը/հաշվետարը ─────────────
create or replace function my_businesses() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'role', business_role(b.id),
    'places', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'address', s.address, 'warehouse', s.is_warehouse,
        'member', exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid()))) order by s.is_warehouse, s.created_at)
      from shops s where s.business_id = b.id and s.archived_at is null
        and (business_role(b.id) <> 'member' or exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid())))), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'role', x.role, 'place_id', x.place_id, 'name', x.name, 'user_id', x.user_id,
        'code', case when is_business_owner(b.id) then x.invite_code end,
        'expires', x.invite_expires_at, 'person_code', (select code from user_codes where user_id = x.user_id)))
      from business_staff x where x.business_id = b.id and x.archived_at is null and (x.user_id is not null or x.invite_expires_at > now())
        and business_role(b.id) in ('owner', 'accountant')), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'shop', s.name, 'code', s.code))
      from business_requests r join shops s on s.id = r.shop_id where r.business_id = b.id and r.status = 'pending' and is_business_owner(b.id)), '[]'))), '[]')
  from businesses b where business_role(b.id) is not null
$$;

-- ───────────── 3. Տնօրենի ամփոփում ─────────────
create or replace function business_overview(p_business uuid, p_days int default 30)
returns table (order_id uuid, created_at timestamptz, place_id uuid, place text, warehouse boolean, firm text, who text, status text, amount numeric, items int)
language sql stable security definer set search_path = public as $$
  select o.id, o.created_at, s.id, s.name, s.is_warehouse, f.name,
    (select e.actor_name from order_events e where e.order_id = o.id order by e.at limit 1),
    o.status::text,
    coalesce((select sum(coalesce(i.final_price, i.price) * coalesce(i.actual_qty, i.sent_qty, i.qty)) from order_items i where i.order_id = o.id and i.replacement_of is null), 0),
    (select count(*)::int from order_items i where i.order_id = o.id)
  from orders o join shops s on s.id = o.shop_id join firms f on f.id = o.firm_id
  where s.business_id = p_business and business_role(p_business) in ('owner', 'accountant')
    and o.created_at > now() - make_interval(days => least(greatest(p_days, 1), 366))
  order by o.created_at desc
  limit 500
$$;
revoke execute on function business_overview(uuid, int) from public, anon;
grant execute on function business_overview(uuid, int) to authenticated;
