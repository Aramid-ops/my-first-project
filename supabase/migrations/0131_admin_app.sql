-- SPEC §137. «Մատակարար Ադմին»՝ առանձին ծրագիր։ Ադմինը տեսնում է ամեն ինչ, փողի թվերը չի փոխում,
-- բլոկավորում և պարգևատրում է։ Ադմինի բոլոր իրավունքները՝ միայն 2-րդ քայլից հետո (aal2, հեռախոսի կոդ)։

-- 1. Ադմին = platform_admins + aal2
create or replace function is_platform_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from platform_admins where user_id = (select auth.uid()))
     and coalesce((select auth.jwt()) ->> 'aal', '') = 'aal2'
$$;

-- ուղիղ ստուգումները (exists … platform_admins …) → is_platform_admin()
do $$
declare r record; d text; d0 text;
begin
  for r in select p.oid from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname <> 'is_platform_admin'
             and p.prosrc ~ 'exists \(select 1 from platform_admins where user_id = ' loop
    d := pg_get_functiondef(r.oid); d0 := d;
    d := regexp_replace(d, 'exists \(select 1 from platform_admins where user_id = (\(select auth\.uid\(\)\)|auth\.uid\(\))\)', 'is_platform_admin()', 'g');
    if d = d0 then raise exception 'platform_admins patch failed: %', r.oid::regprocedure; end if;
    execute d;
  end loop;
  -- KYC նկարներ (storage, միայն հեռավոր բազայում)
  if exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'kyc_read_own_or_admin') then
    execute $p$alter policy kyc_read_own_or_admin on storage.objects using (bucket_id = 'kyc' and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_platform_admin()))$p$;
  end if;
end $$;

-- 2. 📒 Մատյան. միայն ավելացվում է
create table if not exists admin_log (
  id bigint generated always as identity primary key,
  admin_id uuid default auth.uid(),   -- null՝ համակարգը (ոչ մարդ)
  action text not null,
  kind text,
  target uuid,
  target_name text,
  note text,
  data jsonb,
  at timestamptz not null default now()
);
create index if not exists admin_log_at on admin_log (at desc);
create index if not exists admin_log_target on admin_log (target, at desc);
alter table admin_log enable row level security;
revoke all on admin_log from public, anon, authenticated;
create or replace function admin_log_frozen() returns trigger language plpgsql as $$
begin raise exception 'Մատյանը չի փոխվում և չի ջնջվում'; end $$;
drop trigger if exists admin_log_frozen on admin_log;
create trigger admin_log_frozen before update or delete or truncate on admin_log for each statement execute function admin_log_frozen();

