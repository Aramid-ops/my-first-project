-- §82. Գլխավոր պահեստապետ. մուտք/թափոն/շարժ՝ իր վրա, պահեստը «բացում» է աշխատողների համար,
-- պատվիրում է մատակարարից ցանկացած պահեստի համար, տեղափոխում է պահեստից պահեստ, փոխանցում պատվերը,
-- տեսնում է բոլոր պահեստների մնացորդը, հրավիրում է պահեստի աշխատողներին

-- 🔓 բաց՝ պահեստի աշխատողներն իրենք են անում մուտք/թափոն/շարժ. 🔒 փակ (լռելյայն)՝ միայն պահեստապետը/տնօրենը
alter table shops add column if not exists self_managed boolean not null default false;

alter table place_moves drop constraint if exists place_moves_kind_check;
alter table place_moves add constraint place_moves_kind_check
  check (kind in ('in', 'manual_in', 'internal_in', 'return_in', 'out', 'return_out', 'waste', 'writeoff', 'transfer_in', 'transfer_out'));

-- պահեստի ղեկավար՝ տնօրեն, հաշվետար կամ գլխավոր պահեստապետ
create or replace function is_wh_chief(p_business uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(business_role(p_business) in ('owner', 'accountant', 'storekeeper'), false)
$$;

-- մուտք/թափոն/շարժ. խանութում՝ ինչպես միշտ, պահեստում՝ ղեկավարը, կամ աշխատողը, եթե պահեստը բաց է
create or replace function can_manage_place(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case when s.is_warehouse then is_wh_chief(s.business_id) or (s.self_managed and can_use_place(p)) else can_use_place(p) end
    from shops s where s.id = p), false)
$$;

-- Պահեստապետը՝ բոլոր պահեստների անդամ (պատվիրում է մատակարարից «Ում համար»-ով)
create or replace function _chief_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'shops' then
    if new.is_warehouse and new.business_id is not null and new.archived_at is null then
      insert into shop_members (shop_id, user_id)
        select new.id, user_id from business_staff where business_id = new.business_id and role = 'storekeeper' and user_id is not null and archived_at is null
        on conflict do nothing;
    end if;
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.role = 'storekeeper' and old.user_id is not null then
    delete from shop_members m using shops s
      where s.id = m.shop_id and s.business_id = old.business_id and s.is_warehouse and m.user_id = old.user_id
        and old.user_id <> (select owner from businesses where id = old.business_id)
        and not exists (select 1 from business_staff w where w.business_id = old.business_id and w.role = 'worker' and w.place_id = s.id
                        and w.user_id = old.user_id and w.archived_at is null);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.role = 'storekeeper' and new.user_id is not null and new.archived_at is null then
    insert into shop_members (shop_id, user_id)
      select id, new.user_id from shops where business_id = new.business_id and is_warehouse and archived_at is null
      on conflict do nothing;
  end if;
  return null;
end $$;
revoke execute on function _chief_sync() from public, anon, authenticated;
drop trigger if exists business_staff_chief on business_staff;
create trigger business_staff_chief after insert or update or delete on business_staff for each row execute function _chief_sync();
drop trigger if exists shops_chief on shops;
create trigger shops_chief after insert or update of archived_at on shops for each row execute function _chief_sync();
insert into shop_members (shop_id, user_id)
  select s.id, b.user_id from business_staff b join shops s on s.business_id = b.business_id and s.is_warehouse and s.archived_at is null
  where b.role = 'storekeeper' and b.user_id is not null and b.archived_at is null
  on conflict do nothing;

