-- §81. Մի քանի պահեստ՝ ամեն մեկն իր կատեգորիաներով և աշխատողներով
-- Ներքին պատվերը բաժանվում է ըստ պահեստի, վերադարձը գնում է այն պահեստը, որտեղից եկել է ապրանքը

alter table shops add column if not exists categories text[] not null default '{}';

-- Պահեստի կատեգորիաները (նույնը, ինչ app/src/lib/warehouse.ts-ում)
create or replace function _wh_categories_ok(p text[]) returns boolean
language sql immutable set search_path = public as $$
  select coalesce(p, '{}') <@ array['Բանջարեղեն-միրգ', 'Մսամթերք', 'Կաթնամթերք', 'Տնտեսական', 'Ըմպելիք', 'Չոր ապրանք', 'Սառեցված', 'Ընդհանուր']
$$;

drop function if exists business_add_place(uuid, text, text, boolean);
create or replace function business_add_place(p_business uuid, p_name text, p_address text, p_warehouse boolean default false, p_categories text[] default '{}')
returns uuid language plpgsql security definer set search_path = public as $$
declare sid uuid; c text;
begin
  if not is_business_owner(p_business) then raise exception 'Միայն տնօրենը'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Գրեք անունը'; end if;
  if not _wh_categories_ok(p_categories) then raise exception 'Սխալ կատեգորիա'; end if;
  c := case when p_warehouse then gen_public_code('W') end;
  insert into shops (name, kind, tax_id, city, address, business_id, is_warehouse, code, listed, categories)
    values (trim(p_name), case when p_warehouse then 'Պահեստ' end, coalesce((select tax_id from shops where business_id = p_business order by created_at limit 1), ''),
            'Երևան', nullif(trim(p_address), ''), p_business, p_warehouse, c, not p_warehouse,
            case when p_warehouse then coalesce(p_categories, '{}') else '{}' end)
    returning id into sid;
  insert into shop_members (shop_id, user_id) values (sid, auth.uid());
  return sid;
end $$;