create or replace function _admin_name(p_kind text, p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'shop' then (select name from shops where id = p_id)
    when 'firm' then (select name from firms where id = p_id)
    when 'product' then (select p.name || ' · ' || f.name from products p join firms f on f.id = p.firm_id where p.id = p_id)
    when 'user' then coalesce((select name from employees where user_id = p_id order by active desc, created_at desc limit 1),
                              (select name from driver_profiles where user_id = p_id),
                              (select coalesce(u.raw_user_meta_data->>'name', u.email)::text from auth.users u where u.id = p_id))
    else null end
$$;
revoke execute on function _admin_name(text, uuid) from public, anon, authenticated;

create or replace function _admin_log(p_action text, p_kind text, p_target uuid, p_note text, p_data jsonb default null) returns void
language sql security definer set search_path = public as $$
  insert into admin_log (action, kind, target, target_name, note, data)
  values (p_action, p_kind, p_target, _admin_name(p_kind, p_target), nullif(trim(p_note), ''), p_data)
$$;
revoke execute on function _admin_log(text, text, uuid, text, jsonb) from public, anon, authenticated;

-- ադմինի գործողությունները → մատյան (ստուգման տողից հետո)
do $$
declare
  f record; d text; d0 text; args text;
  m constant text[] := array['decide_driver_verification', 'decide_firm_claim', 'decide_firm_activation', 'decide_ad_topup',
    'decide_health_cert', 'close_health_complaint', 'revoke_health', 'admin_set_setting', 'admin_set_product_category',
    'rename_category', 'delete_category', 'admin_suspend_firm', 'admin_block_product', 'admin_set_shield'];
begin
  for f in select p.oid, p.proname, p.proargnames, p.pronargs from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = any (m) loop
    select string_agg(format('%L, %I', a, a), ', ') into args from unnest(f.proargnames[1:f.pronargs]) a;
    d := pg_get_functiondef(f.oid); d0 := d;
    d := regexp_replace(d, '(if (auth\.uid\(\) is not null and )?not is_platform_admin\(\) then\s+raise exception ''[^'']*'';\s*end if;)',
      '\1' || E'\n  perform _admin_log(' || quote_literal(f.proname) || ', null, null, null, jsonb_build_object(' || coalesce(args, '') || '));');
    if d = d0 then raise exception 'admin log patch failed: %', f.proname; end if;
    execute d;
  end loop;
end $$;

-- կատեգորիաների աղյուսակներ (ադմինը գրում է ուղիղ)
create or replace function categories_admin_log() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_platform_admin() then
    perform _admin_log(tg_table_name || '_' || lower(tg_op), null, null, null,
      case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end);
  end if;
  return null;
end $$;
drop trigger if exists categories_admin_log on categories;
create trigger categories_admin_log after insert or delete on categories for each row execute function categories_admin_log();
drop trigger if exists category_keywords_admin_log on category_keywords;
create trigger category_keywords_admin_log after insert or delete on category_keywords for each row execute function categories_admin_log();

-- միավորներ՝ մատյանում
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('admin_adjust_points(text, uuid, integer, text)'::regprocedure); d0 := d;
  d := regexp_replace(d, '(if not is_platform_admin\(\) then raise exception ''[^'']*''; end if;)',
    '\1' || E'\n  perform _admin_log(''points'', p_kind, p_id, p_note, jsonb_build_object(''delta'', p_delta));');
  if d = d0 then raise exception 'admin_adjust_points patch failed'; end if;
  execute d;
end $$;

-- 3. 🚫 Բլոկավորում
alter table shops add column if not exists blocked_until timestamptz;
alter table shops add column if not exists blocked_note text;
create table if not exists user_blocks (
  user_id uuid primary key,
  until timestamptz not null,
  note text not null,
  at timestamptz not null default now()
);
alter table user_blocks enable row level security;
revoke all on user_blocks from public, anon, authenticated;

-- բլոկավորված խանութը պատվեր չի ստեղծում (բոլոր ճանապարհներով)
create or replace function orders_shop_blocked() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (select blocked_until from shops where id = new.shop_id) > now() then
    raise exception 'Խանութը ժամանակավոր փակ է՝ %', coalesce((select blocked_note from shops where id = new.shop_id), '');
  end if;
  return new;
end $$;
drop trigger if exists orders_shop_blocked on orders;
create trigger orders_shop_blocked before insert on orders for each row execute function orders_shop_blocked();

-- ավտոմատ պատվերը՝ բաց թողնել (մյուս խանութների պատվերները չկանգնեն)
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('auto_orders_tick()'::regprocedure); d0 := d;
  d := replace(d, 'for a in select * from auto_orders where active loop',
    'for a in select * from auto_orders x where x.active and not coalesce((select s.blocked_until > now() from shops s where s.id = x.shop_id), false) loop');
  if d = d0 then raise exception 'auto_orders_tick patch failed'; end if;
  execute d;
end $$;

-- p_days. 0՝ բացել, -1՝ ընդմիշտ (100 տարի)
create or replace function admin_block(p_kind text, p_id uuid, p_days int, p_note text default null) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare till timestamptz := case when p_days < 0 then now() + interval '100 years' when p_days > 0 then now() + make_interval(days => p_days) end;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if p_days <> 0 and coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  if p_kind = 'shop' then
    update shops set blocked_until = till, blocked_note = case when till is not null then trim(p_note) end where id = p_id;
    if not found then raise exception 'Չգտնվեց'; end if;
    perform push_to_users(array(select user_id from shop_members where shop_id = p_id),
      case when till is null then '✓ Խանութը նորից բաց է' else '🚫 Խանութը ժամանակավոր փակ է' end, coalesce(trim(p_note), ''), '{}'::jsonb);
  elsif p_kind = 'firm' then
    perform admin_suspend_firm(p_id, case when p_days < 0 then 36500 else greatest(p_days, 0) end, p_note);
  elsif p_kind = 'product' then
    perform admin_block_product(p_id, p_days <> 0, p_note);
  elsif p_kind = 'user' then
    if p_id = (select auth.uid()) then raise exception 'Ինքներդ ձեզ չեք կարող բլոկավորել'; end if;
    update auth.users set banned_until = till where id = p_id;
    if not found then raise exception 'Չգտնվեց'; end if;
    if till is null then delete from user_blocks where user_id = p_id;
    else
      insert into user_blocks (user_id, until, note) values (p_id, till, trim(p_note))
        on conflict (user_id) do update set until = excluded.until, note = excluded.note, at = now();
      delete from auth.refresh_tokens where user_id = p_id::text;
      delete from auth.sessions where user_id = p_id;
    end if;
  elsif p_kind = 'ad' then
    if p_days = 0 then raise exception 'Գովազդը միացնում է ֆիրման'; end if;
    update firms set featured_until = am_today() - 1 where id = p_id and featured_until >= am_today();
    if not found then raise exception 'Գովազդը միացված չէ'; end if;
    perform push_to_users(array(select user_id from employees where firm_id = p_id and role in ('admin', 'manager') and active and user_id is not null),
      '📣 Գովազդն անջատված է', trim(p_note), '{}'::jsonb);
  else raise exception 'Անհայտ տեսակ'; end if;
  if p_kind not in ('firm', 'product') then  -- դրանք գրանցում են իրենց ֆունկցիաները
    perform _admin_log(case when p_days = 0 then 'unblock' else 'block' end, p_kind, p_id, p_note, jsonb_build_object('days', p_days));
  end if;
  return till;
end $$;
revoke execute on function admin_block(text, uuid, int, text) from public, anon;
grant execute on function admin_block(text, uuid, int, text) to authenticated;

-- 4. 🏆 Պարգևներ
create table if not exists rewards (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('shop', 'firm', 'user')),
  subject uuid not null,
  message text not null check (length(trim(message)) between 2 and 300),
  badge text check (length(badge) <= 60),
  badge_until date,
  points int not null default 0 check (points >= 0),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists rewards_subject on rewards (kind, subject, created_at desc);
alter table rewards enable row level security;
revoke all on rewards from public, anon, authenticated;
grant select on rewards to authenticated;
create policy rewards_read on rewards for select to authenticated using (
  (kind = 'user' and subject = (select auth.uid()))
  or (kind = 'shop' and subject in (select shop_id from shop_members where user_id = (select auth.uid())))
  or (kind = 'firm' and is_firm_admin(subject))
  or is_platform_admin());

create or replace function admin_reward(p_kind text, p_id uuid, p_message text, p_badge text default null, p_points int default 0) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; nm text := _admin_name(p_kind, p_id);
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if p_kind not in ('shop', 'firm', 'user') or nm is null then raise exception 'Չգտնվեց'; end if;
  if coalesce(length(trim(p_message)), 0) < 2 then raise exception 'Գրեք խոսքը'; end if;
  if coalesce(p_points, 0) < 0 then raise exception 'Միավորը՝ միայն ավելացնել'; end if;
  insert into rewards (kind, subject, message, badge, badge_until, points)
    values (p_kind, p_id, trim(p_message), nullif(trim(p_badge), ''), case when nullif(trim(p_badge), '') is not null then am_today() + 30 end, coalesce(p_points, 0))
    returning id into rid;
  if coalesce(p_points, 0) > 0 then
    insert into scores (kind, id, points) values (p_kind, p_id, setting_int('points', 'start')) on conflict do nothing;
    update scores set points = points + p_points, updated_at = now() where kind = p_kind and id = p_id;
    insert into score_events (kind, subject, delta, reason, ref, by_user, note) values (p_kind, p_id, p_points, 'admin', 'reward:' || rid, auth.uid(), trim(p_message));
  end if;
  perform push_to_users(
    case p_kind when 'user' then array[p_id]
      when 'shop' then array(select user_id from shop_members where shop_id = p_id)
      else array(select user_id from employees where firm_id = p_id and role in ('admin', 'manager') and active and user_id is not null) end,
    '🏆 Շնորհակալություն «Մատակարար»-ից', trim(p_message), '{}'::jsonb);
  perform _admin_log('reward', p_kind, p_id, p_message, jsonb_build_object('badge', p_badge, 'points', p_points));
  return rid;
end $$;
revoke execute on function admin_reward(text, uuid, text, text, int) from public, anon;
grant execute on function admin_reward(text, uuid, text, text, int) to authenticated;

-- հավելվածը՝ չտեսնված պարգևները (անիմացիա) և գործող նշանը
create or replace function my_rewards() returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select r.* from rewards r where
      (r.kind = 'user' and r.subject = (select auth.uid()))
      or (r.kind = 'shop' and r.subject in (select shop_id from shop_members where user_id = (select auth.uid())))
      or (r.kind = 'firm' and r.subject = (my_employee()).firm_id and is_firm_admin(r.subject))
  )
  select jsonb_build_object(
    'new', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'message', message, 'badge', badge, 'points', points) order by created_at) from mine where seen_at is null), '[]'),
    'badge', (select badge from mine where badge is not null and badge_until >= am_today() order by created_at desc limit 1))