create or replace function add_place_move(p_place uuid, p_kind text, p_product uuid, p_name text, p_unit text, p_qty numeric, p_note text default null, p_price numeric default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_manage_place(p_place) then raise exception 'Մուտքը, թափոնը և շարժը այս պահեստում անում է գլխավոր պահեստապետը'; end if;
  if p_kind not in ('manual_in', 'waste', 'writeoff') then raise exception 'Սխալ տեսակ'; end if;
  if coalesce(p_qty, 0) <= 0 then raise exception 'Քանակը պետք է լինի 0-ից մեծ'; end if;
  if coalesce(trim(p_name), '') = '' and p_product is null then raise exception 'Գրեք ապրանքը'; end if;
  if p_kind in ('waste', 'writeoff') and coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  insert into place_moves (place_id, product_id, name, unit, qty, kind, price, note)
  values (p_place, p_product, coalesce(nullif(trim(p_name), ''), (select name from products where id = p_product)),
          coalesce(nullif(p_unit, ''), (select unit from products where id = p_product)),
          case when p_kind = 'manual_in' then p_qty else -p_qty end, p_kind, p_price, nullif(trim(p_note), ''));
end $$;

-- ✎/↺ 48 ժամ. իրենը, իսկ ղեկավարը՝ բոլորինը. տեղափոխումը՝ զույգով
create or replace function _move_editable(p_id bigint) returns place_moves
language plpgsql stable security definer set search_path = public as $$
declare m place_moves; b uuid;
begin
  select * into m from place_moves where id = p_id and kind in ('manual_in', 'waste', 'writeoff', 'transfer_out');
  b := (select business_id from shops where id = m.place_id);
  if m.id is null or not can_manage_place(m.place_id) or (m.kind = 'transfer_out' and not is_wh_chief(b))
     or not (m.by_user = auth.uid() or is_business_owner(b) or (is_wh_chief(b) and (select is_warehouse from shops where id = m.place_id))) then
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
  if m.kind = 'transfer_out' then
    update place_moves set qty = p_qty where id = m.ref and kind = 'transfer_in';
    update place_moves set qty = -p_qty where id = p_id;
    return;
  end if;
  if m.kind <> 'manual_in' and coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  update place_moves set qty = case when m.kind = 'manual_in' then p_qty else -p_qty end,
    note = nullif(trim(p_note), '') where id = p_id;
end $$;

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
    m := _move_editable(p_id);
    if m.kind = 'transfer_out' then delete from place_moves where id = m.ref and kind = 'transfer_in'; end if;
    delete from place_moves where id = p_id;
  end if;
end $$;

-- 🔁 Տեղափոխել պահեստից պահեստ (ղեկավարը)
create or replace function transfer_stock(p_from uuid, p_to uuid, p_items jsonb, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare b uuid; e jsonb; tin bigint;
begin
  select business_id into b from shops where id = p_from and is_warehouse and archived_at is null;
  if b is null or not is_wh_chief(b) or p_from = p_to
     or not exists (select 1 from shops where id = p_to and business_id = b and is_warehouse and archived_at is null) then raise exception 'Չեք կարող'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]')) x where (x->>'qty')::numeric > 0) then raise exception 'Ընտրեք ապրանքներ'; end if;
  for e in select * from jsonb_array_elements(p_items) where (value->>'qty')::numeric > 0 loop
    if (e->>'qty')::numeric > coalesce((select qty from place_balance(p_from) x where x.key = e->>'key'), 0) then
      raise exception '«%»՝ պահեստում այդքան չկա', e->>'name';
    end if;
    insert into place_moves (place_id, product_id, name, unit, qty, kind, note, price)
      values (p_to, nullif(e->>'product_id', '')::uuid, e->>'name', e->>'unit', (e->>'qty')::numeric, 'transfer_in',
              coalesce(nullif(trim(p_note), ''), (select name from shops where id = p_from)), (select price from place_balance(p_from) x where x.key = e->>'key'))
      returning id into tin;
    insert into place_moves (place_id, product_id, name, unit, qty, kind, note, ref, price)
      values (p_from, nullif(e->>'product_id', '')::uuid, e->>'name', e->>'unit', -(e->>'qty')::numeric, 'transfer_out',
              coalesce(nullif(trim(p_note), ''), (select name from shops where id = p_to)), tin, (select price from place_moves where id = tin));
  end loop;
end $$;

-- ↪️ Խանութի պատվերը՝ այլ պահեստի (դեռ չտրված)
create or replace function move_internal_order(p_id uuid, p_warehouse uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o internal_orders;
begin
  select * into o from internal_orders where id = p_id and status = 'sent';
  if o.id is null or not is_wh_chief(o.business_id)
     or not exists (select 1 from shops where id = p_warehouse and business_id = o.business_id and is_warehouse and archived_at is null) then raise exception 'Չեք կարող'; end if;
  update internal_orders set warehouse_id = p_warehouse where id = p_id;
  perform _notify_warehouse(o.business_id, p_warehouse, '↪️ ' || (select name from shops where id = o.shop_id), 'Պատվերը փոխանցվեց ձեզ', false);
end $$;

-- 📊 Բոլոր պահեստների մնացորդը
create or replace function warehouses_stock(p_business uuid)
returns table (warehouse_id uuid, warehouse text, key text, product_id uuid, name text, unit text, qty numeric, price numeric)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, b.key, b.product_id, b.name, b.unit, b.qty, b.price
  from shops w, lateral place_balance(w.id) b
  where w.business_id = p_business and w.is_warehouse and w.archived_at is null and is_wh_chief(p_business)
  order by w.created_at, b.name
$$;

create or replace function set_warehouse_open(p_place uuid, p_open boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  update shops set self_managed = coalesce(p_open, false)
    where id = p_place and is_warehouse and business_role(business_id) in ('owner', 'storekeeper');
  if not found then raise exception 'Միայն գլխավոր պահեստապետը կամ տնօրենը'; end if;
end $$;

create or replace function set_warehouse_categories(p_place uuid, p_categories text[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not _wh_categories_ok(p_categories) then raise exception 'Սխալ կատեգորիա'; end if;
  update shops set categories = coalesce(p_categories, '{}')
    where id = p_place and is_warehouse and business_role(business_id) in ('owner', 'storekeeper');
  if not found then raise exception 'Միայն գլխավոր պահեստապետը կամ տնօրենը'; end if;
end $$;

-- Հրավեր. պահեստապետը՝ միայն պահեստի աշխատող
create or replace function business_invite(p_business uuid, p_role text, p_place uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not (is_business_owner(p_business) or (business_role(p_business) = 'storekeeper' and p_role = 'worker'
          and exists (select 1 from shops where id = p_place and is_warehouse))) then raise exception 'Միայն տնօրենը'; end if;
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

create or replace function _archive_allowed(p_kind text, p_ref uuid, p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'product' then has_perm('products', (select firm_id from products where id = p_ref))
    when 'link' then is_shop_member(p_shop) and exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = p_ref)
    when 'staff' then exists (select 1 from business_staff x where x.id = p_ref and (is_business_owner(x.business_id)
      or (business_role(x.business_id) = 'storekeeper' and x.role = 'worker' and (select is_warehouse from shops where id = x.place_id))))
    when 'warehouse' then is_business_owner((select business_id from shops where id = p_ref and is_warehouse))
    when 'shop' then is_business_owner((select business_id from shops where id = p_ref and not is_warehouse))
    when 'employee' then exists (select 1 from employees t join employees me on me.firm_id = t.firm_id and me.user_id = auth.uid() and me.active and not me.pending
      where t.id = p_ref and t.id <> me.id and t.role <> 'admin'
        and (me.role = 'admin' or (me.role = 'manager' and t.role in ('staff', 'driver')
             and not exists (select 1 from employees a where a.firm_id = t.firm_id and a.role = 'admin' and a.active and not a.pending))))
    else false end
$$;

-- պահեստապետը՝ պահեստների աշխատողները և հրավերի կոդերը. «open»՝ պահեստը բաց է
create or replace function my_businesses() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'role', business_role(b.id),
    'places', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'address', s.address, 'warehouse', s.is_warehouse,
        'categories', s.categories, 'open', s.self_managed,
        'member', exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid()))) order by s.is_warehouse, s.created_at)
      from shops s where s.business_id = b.id and s.archived_at is null
        and (business_role(b.id) in ('owner', 'accountant') or (s.is_warehouse and business_role(b.id) = 'storekeeper')
          or exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid())))), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'role', x.role, 'place_id', x.place_id, 'name', x.name, 'user_id', x.user_id,
        'code', case when is_business_owner(b.id) or business_role(b.id) = 'storekeeper' then x.invite_code end,
        'expires', x.invite_expires_at, 'person_code', (select code from user_codes where user_id = x.user_id)))
      from business_staff x where x.business_id = b.id and x.archived_at is null and (x.user_id is not null or x.invite_expires_at > now())
        and (business_role(b.id) in ('owner', 'accountant')
          or (business_role(b.id) = 'storekeeper' and x.role = 'worker' and (select is_warehouse from shops where id = x.place_id)))), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'shop', s.name, 'code', s.code))
      from business_requests r join shops s on s.id = r.shop_id where r.business_id = b.id and r.status = 'pending' and is_business_owner(b.id)), '[]'))), '[]')
  from businesses b where business_role(b.id) is not null
