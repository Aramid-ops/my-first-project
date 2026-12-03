-- Փուլ 4 (SPEC §46). «🏢 Իմ բիզնեսը». տնօրեն + մի քանի խանութ, պահեստ (W-), հաշվետար/պահեստապետ,
-- մուտք/ելք/վերադարձ/թափոն/դուրս գրում, ներքին պատվեր (պահեստ → խանութ), գույքագրում
-- Ամեն ինչ լռելյայն անջատված է. մեկ մարդու խանութը մնում է ինչպես կա (SPEC §39 «Գլխավոր սկզբունք»)

-- 1. Բիզնես
create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid(),
  name text not null,
  created_at timestamptz not null default now()
);
alter table shops add column if not exists business_id uuid references businesses(id) on delete set null;
alter table shops add column if not exists is_warehouse boolean not null default false;
create index if not exists shops_business_idx on shops (business_id);

-- Հաշվետար / պահեստապետ. user_id = null՝ հրավերը դեռ չի ընդունվել (6-նիշ կոդ, 48 ժամ, մեկ անգամյա)
create table if not exists business_staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  user_id uuid,
  role text not null check (role in ('accountant', 'storekeeper')),
  name text,
  invite_code text unique,
  invite_expires_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists business_staff_once on business_staff (business_id, role, user_id) where user_id is not null;

-- Եղած խանութը միացնել բիզնեսին (կոդով) → խանութը հաստատում է
create table if not exists business_requests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  shop_id uuid not null references shops(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  unique (business_id, shop_id)
);

create or replace function is_business_owner(b uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from businesses where id = b and owner = (select auth.uid()))
$$;
create or replace function business_role(b uuid) returns text   -- owner / accountant / storekeeper / member / null
language sql stable security definer set search_path = public as $$
  select case
    when is_business_owner(b) then 'owner'
    when exists (select 1 from business_staff where business_id = b and user_id = (select auth.uid()) and role = 'accountant') then 'accountant'
    when exists (select 1 from business_staff where business_id = b and user_id = (select auth.uid()) and role = 'storekeeper') then 'storekeeper'
    when exists (select 1 from shop_members m join shops s on s.id = m.shop_id where s.business_id = b and m.user_id = (select auth.uid())) then 'member'
  end
$$;
-- Տեղ (խանութ կամ պահեստ). տեսնել/գրել կարող են տեղի անդամը, տնօրենը, հաշվետարը, պահեստապետը (միայն պահեստում)
create or replace function can_use_place(p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from shop_members where shop_id = p and user_id = (select auth.uid()))
    or exists (select 1 from shops s where s.id = p and s.business_id is not null
      and (business_role(s.business_id) in ('owner', 'accountant') or (s.is_warehouse and business_role(s.business_id) = 'storekeeper')))
$$;
revoke execute on function is_business_owner(uuid), business_role(uuid), can_use_place(uuid) from public, anon;
grant execute on function is_business_owner(uuid), business_role(uuid), can_use_place(uuid) to authenticated;

alter table businesses enable row level security;
drop policy if exists businesses_read on businesses;
create policy businesses_read on businesses for select to authenticated using (business_role(id) is not null);
alter table business_staff enable row level security;
drop policy if exists business_staff_read on business_staff;
create policy business_staff_read on business_staff for select to authenticated using (user_id = (select auth.uid()) or business_role(business_id) is not null);
alter table business_requests enable row level security;
drop policy if exists business_requests_read on business_requests;
create policy business_requests_read on business_requests for select to authenticated
  using (is_business_owner(business_id) or exists (select 1 from shop_members where shop_id = business_requests.shop_id and user_id = (select auth.uid())));
-- բիզնեսի մարդիկ տեսնում են բիզնեսի տեղերը
drop policy if exists shops_business_read on shops;
create policy shops_business_read on shops for select to authenticated using (business_id is not null and business_role(business_id) is not null);