create or replace function set_warehouse_categories(p_place uuid, p_categories text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not _wh_categories_ok(p_categories) then raise exception 'Սխալ կատեգորիա'; end if;
  update shops set categories = coalesce(p_categories, '{}')
    where id = p_place and is_warehouse and is_business_owner(business_id);
  if not found then raise exception 'Միայն տնօրենը'; end if;
end $$;

-- Լռելյայն պահեստը՝ «Ընդհանուր» (կամ առանց կատեգորիայի), այլապես՝ առաջինը
create or replace function _default_warehouse(p_business uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select id from shops where business_id = p_business and is_warehouse and archived_at is null
  order by ('Ընդհանուր' = any(categories) or categories = '{}') desc, created_at limit 1
$$;

-- պահեստը (եթե այս բիզնեսինն է և ակտիվ), այլապես՝ լռելյայնը
create or replace function _pick_warehouse(p_business uuid, p_wh uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select coalesce((select id from shops where id = p_wh and business_id = p_business and is_warehouse and archived_at is null), _default_warehouse(p_business))
$$;

-- p_chief՝ նաև գլխավոր պահեստապետին (մի քանի պահեստի դեպքում՝ մեկ անգամ)
create or replace function _notify_warehouse(p_business uuid, p_wh uuid, p_title text, p_body text, p_chief boolean) returns void
language sql security definer set search_path = public as $$
  select push_to_users(array(select user_id from shop_members where shop_id = p_wh
      union select user_id from business_staff where p_chief and business_id = p_business and role = 'storekeeper' and user_id is not null and archived_at is null),
    p_title, p_body, jsonb_build_object('shopId', p_wh))
$$;

-- Ներքին պատվեր. ապրանքները՝ {warehouse_id, key, ...}. ամեն պահեստին՝ իր մասը
drop function if exists place_internal_order(uuid, jsonb);
create or replace function place_internal_order(p_shop uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare s shops; g record; chief boolean := true;
begin
  select * into s from shops where id = p_shop;
  if s.business_id is null or not can_use_place(p_shop) or s.is_warehouse then raise exception 'Չեք կարող'; end if;
  if _default_warehouse(s.business_id) is null then raise exception 'Բիզնեսը պահեստ չունի'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]')) e where (e->>'qty')::numeric > 0) then raise exception 'Ընտրեք ապրանքներ'; end if;
  for g in
    select _pick_warehouse(s.business_id, nullif(e->>'warehouse_id', '')::uuid) w,
      jsonb_agg(jsonb_build_object('key', e->>'key', 'product_id', e->'product_id', 'name', e->>'name', 'unit', e->>'unit', 'qty', (e->>'qty')::numeric)) items
    from jsonb_array_elements(p_items) e where (e->>'qty')::numeric > 0 group by 1
  loop
    insert into internal_orders (business_id, warehouse_id, shop_id, items) values (s.business_id, g.w, p_shop, g.items);
    perform _notify_warehouse(s.business_id, g.w, '📦 ' || s.name, 'Ներքին պատվեր պահեստից', chief);
    chief := false;
  end loop;
end $$;

-- Վերադարձ. պահեստը՝ ընտրվածը (p_warehouse), կամ որտեղից վերջին անգամ եկել է ապրանքը, կամ լռելյայնը
drop function if exists send_return(uuid, jsonb, text);
create or replace function send_return(p_shop uuid, p_items jsonb, p_note text default null, p_warehouse uuid default null) returns void
language plpgsql security definer set search_path = public as $$
declare s shops; w uuid; e jsonb; mid bigint; sent uuid[] := '{}';
begin
  select * into s from shops where id = p_shop;
  if s.business_id is null or s.is_warehouse or not can_use_place(p_shop) then raise exception 'Չեք կարող'; end if;
  if _default_warehouse(s.business_id) is null then raise exception 'Բիզնեսը պահեստ չունի'; end if;
  for e in select * from jsonb_array_elements(coalesce(p_items, '[]')) where (value->>'qty')::numeric > 0 loop
    w := _pick_warehouse(s.business_id, coalesce(p_warehouse,
      (select o.warehouse_id from place_moves m join internal_orders o on o.id = m.order_id
        where m.place_id = p_shop and m.kind = 'internal_in' and item_key(m.product_id, m.name) = item_key(nullif(e->>'product_id', '')::uuid, e->>'name')
        order by m.created_at desc limit 1)));
    insert into place_moves (place_id, product_id, name, unit, qty, kind, note, status)
      values (w, nullif(e->>'product_id', '')::uuid, e->>'name', e->>'unit', (e->>'qty')::numeric, 'return_in', coalesce(nullif(trim(p_note), ''), s.name), 'pending')
      returning id into mid;
    insert into place_moves (place_id, product_id, name, unit, qty, kind, note, ref)
      values (p_shop, nullif(e->>'product_id', '')::uuid, e->>'name', e->>'unit', -(e->>'qty')::numeric, 'return_out', nullif(trim(p_note), ''), mid);
    if not w = any(sent) then
      sent := sent || w;
      perform _notify_warehouse(s.business_id, w, '↩️ Վերադարձ՝ ' || s.name, 'Ընդունեք պահեստում', cardinality(sent) = 1);
    end if;
  end loop;
end $$;

-- Խանութի համար՝ բիզնեսի պահեստները (վերադարձի ընտրության համար)
create or replace function business_warehouses(p_shop uuid) returns table (id uuid, name text, categories text[])
language sql stable security definer set search_path = public as $$
  select w.id, w.name, w.categories from shops s join shops w on w.business_id = s.business_id and w.is_warehouse and w.archived_at is null
  where s.id = p_shop and can_use_place(p_shop) order by w.created_at
$$;

-- Գլխավոր պահեստապետը տեսնում է բոլոր պահեստները (ոչ խանութները). կատեգորիաներ
create or replace function my_businesses() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'role', business_role(b.id),
    'places', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'address', s.address, 'warehouse', s.is_warehouse,
        'categories', s.categories,
        'member', exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid()))) order by s.is_warehouse, s.created_at)
      from shops s where s.business_id = b.id and s.archived_at is null
        and (business_role(b.id) in ('owner', 'accountant') or (s.is_warehouse and business_role(b.id) = 'storekeeper')
          or exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid())))), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'role', x.role, 'place_id', x.place_id, 'name', x.name, 'user_id', x.user_id,
        'code', case when is_business_owner(b.id) then x.invite_code end,
        'expires', x.invite_expires_at, 'person_code', (select code from user_codes where user_id = x.user_id)))
      from business_staff x where x.business_id = b.id and x.archived_at is null and (x.user_id is not null or x.invite_expires_at > now())
        and business_role(b.id) in ('owner', 'accountant')), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'shop', s.name, 'code', s.code))
      from business_requests r join shops s on s.id = r.shop_id where r.business_id = b.id and r.status = 'pending' and is_business_owner(b.id)), '[]'))), '[]')
  from businesses b where business_role(b.id) is not null
$$;

create or replace function _staff_label(bs business_staff) returns text
language sql stable security definer set search_path = public as $$
  select case bs.role when 'accountant' then 'հաշվետար' when 'storekeeper' then 'գլխավոր պահեստապետ'
    else 'աշխատող · ' || coalesce((select name from shops where id = bs.place_id), '') end
$$;

do $$
declare f text;
begin
  foreach f in array array['_wh_categories_ok(text[])', '_default_warehouse(uuid)', '_pick_warehouse(uuid, uuid)', '_notify_warehouse(uuid, uuid, text, text, boolean)', '_staff_label(business_staff)'] loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['business_add_place(uuid, text, text, boolean, text[])', 'set_warehouse_categories(uuid, text[])', 'place_internal_order(uuid, jsonb)',
    'send_return(uuid, jsonb, text, uuid)', 'business_warehouses(uuid)', 'my_businesses()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