$$;

-- 📈 ամփոփում. պահեստապետը՝ պահեստների պատվերները
create or replace function business_overview(p_business uuid, p_from date default (now() at time zone 'Asia/Yerevan')::date - 29, p_to date default (now() at time zone 'Asia/Yerevan')::date)
returns table (order_id uuid, created_at timestamptz, place_id uuid, place text, warehouse boolean, firm text, who text, status text, amount numeric, items int)
language sql stable security definer set search_path = public as $$
  select o.id, o.created_at, s.id, s.name, s.is_warehouse, f.name,
    (select e.actor_name from order_events e where e.order_id = o.id order by e.at limit 1),
    o.status::text,
    coalesce((select sum(coalesce(i.final_price, i.price) * coalesce(i.actual_qty, i.sent_qty, i.qty)) from order_items i where i.order_id = o.id and i.replacement_of is null), 0),
    (select count(*)::int from order_items i where i.order_id = o.id)
  from orders o join shops s on s.id = o.shop_id join firms f on f.id = o.firm_id
  where s.business_id = p_business
    and (business_role(p_business) in ('owner', 'accountant') or (s.is_warehouse and business_role(p_business) = 'storekeeper'))
    and (o.created_at at time zone 'Asia/Yerevan')::date between p_from and least(p_to, p_from + 366)
  order by o.created_at desc
  limit 1000
$$;

do $$
declare f text;
begin
  revoke execute on function is_wh_chief(uuid) from public, anon, authenticated;
  foreach f in array array['can_manage_place(uuid)', 'transfer_stock(uuid, uuid, jsonb, text)', 'move_internal_order(uuid, uuid)', 'warehouses_stock(uuid)',
    'set_warehouse_open(uuid, boolean)', 'set_warehouse_categories(uuid, text[])', 'business_invite(uuid, text, uuid)', 'my_businesses()',
    'business_overview(uuid, date, date)', 'add_place_move(uuid, text, uuid, text, text, numeric, text, numeric)', 'edit_place_move(bigint, numeric, text)', 'undo_place_move(bigint)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