-- 2. Միացնել / ավելացնել
create or replace function business_enable(p_shop uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare b uuid; s shops;
begin
  select * into s from shops where id = p_shop;
  if s.id is null or not exists (select 1 from shop_members where shop_id = p_shop and user_id = auth.uid()) then raise exception 'Չեք կարող'; end if;
  if s.business_id is not null then return s.business_id; end if;
  select id into b from businesses where owner = auth.uid() limit 1;
  if b is null then insert into businesses (owner, name) values (auth.uid(), s.name) returning id into b; end if;
  update shops set business_id = b where id = p_shop;
  return b;
end $$;

create or replace function business_add_place(p_business uuid, p_name text, p_address text, p_warehouse boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare sid uuid; c text;
begin
  if not is_business_owner(p_business) then raise exception 'Միայն տնօրենը'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Գրեք անունը'; end if;
  c := case when p_warehouse then gen_public_code('W') end;
  insert into shops (name, kind, tax_id, city, address, business_id, is_warehouse, code, listed)
    values (trim(p_name), case when p_warehouse then 'Պահեստ' end, coalesce((select tax_id from shops where business_id = p_business order by created_at limit 1), ''),
            'Երևան', nullif(trim(p_address), ''), p_business, p_warehouse, c, not p_warehouse)
    returning id into sid;
  insert into shop_members (shop_id, user_id) values (sid, auth.uid());
  return sid;
end $$;

-- Եղած խանութը՝ կոդով (S-…). Եթե տնօրենն ինքն է այդ խանութի անդամը՝ միանգամից, այլապես՝ հայտ
create or replace function business_join_shop(p_business uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare s shops;
begin
  if not is_business_owner(p_business) then raise exception 'Միայն տնօրենը'; end if;
  select * into s from shops where code = upper(trim(p_code)) and not is_warehouse;
  if s.id is null then raise exception 'Այդ կոդով խանութ չկա'; end if;
  if s.business_id = p_business then raise exception 'Արդեն ձեր բիզնեսում է'; end if;
  if s.business_id is not null then raise exception 'Խանութն արդեն ուրիշ բիզնեսում է'; end if;
  if exists (select 1 from shop_members where shop_id = s.id and user_id = auth.uid()) then
    update shops set business_id = p_business where id = s.id;
    return 'joined';
  end if;
  insert into business_requests (business_id, shop_id) values (p_business, s.id)
    on conflict (business_id, shop_id) do update set status = 'pending', created_at = now();
  perform push_to_users(array(select user_id from shop_members where shop_id = s.id),
    (select name from businesses where id = p_business), '🏢 Ուզում է միացնել ձեր խանութը իր բիզնեսին', jsonb_build_object('shopId', s.id));
  return 'requested';
end $$;

create or replace function answer_business_request(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r business_requests;
begin
  select * into r from business_requests where id = p_id and status = 'pending';
  if r.id is null or not exists (select 1 from shop_members where shop_id = r.shop_id and user_id = auth.uid()) then raise exception 'Չեք կարող'; end if;
  update business_requests set status = case when p_accept then 'accepted' else 'rejected' end where id = p_id;
  if p_accept then
    update shops set business_id = r.business_id where id = r.shop_id and business_id is null;
    insert into shop_members (shop_id, user_id) select r.shop_id, owner from businesses where id = r.business_id on conflict do nothing;
  end if;
end $$;

-- Հաշվետար / պահեստապետ
create or replace function business_invite(p_business uuid, p_role text) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_business_owner(p_business) then raise exception 'Միայն տնօրենը'; end if;
  if p_role not in ('accountant', 'storekeeper') then raise exception 'Սխալ դեր'; end if;
  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from employees where invite_code = c) and not exists (select 1 from business_staff where invite_code = c);
  end loop;
  delete from business_staff where business_id = p_business and role = p_role and user_id is null;
  insert into business_staff (business_id, role, invite_code, invite_expires_at) values (p_business, p_role, c, now() + interval '48 hours');
  return c;
end $$;

-- Կոդով որոնված մարդուն (P-…) ուղղակի առաջարկ չէ, այլ նույն հրավերը. «Ինքս»՝ հեռացնում է նշանակվածին
create or replace function business_remove_staff(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare b uuid;
begin
  select business_id into b from business_staff where id = p_id;
  if b is null or not (is_business_owner(b) or exists (select 1 from business_staff where id = p_id and user_id = auth.uid())) then raise exception 'Չեք կարող'; end if;
  delete from business_staff where id = p_id;
end $$;

-- Կոդի ընդունում. նախ ֆիրմայի հրավեր, հետո բիզնեսի (հաշվետարը կարող է աշխատել մի քանի բիզնեսի հետ)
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
    if exists (select 1 from business_staff where business_id = bs.business_id and role = bs.role and user_id = auth.uid()) then
      raise exception 'Դուք արդեն այս բիզնեսում եք';
    end if;
    update business_staff set user_id = auth.uid(), invite_code = null, invite_expires_at = null,
      name = coalesce((select name from freelancers where user_id = auth.uid()), (select name from employees where user_id = auth.uid() limit 1),
                      (select name from driver_profiles where user_id = auth.uid()), (select code from user_codes where user_id = auth.uid()))
      where id = bs.id;
    perform push_to_users(array(select owner from businesses where id = bs.business_id),
      '🏢 ' || case bs.role when 'accountant' then 'Հաշվետարը' else 'Պահեստապետը' end || ' միացավ', coalesce((select name from business_staff where id = bs.id), ''), '{}'::jsonb);
    return (select name from businesses where id = bs.business_id);
  end if;
  if exists (select 1 from employees where user_id = auth.uid() and active) then
    raise exception 'Դուք արդեն ֆիրմայի աշխատող եք';
  end if;
  select * into e from employees where invite_code = trim(p_code) and user_id is null;
  if e.id is null then raise exception 'Կոդը սխալ է կամ արդեն օգտագործված'; end if;
  if e.invite_expires_at is not null and e.invite_expires_at < now() then raise exception 'Հրավերի ժամկետը (48 ժամ) անցել է. խնդրեք նորը'; end if;
  update employees set user_id = auth.uid(), invite_code = null, invite_expires_at = null,
    name = coalesce((select name from driver_profiles where user_id = auth.uid()), (select name from freelancers where user_id = auth.uid()), name),
    phone = coalesce(phone, (select phone from driver_profiles where user_id = auth.uid()), (select phone from freelancers where user_id = auth.uid()))
    where id = e.id;
  delete from freelancers where user_id = auth.uid();
  delete from employees where user_id = auth.uid() and pending;   -- այլ ֆիրմայի սպասող հայտը
  select name into fname from firms where id = e.firm_id;
  return fname;
end $$;
grant execute on function accept_invite(text) to authenticated;

-- Բիզնեսի ամբողջ պատկերը մեկ հարցումով (էջի համար)
create or replace function my_businesses() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'role', business_role(b.id),
    'places', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'address', s.address, 'warehouse', s.is_warehouse,
        'member', exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid()))) order by s.is_warehouse, s.created_at)
      from shops s where s.business_id = b.id), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'role', x.role, 'name', x.name, 'user_id', x.user_id, 'code', case when is_business_owner(b.id) then x.invite_code end,
        'expires', x.invite_expires_at, 'person_code', (select code from user_codes where user_id = x.user_id)))
      from business_staff x where x.business_id = b.id and (x.user_id is not null or x.invite_expires_at > now())), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'shop', s.name, 'code', s.code))
      from business_requests r join shops s on s.id = r.shop_id where r.business_id = b.id and r.status = 'pending'), '[]'))), '[]')
  from businesses b where business_role(b.id) is not null
