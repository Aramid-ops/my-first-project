-- SPEC §55 (մաս 2). «🗄 Արխիվ».
-- Ֆիրմա՝ ապրանքը արխիվացնում է իրավունք ունեցողը, ինքնիրեն չի ջնջվում, ջնջում է միայն ղեկավարը՝ 30 օրից հետո։
-- Սեփական (խանութ/բիզնես)՝ մատակարարից հեռանալ, հաշվետար/պահեստապետ, պահեստ. 6 ամիս վերականգնում, հետո՝ ավտոմատ ջնջում։
-- Ամեն արխիվացում/ջնջում՝ մարդու սեփական կոդով (check_my_code, 0059)։

alter table products add column if not exists archived_at timestamptz;
alter table products add column if not exists deleted_at timestamptz;     -- «ջնջված». տողը մնում է պատմության համար, ոչ մի տեղ չի երևում
alter table shops add column if not exists archived_at timestamptz;
alter table business_staff add column if not exists archived_at timestamptz;
alter table shop_firm_links add column if not exists archived_at timestamptz;   -- խանութը հեռացել է մատակարարից

create table if not exists archive_items (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('product', 'link', 'staff', 'warehouse')),
  ref_id uuid not null,
  firm_id uuid references firms(id) on delete cascade,         -- ֆիրմայինը (ապրանք)
  shop_id uuid references shops(id) on delete cascade,         -- խանութինը (մատակարարի կապ)
  business_id uuid references businesses(id) on delete cascade, -- բիզնեսինը (աշխատող, պահեստ)
  label text not null,
  archived_by uuid,
  archived_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index if not exists archive_items_firm_idx on archive_items (firm_id) where deleted_at is null;
create index if not exists archive_items_shop_idx on archive_items (shop_id) where deleted_at is null;
create index if not exists archive_items_business_idx on archive_items (business_id) where deleted_at is null;
create unique index if not exists archive_items_open on archive_items (kind, ref_id) where deleted_at is null and kind <> 'link';
create unique index if not exists archive_items_open_link on archive_items (ref_id, shop_id) where deleted_at is null and kind = 'link';
alter table archive_items enable row level security;
drop policy if exists archive_items_read on archive_items;
create policy archive_items_read on archive_items for select to authenticated using (
  (firm_id is not null and exists (select 1 from employees e where e.user_id = (select auth.uid()) and e.active and e.firm_id = archive_items.firm_id))
  or (shop_id is not null and is_shop_member(shop_id))
  or (business_id is not null and is_business_owner(business_id)));
grant select on archive_items to authenticated;

-- Ով կարող է արխիվացնել / վերականգնել
create or replace function _archive_allowed(p_kind text, p_ref uuid, p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'product' then has_perm('products', (select firm_id from products where id = p_ref))
    when 'link' then is_shop_member(p_shop) and exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = p_ref)   -- p_ref՝ ֆիրման
    when 'staff' then is_business_owner((select business_id from business_staff where id = p_ref))
    when 'warehouse' then is_business_owner((select business_id from shops where id = p_ref and is_warehouse))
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
    r.business_id := bs.business_id;
    r.label := coalesce(bs.name, '') || ' · ' || case bs.role when 'accountant' then 'հաշվետար' else 'պահեստապետ' end;
  else
    select * into w from shops where id = p_ref;
    update shops set archived_at = now(), listed = false where id = p_ref;
    r.business_id := w.business_id; r.label := '📦 ' || w.name;
  end if;
  insert into archive_items (kind, ref_id, firm_id, shop_id, business_id, label, archived_by)
    values (r.kind, r.ref_id, r.firm_id, r.shop_id, r.business_id, r.label, r.archived_by) returning id into r.id;
  return r.id;
end $$;
revoke execute on function archive_item(text, uuid, text, uuid) from public, anon;
grant execute on function archive_item(text, uuid, text, uuid) to authenticated;

