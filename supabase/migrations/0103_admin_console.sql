-- SPEC §90. Նոր ադմին (համակարգչի համար). ընդհանուր առևտուր, բոլոր օգտատերերը, ֆիրմաներ, խանութներ, պատվերներ,
-- արգելափակում և գործողությունների մատյան։ Ամեն ինչ՝ միայն հարթակի ադմինին (is_platform_admin)։

-- 📜 Ադմինի գործողությունների մատյան (ով, ինչ, ում)
create table admin_actions (
  id bigint generated always as identity primary key,
  admin_id uuid not null default auth.uid(),
  action text not null,
  target uuid,
  note text,
  at timestamptz not null default now()
);
alter table admin_actions enable row level security;
revoke all on admin_actions from anon, authenticated;
grant select on admin_actions to authenticated;
create policy admin_actions_read on admin_actions for select to authenticated using (is_platform_admin());

create or replace function _admin_only() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
end $$;
revoke execute on function _admin_only() from public, anon, authenticated;

-- պատվերի գումարը (ինչպես հաշվետվությունում)
create or replace function _order_amount(p_order uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price, 0)), 0) from order_items i where i.order_id = p_order
$$;
revoke execute on function _order_amount(uuid) from public, anon, authenticated;

-- 📊 Ընդհանուր պատկեր p_days օրվա համար
create or replace function admin_overview(p_days int default 30) returns jsonb
language plpgsql security definer set search_path = public as $$
declare d0 date := (now() at time zone 'Asia/Yerevan')::date - greatest(least(p_days, 365), 1) + 1; res jsonb;
begin
  perform _admin_only();
  drop table if exists _ao;
  create temp table _ao on commit drop as
    select o.id, o.shop_id, o.firm_id, (o.created_at at time zone 'Asia/Yerevan')::date as day, _order_amount(o.id) as amt
    from orders o where o.created_at >= d0::timestamp at time zone 'Asia/Yerevan' and o.status <> 'returned';
  select jsonb_build_object(
    'from', d0,
    'users', (select count(*) from auth.users),
    'users_new', (select count(*) from auth.users where created_at >= d0::timestamp at time zone 'Asia/Yerevan'),
    'banned', (select count(*) from auth.users where banned_until > now()),
    'roles', jsonb_build_object(
      'firm', (select count(distinct user_id) from employees where active and user_id is not null),
      'manager', (select count(distinct user_id) from employees where active and role = 'manager'),
      'driver', (select count(*) from driver_profiles),
      'shop', (select count(distinct user_id) from shop_members),
      'business', (select count(*) from businesses),
      'freelancer', (select count(*) from freelancers)),
    'firms', (select count(*) from firms where archived_at is null and status = 'active'),
    'shops', (select count(*) from shops where archived_at is null and not coalesce(is_warehouse, false)),
    'links', (select count(*) from shop_firm_links where status = 'active'),
    'orders', (select count(*) from _ao),
    'amount', (select coalesce(sum(amt), 0) from _ao),
    'paid', (select coalesce(sum(amount), 0) from payments where undone_at is null and confirmed_at >= d0::timestamp at time zone 'Asia/Yerevan'),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', g.day, 'orders', coalesce(x.n, 0), 'amount', coalesce(x.a, 0)) order by g.day), '[]')
              from generate_series(d0, (now() at time zone 'Asia/Yerevan')::date, '1 day') g(day)
              left join (select day, count(*) n, sum(amt) a from _ao group by day) x on x.day = g.day),
    'top_firms', (select coalesce(jsonb_agg(t), '[]') from (select f.id, f.name, count(*) orders, sum(a.amt) amount from _ao a join firms f on f.id = a.firm_id group by f.id, f.name order by sum(a.amt) desc limit 10) t),
    'top_shops', (select coalesce(jsonb_agg(t), '[]') from (select s.id, s.name, count(*) orders, sum(a.amt) amount from _ao a join shops s on s.id = a.shop_id group by s.id, s.name order by sum(a.amt) desc limit 10) t)
  ) into res;
  return res;
end $$;
revoke execute on function admin_overview(int) from public, anon;
grant execute on function admin_overview(int) to authenticated;

-- 👥 Բոլոր գրանցված մարդիկ՝ դերերով և տեղերով
create or replace function admin_users(p_q text default '', p_role text default '')
returns table (user_id uuid, email text, name text, code text, roles text[], places text, created_at timestamptz, last_sign_in_at timestamptz, banned boolean, is_admin boolean)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform _admin_only();
  return query
  with base as (
    select u.id, u.email::text as email, u.created_at, u.last_sign_in_at, coalesce(u.banned_until > now(), false) as banned,
      coalesce((select e.name from employees e where e.user_id = u.id order by e.created_at limit 1),
               (select d.name from driver_profiles d where d.user_id = u.id),
               (select fr.name from freelancers fr where fr.user_id = u.id),
               u.raw_user_meta_data->>'name') as name,
      (select c.code from user_codes c where c.user_id = u.id) as code,
      array_remove(array[
        (select 'ֆիրմա · ' || string_agg(distinct e.role::text, ', ') from employees e where e.user_id = u.id and e.active),
        case when exists (select 1 from shop_members m where m.user_id = u.id) then 'խանութ' end,
        case when exists (select 1 from businesses b where b.owner = u.id) then 'բիզնես' end,
        case when exists (select 1 from driver_profiles d where d.user_id = u.id) then 'վարորդ' end,
        (select 'ազատ · ' || fr.kind from freelancers fr where fr.user_id = u.id),
        case when exists (select 1 from platform_admins a where a.user_id = u.id) then 'ադմին' end
      ], null) as roles,
      concat_ws(' · ',
        (select string_agg(distinct f.name, ', ') from employees e join firms f on f.id = e.firm_id where e.user_id = u.id and e.active),
        (select string_agg(distinct s.name, ', ') from shop_members m join shops s on s.id = m.shop_id where m.user_id = u.id)) as places,
      exists (select 1 from platform_admins a where a.user_id = u.id) as is_admin
    from auth.users u
  )
  select b.id, b.email, b.name, b.code, b.roles, nullif(b.places, ''), b.created_at, b.last_sign_in_at, b.banned, b.is_admin
  from base b
  where (coalesce(trim(p_q), '') = '' or concat_ws(' ', b.email, b.name, b.code, b.places) ilike '%' || trim(p_q) || '%')
    and (coalesce(p_role, '') = '' or (p_role = 'banned' and b.banned) or (p_role = 'none' and cardinality(b.roles) = 0)
         or exists (select 1 from unnest(b.roles) r where r like p_role || '%'))
  order by b.created_at desc
  limit 500;