$$;
-- Իմ խանութին եկած հայտերը (ուրիշի բիզնեսից)
create or replace function my_business_requests() returns table (id uuid, business text, shop text)
language sql stable security definer set search_path = public as $$
  select r.id, b.name, s.name from business_requests r join businesses b on b.id = r.business_id join shops s on s.id = r.shop_id
  join shop_members m on m.shop_id = r.shop_id and m.user_id = (select auth.uid())
  where r.status = 'pending' and not is_business_owner(r.business_id)
$$;

-- 3. Շարժ. մուտք, ելք, վերադարձ, թափոն, դուրս գրում (ըստ ամսաթվի)
create table if not exists place_moves (
  id bigint generated always as identity primary key,
  place_id uuid not null references shops(id) on delete cascade,
  product_id uuid references products(id) on delete set null,
  name text not null,
  unit text,
  qty numeric not null,                 -- +մուտք / −ելք
  kind text not null check (kind in ('in', 'manual_in', 'internal_in', 'return_in', 'out', 'return_out', 'waste', 'writeoff')),
  price numeric,
  status text not null default 'done' check (status in ('done', 'pending')),   -- pending՝ վերադարձը դեռ չի ընդունվել պահեստում
  order_id uuid,                        -- մատակարարի պատվեր կամ ներքին պատվեր
  ref bigint,                           -- վերադարձի զույգ գրառումը
  note text,
  by_user uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists place_moves_place_idx on place_moves (place_id, created_at desc);
alter table place_moves enable row level security;
drop policy if exists place_moves_read on place_moves;
create policy place_moves_read on place_moves for select to authenticated using (can_use_place(place_id));

create or replace function item_key(p_product uuid, p_name text) returns text
language sql immutable as $$ select coalesce(p_product::text, lower(trim(p_name))) $$;

-- Մատակարարից պատվերը առաքվեց → մուտք (միայն բիզնեսի տեղերի համար, ⚠️ խնդիրները՝ հանած)
create or replace function orders_place_in() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered'
     and exists (select 1 from shops where id = new.shop_id and business_id is not null)
     and not exists (select 1 from place_moves where order_id = new.id and kind = 'in') then
    insert into place_moves (place_id, product_id, name, unit, qty, kind, price, order_id, note, by_user)
    select new.shop_id, i.product_id, p.name, p.unit,
      coalesce(i.actual_qty, i.sent_qty, i.qty) - coalesce((select sum(x.qty) from order_issues x where x.order_id = new.id and x.product_id = i.product_id and x.qty is not null), 0),
      'in', coalesce(i.final_price, i.price), new.id, (select name from firms where id = new.firm_id), null
    from order_items i join products p on p.id = i.product_id
    where i.order_id = new.id and coalesce(i.actual_qty, i.sent_qty, i.qty) > 0;
  end if;
  return null;
end $$;
revoke execute on function orders_place_in() from public, anon, authenticated;
drop trigger if exists orders_place_in on orders;
create trigger orders_place_in after update of status on orders for each row execute function orders_place_in();

-- Ձեռքով. մուտք դրսից, թափոն (խանութ), դուրս գրում (պահեստ)
create or replace function add_place_move(p_place uuid, p_kind text, p_product uuid, p_name text, p_unit text, p_qty numeric, p_note text default null, p_price numeric default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not can_use_place(p_place) then raise exception 'Չեք կարող'; end if;
  if p_kind not in ('manual_in', 'waste', 'writeoff') then raise exception 'Սխալ տեսակ'; end if;
  if coalesce(p_qty, 0) <= 0 then raise exception 'Քանակը պետք է լինի 0-ից մեծ'; end if;
  if coalesce(trim(p_name), '') = '' and p_product is null then raise exception 'Գրեք ապրանքը'; end if;
  if p_kind in ('waste', 'writeoff') and coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  insert into place_moves (place_id, product_id, name, unit, qty, kind, price, note)
  values (p_place, p_product, coalesce(nullif(trim(p_name), ''), (select name from products where id = p_product)),
          coalesce(nullif(p_unit, ''), (select unit from products where id = p_product)),
          case when p_kind = 'manual_in' then p_qty else -p_qty end, p_kind, p_price, nullif(trim(p_note), ''));
end $$;

-- Պահեստի մնացորդ = մուտք − ելք + ընդունված վերադարձ
create or replace function place_balance(p_place uuid)
returns table (key text, product_id uuid, name text, unit text, qty numeric, price numeric)
language sql stable security definer set search_path = public as $$
  select item_key(m.product_id, m.name), (array_agg(m.product_id))[1], (array_agg(m.name order by m.created_at desc))[1], (array_agg(m.unit order by m.created_at desc))[1],
    sum(m.qty), (array_agg(m.price order by m.created_at desc) filter (where m.price is not null))[1]
  from place_moves m where m.place_id = p_place and m.status = 'done' and can_use_place(p_place)
  group by 1 order by 3
$$;

-- Ներքին պատվեր. խանութ → իր պահեստ (վաճառք չէ. պարտք/վճարում չի ստեղծում)
create table if not exists internal_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  warehouse_id uuid not null references shops(id) on delete cascade,
  shop_id uuid not null references shops(id) on delete cascade,
  status text not null default 'sent' check (status in ('sent', 'issued', 'canceled')),
  items jsonb not null,                 -- [{key, product_id, name, unit, qty, issued}]
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  issued_at timestamptz
);
alter table internal_orders enable row level security;
drop policy if exists internal_orders_read on internal_orders;
create policy internal_orders_read on internal_orders for select to authenticated using (can_use_place(shop_id) or can_use_place(warehouse_id));

create or replace function place_internal_order(p_shop uuid, p_items jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare s shops; w uuid; v_id uuid;
begin
  select * into s from shops where id = p_shop;
  if s.business_id is null or not can_use_place(p_shop) or s.is_warehouse then raise exception 'Չեք կարող'; end if;
  select x.id into w from shops x where x.business_id = s.business_id and x.is_warehouse order by x.created_at limit 1;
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

-- Պահեստը տալիս է (կարող է ուղղել քանակը) → ելք պահեստից, մուտք խանութին
create or replace function issue_internal_order(p_id uuid, p_qty jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare o internal_orders; e jsonb; q numeric;
begin
  select * into o from internal_orders where id = p_id and status = 'sent';
  if o.id is null or not can_use_place(o.warehouse_id) then raise exception 'Չեք կարող'; end if;
  for e in select * from jsonb_array_elements(o.items) loop
    q := coalesce((p_qty ->> (e->>'key'))::numeric, (e->>'qty')::numeric);
    if q > 0 then
      insert into place_moves (place_id, product_id, name, unit, qty, kind, order_id, price)
        values (o.warehouse_id, nullif(e->>'product_id', '')::uuid, e->>'name', e->>'unit', -q, 'out', o.id,
          (select price from place_balance(o.warehouse_id) b where b.key = e->>'key')),
               (o.shop_id, nullif(e->>'product_id', '')::uuid, e->>'name', e->>'unit', q, 'internal_in', o.id,
          (select price from place_balance(o.warehouse_id) b where b.key = e->>'key'));
    end if;
  end loop;
  update internal_orders set status = 'issued', issued_at = now(),
    items = (select jsonb_agg(x || jsonb_build_object('issued', coalesce((p_qty ->> (x->>'key'))::numeric, (x->>'qty')::numeric))) from jsonb_array_elements(items) x)
    where id = p_id;
  perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id), '📦 Պահեստը տվեց ապրանքները', '', jsonb_build_object('shopId', o.shop_id));
end $$;

create or replace function cancel_internal_order(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update internal_orders set status = 'canceled' where id = p_id and status = 'sent' and (can_use_place(shop_id) or can_use_place(warehouse_id));
  if not found then raise exception 'Չեք կարող'; end if;
end $$;

-- Վերադարձ խանութից պահեստ. խանութում՝ միանգամից ելք, պահեստում՝ սպասում է «✓ Ընդունել»-ին
create or replace function send_return(p_shop uuid, p_items jsonb, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare s shops; w uuid; e jsonb; mid bigint;
begin
  select * into s from shops where id = p_shop;
  if s.business_id is null or s.is_warehouse or not can_use_place(p_shop) then raise exception 'Չեք կարող'; end if;
  select x.id into w from shops x where x.business_id = s.business_id and x.is_warehouse order by x.created_at limit 1;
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

create or replace function accept_return(p_move bigint, p_qty numeric default null) returns void
language plpgsql security definer set search_path = public as $$
declare m place_moves;
begin
  select * into m from place_moves where id = p_move and kind = 'return_in' and status = 'pending';
  if m.id is null or not can_use_place(m.place_id) then raise exception 'Չեք կարող'; end if;
  update place_moves set status = 'done', qty = coalesce(p_qty, qty), created_at = now() where id = p_move;
end $$;

-- 4. Գույքագրում (խանութ և պահեստ). փաստացի → (ծախս) → +/− քանակով և գումարով → «✓ Փակել»
create table if not exists stock_counts (
  id uuid primary key default gen_random_uuid(),
  place_id uuid not null references shops(id) on delete cascade,
  status text not null default 'open' check (status in ('open', 'saved', 'closed')),
  lines jsonb not null default '[]',    -- [{key, product_id, name, unit, actual, expense, base, price}]
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  saved_at timestamptz,
  closed_at timestamptz,
  closed_by uuid,
  log jsonb not null default '[]'       -- մատյան. ով, ինչ, երբ
);
create index if not exists stock_counts_place_idx on stock_counts (place_id, created_at desc);
alter table stock_counts enable row level security;
drop policy if exists stock_counts_read on stock_counts;
create policy stock_counts_read on stock_counts for select to authenticated using (can_use_place(place_id));

-- Ցանկի առաջարկ. տեղի բոլոր ապրանքները (շարժերից և նախորդ գույքագրումից)
create or replace function count_template(p_place uuid)
returns table (key text, product_id uuid, name text, unit text)
language sql stable security definer set search_path = public as $$
  select distinct on (k) k, pid, nm, un from (
    select item_key(m.product_id, m.name) k, m.product_id pid, m.name nm, m.unit un, m.created_at at from place_moves m where m.place_id = p_place
    union all
    select l->>'key', nullif(l->>'product_id', '')::uuid, l->>'name', l->>'unit', c.created_at
      from stock_counts c, jsonb_array_elements(c.lines) l where c.place_id = p_place and c.status = 'closed'
  ) x where can_use_place(p_place)
  order by k, at desc
$$;

-- Պահպանել փաստացին. սպասվող = նախորդ փակված գույքագրում + շարժեր դրանից հետո (առաջին գույքագրումը՝ սկզբնակետ)
create or replace function save_count(p_place uuid, p_count uuid, p_lines jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare prev stock_counts; c stock_counts; since timestamptz; v_id uuid := p_count; ls jsonb;
begin
  if not can_use_place(p_place) then raise exception 'Չեք կարող'; end if;
  if v_id is not null then
    select * into c from stock_counts where stock_counts.id = v_id and place_id = p_place;
    if c.id is null then raise exception 'Գույքագրումը չկա'; end if;
    if c.status = 'closed' then raise exception 'Փակված է. փոխել չի կարելի'; end if;
  end if;
  select * into prev from stock_counts where place_id = p_place and status = 'closed' order by closed_at desc limit 1;
  since := coalesce(prev.closed_at, '-infinity'::timestamptz);
  select coalesce(jsonb_agg(l || jsonb_build_object(
      'base', case when prev.id is null then (l->>'actual')::numeric else
        coalesce((select (pl->>'actual')::numeric from jsonb_array_elements(prev.lines) pl where pl->>'key' = l->>'key'), 0)
        + coalesce((select sum(m.qty) from place_moves m where m.place_id = p_place and m.status = 'done' and m.created_at > since
                    and item_key(m.product_id, m.name) = l->>'key'), 0) end,
      'price', coalesce((select m.price from place_moves m where m.place_id = p_place and m.price is not null and item_key(m.product_id, m.name) = l->>'key' order by m.created_at desc limit 1),
                        (select p.price from products p where p.id = nullif(l->>'product_id', '')::uuid)),
      'expense', coalesce((select (cl->>'expense')::numeric from jsonb_array_elements(c.lines) cl where cl->>'key' = l->>'key'), (l->>'expense')::numeric, 0))), '[]')
    into ls from jsonb_array_elements(p_lines) l where l->>'actual' is not null and l->>'actual' <> '';
  if v_id is null then
    insert into stock_counts (place_id, status, lines, saved_at, log) values (p_place, 'saved', ls, now(),
      jsonb_build_array(jsonb_build_object('at', now(), 'by', auth.uid(), 'what', 'saved')))
      returning stock_counts.id into v_id;
  else
    update stock_counts set lines = ls, status = 'saved', saved_at = now(),
      log = log || jsonb_build_object('at', now(), 'by', auth.uid(), 'what', 'edited') where stock_counts.id = v_id;
  end if;
  perform push_to_users(array(select x.user_id from business_staff x join shops s on s.business_id = x.business_id where s.id = p_place and x.role = 'accountant' and x.user_id is not null),
    '📋 Գույքագրում՝ ' || (select name from shops where shops.id = p_place), 'Ստուգեք և փակեք', jsonb_build_object('shopId', p_place));
  return v_id;
end $$;

-- Ծախսը (ռեստորանի դեպքում)՝ հաշվետարը կամ տնօրենը
create or replace function set_count_expense(p_count uuid, p_expense jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare c stock_counts; s shops;
begin
  select * into c from stock_counts where id = p_count;
  select * into s from shops where id = c.place_id;
  if c.id is null or c.status = 'closed' or not (business_role(s.business_id) in ('owner', 'accountant') or (s.business_id is null and can_use_place(s.id))) then
    raise exception 'Չեք կարող';
  end if;
  update stock_counts set
    lines = (select jsonb_agg(l || jsonb_build_object('expense', coalesce((p_expense ->> (l->>'key'))::numeric, (l->>'expense')::numeric, 0))) from jsonb_array_elements(lines) l),
    log = log || jsonb_build_object('at', now(), 'by', auth.uid(), 'what', 'expense')
    where id = p_count;
end $$;

-- Փակել. հաշվետարը (կամ տնօրենը, եթե հաշվետար չկա) → այլևս չի փոխվում → արդյունքը տնօրենին և խանութին
create or replace function close_count(p_count uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c stock_counts; s shops; r text; diff numeric;
begin
  select * into c from stock_counts where id = p_count and status = 'saved';
  select * into s from shops where id = c.place_id;
  r := business_role(s.business_id);
  if c.id is null or not (r = 'accountant' or (r = 'owner' and not exists (select 1 from business_staff where business_id = s.business_id and role = 'accountant' and user_id is not null))
                          or (s.business_id is null and can_use_place(s.id))) then
    raise exception 'Փակում է հաշվետարը';
  end if;
  update stock_counts set status = 'closed', closed_at = now(), closed_by = auth.uid(),
    log = log || jsonb_build_object('at', now(), 'by', auth.uid(), 'what', 'closed') where id = p_count;
  select sum(((l->>'actual')::numeric - ((l->>'base')::numeric - coalesce((l->>'expense')::numeric, 0))) * coalesce((l->>'price')::numeric, 0)) into diff
    from jsonb_array_elements(c.lines) l;
  perform push_to_users(array(select owner from businesses where id = s.business_id union select user_id from shop_members where shop_id = s.id),
    '📋 Գույքագրումը փակված է՝ ' || s.name, 'Տարբերություն՝ ' || trim_scale(round(coalesce(diff, 0)))::text || ' ֏', jsonb_build_object('shopId', s.id));
end $$;

-- Թափոն ըստ օրերի (գծապատկերի համար)
create or replace function waste_by_day(p_place uuid, p_days int default 30)
returns table (day date, qty numeric, amount numeric, items int)
language sql stable security definer set search_path = public as $$
  select m.created_at::date, -sum(m.qty), -sum(m.qty * coalesce(m.price, (select price from products p where p.id = m.product_id), 0)), count(*)::int
  from place_moves m where m.place_id = p_place and m.kind in ('waste', 'writeoff') and m.created_at > now() - make_interval(days => p_days) and can_use_place(p_place)
  group by 1 order by 1
$$;

-- Իրավունքներ
grant select on businesses, business_staff, business_requests, place_moves, internal_orders, stock_counts to authenticated;
revoke insert, update, delete on businesses, business_staff, business_requests, place_moves, internal_orders, stock_counts from anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['business_enable(uuid)', 'business_add_place(uuid, text, text, boolean)', 'business_join_shop(uuid, text)', 'answer_business_request(uuid, boolean)',
    'business_invite(uuid, text)', 'business_remove_staff(uuid)', 'my_businesses()', 'my_business_requests()', 'add_place_move(uuid, text, uuid, text, text, numeric, text, numeric)',
    'place_balance(uuid)', 'place_internal_order(uuid, jsonb)', 'issue_internal_order(uuid, jsonb)', 'cancel_internal_order(uuid)', 'send_return(uuid, jsonb, text)',
    'accept_return(bigint, numeric)', 'count_template(uuid)', 'save_count(uuid, uuid, jsonb)', 'set_count_expense(uuid, jsonb)', 'close_count(uuid)', 'waste_by_day(uuid, int)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