$$;
revoke execute on function my_rewards() from public, anon;
grant execute on function my_rewards() to authenticated;

create or replace function reward_seen(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update rewards r set seen_at = now() where r.id = p_id and r.seen_at is null and (
    (r.kind = 'user' and r.subject = (select auth.uid()))
    or (r.kind = 'shop' and r.subject in (select shop_id from shop_members where user_id = (select auth.uid())))
    or (r.kind = 'firm' and is_firm_admin(r.subject)))
$$;
revoke execute on function reward_seen(uuid) from public, anon;
grant execute on function reward_seen(uuid) to authenticated;

-- 5. 📣 Գովազդի ցուցադրում և սեղմում (մեկ խանութ, մեկ ֆիրմա, մեկ օր)
create table if not exists ad_events (
  firm_id uuid not null references firms (id) on delete cascade,
  shop_id uuid not null references shops (id) on delete cascade,
  day date not null,
  kind text not null check (kind in ('view', 'click')),
  primary key (firm_id, day, shop_id, kind)
);
alter table ad_events enable row level security;
revoke all on ad_events from public, anon, authenticated;
alter table firms add column if not exists ad_started_at date;
update firms f set ad_started_at = coalesce(
    (select min(m.created_at at time zone 'Asia/Yerevan')::date from ad_moves m where m.firm_id = f.id and m.reason = 'ad' and m.created_at > (f.featured_until - 120)::timestamp),
    f.featured_until - 30)
  where f.featured_until >= am_today() and f.ad_started_at is null;
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('buy_ad(integer)'::regprocedure); d0 := d;
  d := replace(d, 'update firms set featured_until =',
    'update firms set ad_started_at = case when featured_until is null or featured_until < am_today() then am_today() else coalesce(ad_started_at, am_today()) end, featured_until =');
  if d = d0 then raise exception 'buy_ad patch failed'; end if;
  execute d;
end $$;

create or replace function ad_track(p_firms uuid[], p_kind text) returns void
language sql security definer set search_path = public as $$
  insert into ad_events (firm_id, shop_id, day, kind)
  select f.id, s.shop_id, am_today(), p_kind
  from firms f
  cross join (select shop_id from shop_members where user_id = (select auth.uid()) limit 1) s
  where f.id = any (p_firms[1:50]) and f.featured_until >= am_today() and p_kind in ('view', 'click')
  on conflict do nothing
$$;
revoke execute on function ad_track(uuid[], text) from public, anon;
grant execute on function ad_track(uuid[], text) to authenticated;

-- 6. Հաշվարկներ
create index if not exists orders_created_at on orders (created_at);
create index if not exists score_events_kind_at on score_events (kind, at);
create index if not exists shop_firm_links_created on shop_firm_links (created_at);

create or replace function _order_amounts(p_from timestamptz, p_to timestamptz default 'infinity')
returns table (id uuid, shop_id uuid, firm_id uuid, status order_status, created_at timestamptz, amt numeric)
language sql stable security definer set search_path = public as $$
  select o.id, o.shop_id, o.firm_id, o.status, o.created_at,
    coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price)), 0)
  from orders o left join order_items i on i.order_id = o.id
  where o.created_at >= p_from and o.created_at < p_to
  group by o.id
$$;
revoke execute on function _order_amounts(timestamptz, timestamptz) from public, anon, authenticated;

-- պարտք ըստ զույգի (խանութ, ֆիրմա)
create or replace function _admin_debts() returns table (shop_id uuid, firm_id uuid, debt numeric)
language sql stable security definer set search_path = public as $$
  with d as (
    select o.shop_id, o.firm_id, sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price)) amt
    from orders o join order_items i on i.order_id = o.id where o.status = 'delivered' group by 1, 2
  ), r as (
    select o.shop_id, o.firm_id, sum(x.amount) amt from order_issues x join orders o on o.id = x.order_id where x.status = 'picked' group by 1, 2
  ), p as (
    select shop_id, firm_id, sum(amount) amt from payments where confirmed_at is not null and undone_at is null group by 1, 2
  )
  select d.shop_id, d.firm_id, d.amt - coalesce(r.amt, 0) - coalesce(p.amt, 0)
  from d left join r using (shop_id, firm_id) left join p using (shop_id, firm_id)