end $$;
revoke execute on function admin_users(text, text) from public, anon;
grant execute on function admin_users(text, text) to authenticated;

-- ⛔ Արգելափակել / բացել մարդուն (մուտքը փակվում է)
create or replace function admin_set_banned(p_user uuid, p_banned boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin_only();
  if p_user = auth.uid() or exists (select 1 from platform_admins where user_id = p_user) then raise exception 'Ադմինին արգելափակել չի կարելի'; end if;
  update auth.users set banned_until = case when p_banned then 'infinity'::timestamptz end where id = p_user;
  if not found then raise exception 'Մարդը չի գտնվել'; end if;
  insert into admin_actions (action, target, note) values (case when p_banned then 'ban' else 'unban' end, p_user, p_note);
end $$;
revoke execute on function admin_set_banned(uuid, boolean, text) from public, anon;
grant execute on function admin_set_banned(uuid, boolean, text) to authenticated;

-- 🏭 Ֆիրմաներ՝ վերջին 30 օրվա առևտրով
create or replace function admin_firms(p_q text default '')
returns table (id uuid, name text, code text, tax_id text, status text, verified boolean, archived boolean, created_at timestamptz,
               staff bigint, clients bigint, orders bigint, amount numeric)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform _admin_only();
  return query
  select f.id, f.name, f.code, f.tax_id, f.status, coalesce(f.verified, false), f.archived_at is not null, f.created_at,
    (select count(*) from employees e where e.firm_id = f.id and e.active),
    (select count(*) from shop_firm_links l where l.firm_id = f.id and l.status = 'active'),
    (select count(*) from orders o where o.firm_id = f.id and o.status <> 'returned' and o.created_at > now() - interval '30 days'),
    (select coalesce(sum(_order_amount(o.id)), 0) from orders o where o.firm_id = f.id and o.status <> 'returned' and o.created_at > now() - interval '30 days')
  from firms f
  where coalesce(trim(p_q), '') = '' or concat_ws(' ', f.name, f.code, f.tax_id, f.legal_name) ilike '%' || trim(p_q) || '%'
  order by 12 desc, f.name
  limit 500;
end $$;
revoke execute on function admin_firms(text) from public, anon;
grant execute on function admin_firms(text) to authenticated;

-- 🏪 Խանութներ՝ վերջին 30 օրվա առևտրով
create or replace function admin_shops(p_q text default '')
returns table (id uuid, name text, code text, city text, district text, kind text, listed boolean, archived boolean, created_at timestamptz,
               members bigint, suppliers bigint, orders bigint, amount numeric)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform _admin_only();
  return query
  select s.id, s.name, s.code, s.city, s.district, s.kind, s.listed, s.archived_at is not null, s.created_at,
    (select count(*) from shop_members m where m.shop_id = s.id),
    (select count(*) from shop_firm_links l where l.shop_id = s.id and l.status = 'active'),
    (select count(*) from orders o where o.shop_id = s.id and o.status <> 'returned' and o.created_at > now() - interval '30 days'),
    (select coalesce(sum(_order_amount(o.id)), 0) from orders o where o.shop_id = s.id and o.status <> 'returned' and o.created_at > now() - interval '30 days')
  from shops s
  where not coalesce(s.is_warehouse, false)
    and (coalesce(trim(p_q), '') = '' or concat_ws(' ', s.name, s.code, s.tax_id, s.city, s.district) ilike '%' || trim(p_q) || '%')
  order by 13 desc, s.name
  limit 500;
end $$;
revoke execute on function admin_shops(text) from public, anon;
grant execute on function admin_shops(text) to authenticated;

-- 👁 Խանութը ցուցակում ցույց տալ / թաքցնել
create or replace function admin_set_listed(p_shop uuid, p_listed boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  perform _admin_only();
  update shops set listed = p_listed where id = p_shop;
  if not found then raise exception 'Խանութը չի գտնվել'; end if;
  insert into admin_actions (action, target) values (case when p_listed then 'shop_show' else 'shop_hide' end, p_shop);
end $$;
revoke execute on function admin_set_listed(uuid, boolean) from public, anon;
grant execute on function admin_set_listed(uuid, boolean) to authenticated;

-- 📦 Վերջին պատվերները ամբողջ հարթակում
create or replace function admin_orders(p_status text default '')
returns table (id uuid, created_at timestamptz, delivery_date date, status text, shop text, firm text, amount numeric)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform _admin_only();
  return query
  select o.id, o.created_at, o.delivery_date, o.status::text, s.name, f.name, _order_amount(o.id)
  from orders o join shops s on s.id = o.shop_id join firms f on f.id = o.firm_id
  where coalesce(p_status, '') = '' or o.status::text = p_status
  order by o.created_at desc
  limit 300;
end $$;
revoke execute on function admin_orders(text) from public, anon;
grant execute on function admin_orders(text) to authenticated;