create or replace function restore_item(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a archive_items;
begin
  select * into a from archive_items where id = p_id and deleted_at is null;
  if a.id is null then raise exception 'Չի գտնվել'; end if;
  if not coalesce(_archive_allowed(a.kind, a.ref_id, a.shop_id), false) then raise exception 'Թույլտվություն չունեք'; end if;
  if a.kind = 'product' then update products set archived_at = null where id = a.ref_id;   -- «Կա»-ն՝ պահեստի էջից
  elsif a.kind = 'link' then update shop_firm_links set archived_at = null, status = 'active' where shop_id = a.shop_id and firm_id = a.ref_id;
  elsif a.kind = 'staff' then update business_staff set archived_at = null where id = a.ref_id;
  else update shops set archived_at = null where id = a.ref_id;
  end if;
  delete from archive_items where id = p_id;
end $$;
revoke execute on function restore_item(uuid) from public, anon;
grant execute on function restore_item(uuid) to authenticated;

-- Վերջնական ջնջում (ներքին)
create or replace function _purge_item(a archive_items) returns void
language plpgsql security definer set search_path = public as $$
begin
  if a.kind = 'product' then update products set deleted_at = now() where id = a.ref_id;   -- պատվերների պատմության համար տողը մնում է
  elsif a.kind = 'staff' then delete from business_staff where id = a.ref_id;
  elsif a.kind = 'warehouse' then
    begin delete from shops where id = a.ref_id;
    exception when foreign_key_violation then null;   -- պատմություն ունի՝ մնում է թաքցված
    end;
  end if;   -- link՝ ֆիրմայի պատմությունը մնում է, խանութը այլևս չի կարող վերականգնել
  update archive_items set deleted_at = now() where id = a.id;
end $$;
revoke execute on function _purge_item(archive_items) from public, anon, authenticated;

-- Ջնջել հիմա. ֆիրմայինը՝ միայն ղեկավարը և 30 օրից հետո; սեփականը՝ տերը ցանկացած պահի
create or replace function delete_item(p_id uuid, p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare a archive_items;
begin
  if not check_my_code(p_code) then raise exception 'Կոդը սխալ է'; end if;
  select * into a from archive_items where id = p_id and deleted_at is null;
  if a.id is null then raise exception 'Չի գտնվել'; end if;
  if a.firm_id is not null then
    if not is_firm_admin(a.firm_id) then raise exception 'Ջնջել կարող է միայն ղեկավարը'; end if;
    if a.archived_at > now() - interval '30 days' then raise exception 'Ջնջել կարելի է արխիվացնելուց 30 օր հետո'; end if;
  elsif not coalesce(_archive_allowed(a.kind, a.ref_id, a.shop_id), false) then raise exception 'Թույլտվություն չունեք';
  end if;
  perform _purge_item(a);
end $$;
revoke execute on function delete_item(uuid, text) from public, anon;
grant execute on function delete_item(uuid, text) to authenticated;

-- Սեփականը՝ 6 ամիս հետո ավտոմատ (ֆիրմայինը՝ երբեք ինքնիրեն)
create or replace function purge_archive() returns int
language plpgsql security definer set search_path = public as $$
declare a archive_items; n int := 0;
begin
  for a in select * from archive_items where deleted_at is null and firm_id is null and archived_at < now() - interval '6 months' loop
    perform _purge_item(a); n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function purge_archive() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'purge_archive';
    perform cron.schedule('purge_archive', '27 3 * * *', 'select public.purge_archive()');
  end if;
end $$;

-- Արխիվացված աշխատողը/պահեստը՝ դերերից և պահեստի հարցումներից դուրս
create or replace function business_role(b uuid) returns text   -- owner / accountant / storekeeper / member / null
language sql stable security definer set search_path = public as $$
  select case
    when is_business_owner(b) then 'owner'
    when exists (select 1 from business_staff where business_id = b and user_id = (select auth.uid()) and role = 'accountant' and archived_at is null) then 'accountant'
    when exists (select 1 from business_staff where business_id = b and user_id = (select auth.uid()) and role = 'storekeeper' and archived_at is null) then 'storekeeper'
    when exists (select 1 from shop_members m join shops s on s.id = m.shop_id where s.business_id = b and m.user_id = (select auth.uid())) then 'member'
  end
$$;

create or replace function my_businesses() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'role', business_role(b.id),
    'places', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'address', s.address, 'warehouse', s.is_warehouse,
        'member', exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid()))) order by s.is_warehouse, s.created_at)
      from shops s where s.business_id = b.id and s.archived_at is null), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'role', x.role, 'name', x.name, 'user_id', x.user_id, 'code', case when is_business_owner(b.id) then x.invite_code end,
        'expires', x.invite_expires_at, 'person_code', (select code from user_codes where user_id = x.user_id)))
      from business_staff x where x.business_id = b.id and x.archived_at is null and (x.user_id is not null or x.invite_expires_at > now())), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'shop', s.name, 'code', s.code))
      from business_requests r join shops s on s.id = r.shop_id where r.business_id = b.id and r.status = 'pending'), '[]'))), '[]')
  from businesses b where business_role(b.id) is not null