$$;
revoke execute on function _admin_debts() from public, anon, authenticated;

create or replace function admin_overview() returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  t0 timestamptz := (am_today())::timestamp at time zone 'Asia/Yerevan';
  m30 timestamptz := t0 - interval '29 days';
  res jsonb;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  drop table if exists _o, _i, _d;
  create temp table _o on commit drop as select * from _order_amounts(t0 - interval '12 weeks' - interval '6 days');
  create temp table _i on commit drop as
    select i.product_id, o.firm_id, o.created_at, i.price, coalesce(i.actual_qty, i.sent_qty, i.qty) q,
      coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price) amt
    from orders o join order_items i on i.order_id = o.id
    where o.created_at >= t0 - interval '60 days' and o.status <> 'returned';
  create temp table _d on commit drop as select * from _admin_debts();
  select jsonb_build_object(
    'people', jsonb_build_object(
      'shops', (select count(*) from shops where archived_at is null and not coalesce(is_warehouse, false)),
      'shops_new', (select count(*) from shops where archived_at is null and not coalesce(is_warehouse, false) and created_at >= m30),
      'firms', (select count(*) from firms where archived_at is null),
      'firms_new', (select count(*) from firms where archived_at is null and created_at >= m30),
      'employees', (select count(*) from employees where active and user_id is not null),
      'employees_new', (select count(*) from employees where active and user_id is not null and created_at >= m30),
      'drivers', (select count(*) from driver_profiles) + (select count(*) from employees where active and role = 'driver'),
      'drivers_new', (select count(*) from driver_profiles where created_at >= m30) + (select count(*) from employees where active and role = 'driver' and created_at >= m30),
      'users', (select count(*) from auth.users),
      'roles', (select coalesce(jsonb_object_agg(k, n), '{}') from (
        select case when role = 'staff' then coalesce(nullif(department, ''), 'staff') else role::text end k, count(*) n
        from employees where active and user_id is not null group by 1) x)),
    'trade', jsonb_build_object(
      'today', (select jsonb_build_object('n', count(*), 'sum', coalesce(sum(amt), 0)) from _o where created_at >= t0 and status <> 'returned'),
      'week', (select jsonb_build_object('n', count(*), 'sum', coalesce(sum(amt), 0)) from _o where created_at >= t0 - interval '6 days' and status <> 'returned'),
      'month', (select jsonb_build_object('n', count(*), 'sum', coalesce(sum(amt), 0)) from _o where created_at >= m30 and status <> 'returned'),
      'prev', (select jsonb_build_object('n', count(*), 'sum', coalesce(sum(amt), 0)) from _o where created_at >= m30 - interval '30 days' and created_at < m30 and status <> 'returned'),
      'returned_pct', (select round(100.0 * count(*) filter (where status = 'returned') / nullif(count(*), 0), 1) from _o where created_at >= m30),
      'weeks', (select jsonb_agg(jsonb_build_object('from', w::date, 'sum', coalesce((select sum(amt) from _o where status <> 'returned' and created_at >= w and created_at < w + interval '7 days'), 0),
          'ads', exists (select 1 from ad_moves m where m.reason = 'ad' and m.created_at < w + interval '7 days' and m.created_at + make_interval(days => coalesce(m.days, 0)) > w)) order by w)
        from generate_series(t0 - interval '11 weeks' - interval '6 days', t0 - interval '6 days', interval '7 days') w)),
    'top_products', (select coalesce(jsonb_agg(x order by x.sum desc), '[]') from (
        select p.id, p.name, f.name firm, p.unit, round(sum(i.amt)) sum, sum(i.q) qty
        from _i i join products p on p.id = i.product_id join firms f on f.id = p.firm_id
        where i.created_at >= m30 group by p.id, f.name order by 5 desc limit 10) x),
    'top_categories', (select coalesce(jsonb_agg(x order by x.sum desc), '[]') from (
        select coalesce(nullif(p.category, ''), 'Այլ') name, round(sum(i.amt)) sum
        from _i i join products p on p.id = i.product_id where i.created_at >= m30 group by 1 order by 2 desc limit 8) x),
    'top_firms', (select coalesce(jsonb_agg(x order by x.sum desc), '[]') from (
        select f.id, f.name, round(sum(o.amt)) sum, count(*) n from _o o join firms f on f.id = o.firm_id
        where o.created_at >= m30 and o.status <> 'returned' group by f.id order by 3 desc limit 10) x),
    'top_shops', (select coalesce(jsonb_agg(x order by x.sum desc), '[]') from (
        select s.id, s.name, s.district, round(sum(o.amt)) sum, count(*) n from _o o join shops s on s.id = o.shop_id
        where o.created_at >= m30 and o.status <> 'returned' group by s.id order by 4 desc limit 10) x),
    'top_districts', (select coalesce(jsonb_agg(x order by x.sum desc), '[]') from (
        select coalesce(nullif(s.district, ''), '—') name, round(sum(o.amt)) sum from _o o join shops s on s.id = o.shop_id
        where o.created_at >= m30 and o.status <> 'returned' group by 1 order by 2 desc limit 8) x),
    -- գնաճ. վերջին 14 օրվա միջին գինը՝ 31–60 օր առաջվա համեմատ (նույն ապրանք)
    'inflation', (with ch as (
        select i.product_id, i.firm_id,
          sum(i.price * i.q) filter (where i.created_at >= t0 - interval '13 days') / nullif(sum(i.q) filter (where i.created_at >= t0 - interval '13 days'), 0) now_p,
          sum(i.price * i.q) filter (where i.created_at < t0 - interval '30 days') / nullif(sum(i.q) filter (where i.created_at < t0 - interval '30 days'), 0) old_p,
          sum(i.amt) filter (where i.created_at >= t0 - interval '13 days') w
        from _i i group by 1, 2
      ), c as (select ch.*, round(100 * (now_p / old_p - 1), 1) pct from ch where now_p > 0 and old_p > 0)
      select jsonb_build_object(
        'avg', (select round(sum(pct * w) / nullif(sum(w), 0), 1) from c),
        'up', coalesce((select jsonb_agg(x) from (select p.name, f.name firm, f.id firm_id, c.pct from c join products p on p.id = c.product_id join firms f on f.id = c.firm_id where c.pct > 0 order by c.pct desc limit 8) x), '[]'),
        'down', coalesce((select jsonb_agg(x) from (select p.name, f.name firm, f.id firm_id, c.pct from c join products p on p.id = c.product_id join firms f on f.id = c.firm_id where c.pct < 0 order by c.pct limit 5) x), '[]'),
        'firms', coalesce((select jsonb_agg(x order by x.pct desc) from (select f.id, f.name, round(sum(c.pct * c.w) / nullif(sum(c.w), 0), 1) pct, count(*) n from c join firms f on f.id = c.firm_id group by f.id) x), '[]'))),
    'trust', jsonb_build_object(
      'best', coalesce((select jsonb_agg(x) from (select f.id, f.name, s.trust, s.gold,
          (select round(100.0 * count(*) filter (where o.status = 'returned') / nullif(count(*), 0), 1) from orders o where o.firm_id = f.id and o.created_at > now() - interval '90 days') returned_pct
        from scores s join firms f on f.id = s.id where s.kind = 'firm' and s.trust is not null and f.archived_at is null order by s.trust desc limit 6) x), '[]'),
      'worst', coalesce((select jsonb_agg(x) from (select f.id, f.name, s.trust, s.gold,
          (select round(100.0 * count(*) filter (where o.status = 'returned') / nullif(count(*), 0), 1) from orders o where o.firm_id = f.id and o.created_at > now() - interval '90 days') returned_pct
        from scores s join firms f on f.id = s.id where s.kind = 'firm' and s.trust is not null and s.trust < 60 and f.archived_at is null order by s.trust limit 6) x), '[]')),
    'debts', jsonb_build_object(
      'total', (select coalesce(round(sum(debt)), 0) from _d where debt > 0),
      'overdue', (select coalesce(round(sum(overdue)), 0) from overdue_debts()),
      'top', coalesce((select jsonb_agg(x) from (select s.id, s.name, round(sum(d.debt)) debt from _d d join shops s on s.id = d.shop_id where d.debt > 0 group by s.id order by 3 desc limit 6) x), '[]')),
    'discounts', (select jsonb_build_object('links', count(*), 'firms', count(distinct firm_id), 'avg', round(avg(discount_pct), 1),
        'top', coalesce((select jsonb_agg(x) from (select f.id, f.name, count(*) n, round(avg(l.discount_pct), 1) avg from shop_firm_links l join firms f on f.id = l.firm_id
          where l.discount_pct > 0 and l.status = 'active' group by f.id order by 3 desc limit 6) x), '[]'))
      from shop_firm_links where discount_pct > 0 and status = 'active'),
    'work', jsonb_build_object(
      'by', (select coalesce(jsonb_object_agg(reason, n), '{}') from (select reason, count(*) n from score_events where kind = 'user' and at >= m30
          and reason in ('accept_order', 'packed', 'invoice', 'payment_confirm', 'driver_delivered', 'crew_done', 'stock_count', 'return_received') group by 1) x),
      'idle', (select count(*) from employees e where e.active and e.user_id is not null and e.created_at < m30
          and not exists (select 1 from score_events s where s.kind = 'user' and s.subject = e.user_id and s.at >= m30))),
    'ads', jsonb_build_object(
      'active', (select count(*) from firms where featured_until >= am_today()),
      'income', (select coalesce(-sum(delta), 0) from ad_moves where reason = 'ad' and created_at >= m30)),
    'queues', jsonb_build_object(
      'drivers', (select count(*) from driver_profiles where verification_status = 'pending'),
      'firms', (select count(*) from firm_claims where status = 'pending') + (select count(*) from firms where not verified and verification_paid_at is not null and archived_at is null)
        + (select count(*) from ad_topups where status = 'pending'),
      'heart', (select count(*) from health_certs where status = 'pending') + (select count(*) from health_complaints where status = 'open')),
    'feed', (select coalesce(jsonb_agg(x order by x.at desc), '[]') from (
      (select created_at at, 'shop' kind, id, '🏪 Նոր խանութ՝ ' || name txt from shops order by created_at desc limit 8)
      union all (select created_at, 'firm', id, '🏭 Նոր ֆիրմա՝ ' || name from firms order by created_at desc limit 5)
      union all (select o.created_at, 'order', o.shop_id, '🛒 Պատվեր ' || to_char(round(o.amt), 'FM999G999G999') || ' ֏ · ' || f.name || ' → ' || s.name
                 from _o o join firms f on f.id = o.firm_id join shops s on s.id = o.shop_id order by o.created_at desc limit 10)
      union all (select m.created_at, 'firm', m.firm_id, '📣 Գովազդ ' || m.days || ' օր · ' || f.name from ad_moves m join firms f on f.id = m.firm_id where m.reason = 'ad' order by m.created_at desc limit 5)
      union all (select c.created_at, 'product', c.product_id, '🚩 Բողոք՝ ' || p.name from health_complaints c join products p on p.id = c.product_id order by c.created_at desc limit 5)
      order by 1 desc limit 15) x)
  ) into res;
  return res;
end $$;
revoke execute on function admin_overview() from public, anon;
grant execute on function admin_overview() to authenticated;

-- 7. 🔎 Որոնում և քարտեր
create or replace function admin_search(p_q text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare q text := '%' || trim(coalesce(p_q, '')) || '%';
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if length(trim(coalesce(p_q, ''))) < 2 then return '[]'; end if;
  return coalesce((select jsonb_agg(x) from (
    (select 'shop' kind, s.id, s.name, concat_ws(' · ', s.kind, s.district, s.code, s.phone) sub, s.blocked_until > now() blocked from shops s
      where s.name ilike q or s.code ilike q or s.phone ilike q or s.tax_id ilike q or s.legal_name ilike q order by s.name limit 15)
    union all
    (select 'firm', f.id, f.name, concat_ws(' · ', f.code, f.tax_id, f.phone), f.suspended_until > now() from firms f
      where f.name ilike q or f.code ilike q or f.tax_id ilike q or f.legal_name ilike q or f.phone ilike q order by f.name limit 15)
    union all
    (select 'user', u.id, coalesce((select e.name from employees e where e.user_id = u.id order by e.active desc limit 1), (select d.name from driver_profiles d where d.user_id = u.id), u.raw_user_meta_data->>'name', u.email)::text,
        u.email::text, u.banned_until > now() from auth.users u
      where u.email ilike q or u.raw_user_meta_data->>'name' ilike q
        or exists (select 1 from employees e where e.user_id = u.id and (e.name ilike q or e.phone ilike q))
        or exists (select 1 from driver_profiles d where d.user_id = u.id and (d.name ilike q or d.phone ilike q))
        or exists (select 1 from user_codes c where c.user_id = u.id and c.code ilike q)
      limit 15)
  ) x), '[]');
end $$;
revoke execute on function admin_search(text) from public, anon;
grant execute on function admin_search(text) to authenticated;

create or replace function _admin_history(p_kind text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'log', coalesce((select jsonb_agg(x order by x.at desc) from (select l.at, l.action, l.note, l.data from admin_log l where l.target = p_id order by l.at desc limit 30) x), '[]'),
    'rewards', coalesce((select jsonb_agg(x order by x.created_at desc) from (select created_at, message, badge, badge_until, points, seen_at from rewards where kind = p_kind and subject = p_id order by created_at desc limit 20) x), '[]'),
    'points', coalesce((select jsonb_agg(x order by x.at desc) from (select at, delta, reason, note from score_events where kind = p_kind and subject = p_id order by at desc limit 30) x), '[]'),
    'score', (select jsonb_build_object('points', points, 'up', up, 'down', down, 'trust', trust, 'gold', gold) from scores where kind = p_kind and id = p_id),
    'level', subject_level(p_kind, p_id),
    'downs', coalesce((select jsonb_agg(x order by x.created_at desc) from (select r.created_at, r.reason from ratings r where r.kind = p_kind and r.subject = p_id and not r.up order by r.created_at desc limit 10) x), '[]'))
$$;
revoke execute on function _admin_history(text, uuid) from public, anon, authenticated;

create or replace function admin_shop(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s shops; m30 timestamptz := now() - interval '30 days';
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  select * into s from shops where id = p_id;
  if s.id is null then raise exception 'Չգտնվեց'; end if;
  drop table if exists _so;
  create temp table _so on commit drop as select o.*, (select coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price)), 0) from order_items i where i.order_id = o.id) amt
    from orders o where o.shop_id = p_id;
  return jsonb_build_object(
    'shop', jsonb_build_object('id', s.id, 'name', s.name, 'kind', s.kind, 'district', s.district, 'address', s.address, 'phone', s.phone,
      'code', s.code, 'tax_id', s.tax_id, 'legal_name', s.legal_name, 'created_at', s.created_at, 'listed', s.listed, 'archived_at', s.archived_at,
      'blocked_until', s.blocked_until, 'blocked_note', s.blocked_note, 'verified', is_verified('shop', s.id), 'addr_checked_at', s.addr_checked_at),
    'month', (select jsonb_build_object('n', count(*), 'sum', coalesce(round(sum(amt)), 0)) from _so where created_at >= m30 and status <> 'returned'),
    'all', (select jsonb_build_object('n', count(*), 'sum', coalesce(round(sum(amt)), 0), 'returned', count(*) filter (where status = 'returned')) from _so),
    'debt', (select coalesce(round(sum(debt) filter (where debt > 0)), 0) from _admin_debts() where shop_id = p_id),
    'overdue', (select coalesce(round(sum(overdue)), 0) from overdue_debts() where shop_id = p_id),
    'suppliers', coalesce((select jsonb_agg(x order by x.month desc) from (
      select f.id, f.name, l.status, l.discount_pct, l.credit_limit, l.payment_days, l.created_at,
        (select coalesce(round(sum(amt)), 0) from _so where firm_id = f.id and created_at >= m30 and status <> 'returned') as month,
        (select round(debt) from _admin_debts() d where d.shop_id = p_id and d.firm_id = f.id) debt,
        (select round(overdue) from overdue_debts() d where d.shop_id = p_id and d.firm_id = f.id) overdue
      from shop_firm_links l join firms f on f.id = l.firm_id where l.shop_id = p_id) x), '[]'),
    'orders', coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select o.id, o.order_no, o.created_at, o.delivery_date, o.status, round(o.amt) amt, f.name firm from _so o join firms f on f.id = o.firm_id order by o.created_at desc limit 20) x), '[]'),
    'people', coalesce((select jsonb_agg(x) from (
      select u.id, coalesce(u.raw_user_meta_data->>'name', u.email)::text name, u.email::text email, u.last_sign_in_at, u.banned_until
      from shop_members m join auth.users u on u.id = m.user_id where m.shop_id = p_id) x), '[]'),
    'history', _admin_history('shop', p_id));