$$;

create or replace function place_internal_order(p_shop uuid, p_items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare s shops; w uuid; v_id uuid;
begin
  select * into s from shops where id = p_shop;
  if s.business_id is null or not can_use_place(p_shop) or s.is_warehouse then raise exception 'Չեք կարող'; end if;
  select x.id into w from shops x where x.business_id = s.business_id and x.is_warehouse and x.archived_at is null order by x.created_at limit 1;
  if w is null then raise exception 'Բիզնեսը պահեստ չունի'; end if;
  if jsonb_array_length(coalesce(p_items, '[]')) = 0 then raise exception 'Ընտրեք ապրանքներ'; end if;
  insert into internal_orders (business_id, warehouse_id, shop_id, items)
    values (s.business_id, w, p_shop, (select jsonb_agg(jsonb_build_object('key', e->>'key', 'product_id', e->'product_id', 'name', e->>'name', 'unit', e->>'unit', 'qty', (e->>'qty')::numeric))
      from jsonb_array_elements(p_items) e where (e->>'qty')::numeric > 0))
    returning internal_orders.id into v_id;
  perform push_to_users(array(select user_id from shop_members where shop_id = w union select user_id from business_staff where business_id = s.business_id and role = 'storekeeper' and user_id is not null),
    '📦 ' || s.name, 'Ներքին պատվեր պահեստից', jsonb_build_object('shopId', w));
  return v_id;
end $$;

create or replace function send_return(p_shop uuid, p_items jsonb, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s shops; w uuid; e jsonb; mid bigint;
begin
  select * into s from shops where id = p_shop;
  if s.business_id is null or s.is_warehouse or not can_use_place(p_shop) then raise exception 'Չեք կարող'; end if;
  select x.id into w from shops x where x.business_id = s.business_id and x.is_warehouse and x.archived_at is null order by x.created_at limit 1;
  if w is null then raise exception 'Բիզնեսը պահեստ չունի'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_items, '[]')) where (value->>'qty')::numeric > 0 loop
    insert into place_moves (place_id, product_id, name, unit, qty, kind, note)
      values (w, nullif(e->>'product_id', '')::uuid, e->>'name', e->>'unit', (e->>'qty')::numeric, 'return_in', coalesce(nullif(trim(p_note), ''), s.name))
      returning id into mid;
    update place_moves set status = 'pending' where id = mid;
    insert into place_moves (place_id, product_id, name, unit, qty, kind, note, ref)
      values (p_shop, nullif(e->>'product_id', '')::uuid, e->>'name', e->>'unit', -(e->>'qty')::numeric, 'return_out', nullif(trim(p_note), ''), mid);
  end loop;
  perform push_to_users(array(select user_id from shop_members where shop_id = w union select user_id from business_staff where business_id = s.business_id and role = 'storekeeper' and user_id is not null),
    '↩️ Վերադարձ՝ ' || s.name, 'Ընդունեք պահեստում', jsonb_build_object('shopId', w));
end $$;

create or replace function warehouse_stock_for(p_shop uuid)
returns table (warehouse_id uuid, warehouse text, key text, product_id uuid, name text, unit text, qty numeric)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, item_key(m.product_id, m.name), (array_agg(m.product_id))[1], (array_agg(m.name order by m.created_at desc))[1],
    (array_agg(m.unit order by m.created_at desc))[1], sum(m.qty)
  from shops s join shops w on w.business_id = s.business_id and w.is_warehouse and w.archived_at is null
  join place_moves m on m.place_id = w.id and m.status = 'done'
  where s.id = p_shop and not s.is_warehouse and can_use_place(p_shop)
  group by w.id, w.name, 3 having sum(m.qty) > 0 order by 5
$$;