end $$;
revoke execute on function admin_shop(uuid) from public, anon;
grant execute on function admin_shop(uuid) to authenticated;

create or replace function admin_firm(p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare f firms; m30 timestamptz := now() - interval '30 days';
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  select * into f from firms where id = p_id;
  if f.id is null then raise exception 'Չգտնվեց'; end if;
  drop table if exists _fo;
  create temp table _fo on commit drop as select o.*, (select coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price)), 0) from order_items i where i.order_id = o.id) amt
    from orders o where o.firm_id = p_id;
  return jsonb_build_object(
    'firm', jsonb_build_object('id', f.id, 'name', f.name, 'code', f.code, 'tax_id', f.tax_id, 'legal_name', f.legal_name, 'phone', f.phone,
      'address', f.address, 'created_at', f.created_at, 'status', f.status, 'verified', f.verified, 'archived_at', f.archived_at,
      'suspended_until', f.suspended_until, 'suspended_note', f.suspended_note, 'featured_until', f.featured_until, 'ad_started_at', f.ad_started_at,
      'ad_balance', (select coalesce(sum(delta), 0) from ad_moves where firm_id = p_id), 'director', firm_has_director(p_id)),
    'month', (select jsonb_build_object('n', count(*), 'sum', coalesce(round(sum(amt)), 0)) from _fo where created_at >= m30 and status <> 'returned'),
    'all', (select jsonb_build_object('n', count(*), 'sum', coalesce(round(sum(amt)), 0), 'returned', count(*) filter (where status = 'returned')) from _fo),
    'shops', (select jsonb_build_object('active', count(*) filter (where status = 'active'), 'all', count(*), 'discount', count(*) filter (where discount_pct > 0 and status = 'active'),
        'avg_discount', round(avg(discount_pct) filter (where discount_pct > 0 and status = 'active'), 1)) from shop_firm_links where firm_id = p_id),
    'debt', (select coalesce(round(sum(debt) filter (where debt > 0)), 0) from _admin_debts() where firm_id = p_id),
    'overdue', (select coalesce(round(sum(overdue)), 0) from overdue_debts() where firm_id = p_id),
    'products', (select jsonb_build_object('all', count(*) filter (where deleted_at is null), 'blocked', count(*) filter (where blocked_at is not null)) from products where firm_id = p_id),
    'top_products', coalesce((select jsonb_agg(x order by x.sum desc) from (
      select p.id, p.name, p.price, p.blocked_at, round(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price))) sum
      from _fo o join order_items i on i.order_id = o.id join products p on p.id = i.product_id
      where o.created_at >= m30 and o.status <> 'returned' group by p.id order by 5 desc limit 10) x), '[]'),
    'team', coalesce((select jsonb_agg(x order by x.active desc, x.work desc) from (
      select e.id, e.user_id, e.name, e.role, e.department, e.active, e.phone, u.last_sign_in_at, u.banned_until,
        (select count(*) from score_events s where s.kind = 'user' and s.subject = e.user_id and s.at >= m30
          and s.reason in ('accept_order', 'packed', 'invoice', 'payment_confirm', 'driver_delivered', 'crew_done', 'stock_count', 'return_received')) work
      from employees e left join auth.users u on u.id = e.user_id where e.firm_id = p_id and (e.active or e.left_at > now() - interval '90 days')) x), '[]'),
    'orders', coalesce((select jsonb_agg(x order by x.created_at desc) from (
      select o.id, o.order_no, o.created_at, o.status, round(o.amt) amt, s.name shop from _fo o join shops s on s.id = o.shop_id order by o.created_at desc limit 20) x), '[]'),
    'ads', coalesce((select jsonb_agg(x order by x.created_at desc) from (select created_at, delta, reason, days from ad_moves where firm_id = p_id order by created_at desc limit 20) x), '[]'),
    'history', _admin_history('firm', p_id));
end $$;
revoke execute on function admin_firm(uuid) from public, anon;
grant execute on function admin_firm(uuid) to authenticated;

create or replace function admin_person(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare u auth.users;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  select * into u from auth.users where id = p_id;
  if u.id is null then raise exception 'Չգտնվեց'; end if;
  return jsonb_build_object(
    'user', jsonb_build_object('id', u.id, 'email', u.email, 'name', _admin_name('user', u.id), 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at,
      'banned_until', u.banned_until, 'block_note', (select note from user_blocks where user_id = u.id),
      'code', (select code from user_codes where user_id = u.id limit 1), 'platform_admin', exists (select 1 from platform_admins where user_id = u.id)),
    'jobs', coalesce((select jsonb_agg(x order by x.active desc) from (
      select e.id, e.firm_id, f.name firm, e.role, e.department, e.active, e.phone, e.created_at, e.left_at
      from employees e join firms f on f.id = e.firm_id where e.user_id = u.id or e.former_user_id = u.id) x), '[]'),
    'shops', coalesce((select jsonb_agg(x) from (select s.id, s.name from shop_members m join shops s on s.id = m.shop_id where m.user_id = u.id) x), '[]'),
    'driver', (select jsonb_build_object('name', d.name, 'phone', d.phone, 'status', d.verification_status, 'vehicle', d.vehicle_type) from driver_profiles d where d.user_id = u.id),
    'work', (select coalesce(jsonb_object_agg(reason, jsonb_build_object('month', m, 'all', a)), '{}') from (
      select reason, count(*) filter (where at >= now() - interval '30 days') m, count(*) a from score_events
      where kind = 'user' and subject = u.id and reason in ('accept_order', 'packed', 'invoice', 'payment_confirm', 'driver_delivered', 'crew_done', 'stock_count', 'return_received')
      group by reason) x),
    'history', _admin_history('user', p_id));
end $$;
revoke execute on function admin_person(uuid) from public, anon;
grant execute on function admin_person(uuid) to authenticated;

-- 8. 📣 Գովազդի արդյունքը
create or replace function admin_ads() returns jsonb
language plpgsql security definer set search_path = public as $$
declare m30 timestamptz := now() - interval '30 days';
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  drop table if exists _runs;
  create temp table _runs on commit drop as
    select f.id, f.name, f.ad_started_at st, f.featured_until till, f.featured_until >= am_today() active,
      greatest(least(am_today(), f.featured_until) - f.ad_started_at + 1, 1) len
    from firms f where f.ad_started_at is not null and f.featured_until >= am_today() - 90;
  return jsonb_build_object(
    'income', (select coalesce(-sum(delta), 0) from ad_moves where reason = 'ad' and created_at >= m30),
    'topups', (select coalesce(sum(amount), 0) from ad_topups where status = 'approved' and decided_at >= m30),
    'balances', (select coalesce(sum(delta), 0) from ad_moves),
    'runs', coalesce((select jsonb_agg(x order by x.active desc, x.till desc) from (
      select r.id, r.name, r.st, r.till, r.active, r.len,
        (select coalesce(-sum(delta), 0) from ad_moves m where m.firm_id = r.id and m.reason = 'ad' and m.created_at >= r.st::timestamp - interval '1 day') paid,
        (select count(*) from ad_events e where e.firm_id = r.id and e.kind = 'view' and e.day >= r.st) views,
        (select count(*) from ad_events e where e.firm_id = r.id and e.kind = 'click' and e.day >= r.st) clicks,
        (select count(*) from shop_firm_links l where l.firm_id = r.id and l.created_at >= r.st::timestamp and l.created_at < (least(r.till, am_today()) + 1)::timestamp) joined,
        (select count(*) from shop_firm_links l where l.firm_id = r.id and l.created_at >= (r.st - r.len)::timestamp and l.created_at < r.st::timestamp) joined_before,
        (select coalesce(round(sum(a.amt)), 0) from _order_amounts(r.st::timestamp, (least(r.till, am_today()) + 1)::timestamp) a where a.firm_id = r.id and a.status <> 'returned') sales,
        (select coalesce(round(sum(a.amt)), 0) from _order_amounts((r.st - r.len)::timestamp, r.st::timestamp) a where a.firm_id = r.id and a.status <> 'returned') sales_before,
        (select coalesce(round(sum(a.amt)), 0) from _order_amounts(r.st::timestamp) a join shop_firm_links l on l.shop_id = a.shop_id and l.firm_id = a.firm_id
          where a.firm_id = r.id and a.status <> 'returned' and l.created_at >= r.st::timestamp) new_sales,
        (select s.district from ad_events e join shops s on s.id = e.shop_id where e.firm_id = r.id and e.kind = 'click' and e.day >= r.st
          group by s.district order by count(*) desc limit 1) best_district
      from _runs r) x), '[]'),
    'topup_queue', coalesce((select jsonb_agg(x) from pending_ad_topups() x), '[]'));
end $$;
revoke execute on function admin_ads() from public, anon;
grant execute on function admin_ads() to authenticated;

-- 9. 🚫 Հիմա բլոկավորված և 📒 մատյան
create or replace function admin_blocked() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  return coalesce((select jsonb_agg(x order by x.until) from (
    select 'shop' kind, id, name, blocked_note note, blocked_until until from shops where blocked_until > now()
    union all select 'firm', id, name, suspended_note, suspended_until from firms where suspended_until > now()
    union all select 'user', b.user_id, _admin_name('user', b.user_id), b.note, b.until from user_blocks b where b.until > now()
    union all select 'product', p.id, p.name || ' · ' || f.name, p.blocked_note, null from products p join firms f on f.id = p.firm_id where p.blocked_at is not null
  ) x), '[]');
end $$;
revoke execute on function admin_blocked() from public, anon;
grant execute on function admin_blocked() to authenticated;

create or replace function admin_journal(p_before bigint default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  return coalesce((select jsonb_agg(x order by x.id desc) from (
    select l.id, l.at, l.action, l.kind, l.target, l.target_name, l.note, l.data, coalesce(u.raw_user_meta_data->>'name', u.email)::text admin
    from admin_log l left join auth.users u on u.id = l.admin_id
    where p_before is null or l.id < p_before order by l.id desc limit 100) x), '[]');
end $$;
revoke execute on function admin_journal(bigint) from public, anon;
grant execute on function admin_journal(bigint) to authenticated;

-- 10. 🏆 Ամսվա թեկնածուներ (վերջին 30 օր)
create or replace function admin_reward_candidates() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m30 timestamptz := now() - interval '30 days';
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  return jsonb_build_object(
    'people', coalesce((select jsonb_agg(x order by x.grp, x.n desc) from (
      select grp, subject id, _admin_name('user', subject) name, n,
        (select f.name from employees e join firms f on f.id = e.firm_id where e.user_id = t.subject and e.active limit 1) firm
      from (select grp, subject, n, row_number() over (partition by grp order by n desc) rn from (
        select case reason when 'driver_delivered' then 'driver' when 'crew_done' then 'driver' when 'packed' then 'warehouse'
          when 'accept_order' then 'manager' when 'payment_confirm' then 'accountant' when 'invoice' then 'accountant' end grp, subject, count(*) n
        from score_events where kind = 'user' and at >= m30 and reason in ('driver_delivered', 'crew_done', 'packed', 'accept_order', 'payment_confirm', 'invoice')
        group by 1, 2) y) t where rn <= 3) x), '[]'),
    'shops', coalesce((select jsonb_agg(x) from (select s.id, s.name, count(*) n, round(sum(a.amt)) sum from _order_amounts(m30) a join shops s on s.id = a.shop_id
      where a.status <> 'returned' group by s.id order by 4 desc limit 3) x), '[]'),
    'firms', coalesce((select jsonb_agg(x) from (select f.id, f.name, s.trust n from scores s join firms f on f.id = s.id where s.kind = 'firm' and s.trust is not null order by s.trust desc limit 3) x), '[]'));
end $$;
revoke execute on function admin_reward_candidates() from public, anon;
grant execute on function admin_reward_candidates() to authenticated;
