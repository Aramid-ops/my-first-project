-- SPEC §140. 📣 Գովազդ v2. «Գովազդային միավոր» (1 ֏ = 1), ֆիրման ինքն է միացնում.
--   👁 ցուցադրում (ֆիրմա / կատեգորիա / ապրանք) — ամեն դիտման համար view_price, մինչև գումարը վերջանա (կանգնեցնել չկա);
--      դիտում = մեկ մարդ · մեկ գովազդ · մեկ տեղ (live, home, trusted, search) · մեկ օր;
--   🔔 ծանուցում — push_price ամեն ստացող խանութի համար, խանութին՝ շաբաթը ≤ 2, մեկ ֆիրմայից՝ շաբաթը ≤ 1։
-- Խելացի ընտրություն. փնտրածը → խանութի գնածը/փնտրածը (shop_interests, ամեն գիշեր) → նույն տեսակի խանութները → մնացածը։
-- Հին 7/14/30 օրով գովազդը (buy_ad, firms.featured_until) հանված է։

-- 1. Գներ (ադմինը փոխում է)
update platform_settings set value = (value - 'days_7' - 'days_14' - 'days_30') || '{"view_price":5,"push_price":50}'::jsonb where key = 'ads';
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('admin_set_setting(text, jsonb)'::regprocedure); d0 := d;
  d := replace(d, $x$('activation_fee', 'days_7', 'days_14', 'days_30')$x$, $x$('activation_fee', 'view_price', 'push_price')$x$);
  if d = d0 then raise exception 'admin_set_setting: patch failed'; end if;
  execute d;
end $$;

-- 2. Ով է կառավարում գովազդը. ղեկավարը, իսկ ղեկավար չունեցող ֆիրմայում՝ մենեջերը (ստուգված ֆիրմա)
create or replace function can_ads(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees e join firms x on x.id = e.firm_id
    where e.user_id = (select auth.uid()) and e.active and e.firm_id = f and x.verified
      and (e.role = 'admin' or (e.role = 'manager' and not firm_has_admin(f))))
$$;
revoke execute on function can_ads(uuid) from public, anon;
grant execute on function can_ads(uuid) to authenticated;

drop policy if exists ad_moves_read on ad_moves;
create policy ad_moves_read on ad_moves for select to authenticated using (can_ads(firm_id) or is_platform_admin());
drop policy if exists ad_topups_read on ad_topups;
create policy ad_topups_read on ad_topups for select to authenticated using (can_ads(firm_id) or is_platform_admin());
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('ad_balance(uuid)'::regprocedure); d0 := d;
  d := replace(d, 'is_firm_admin(p_firm)', 'can_ads(p_firm)');
  if d = d0 then raise exception 'ad_balance: patch failed'; end if;
  execute d;
  d := pg_get_functiondef('request_ad_topup(numeric)'::regprocedure); d0 := d;
  d := replace(d, 'not is_firm_admin(me.firm_id)', 'not can_ads(me.firm_id)');
  if d = d0 then raise exception 'request_ad_topup: patch failed'; end if;
  execute d;
end $$;

-- 3. Գովազդներ
create table if not exists ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms (id) on delete cascade,
  kind text not null check (kind in ('show', 'push')),
  target text not null check (target in ('firm', 'category', 'product')),
  category text,
  product_id uuid references products (id) on delete set null,
  image_url text,
  body text check (length(body) <= 150),
  price int not null check (price > 0),           -- մեկ դիտման / մեկ ստացողի գինը՝ միացնելու պահին
  budget numeric(12, 0) not null check (budget > 0),
  daily_cap numeric(12, 0) check (daily_cap > 0),
  spent numeric(12, 0) not null default 0,
  views int not null default 0,
  clicks int not null default 0,
  sent int not null default 0,
  status text not null default 'active' check (status in ('active', 'done', 'blocked')),
  created_by uuid references employees (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((target = 'category') = (category is not null)),
  check (kind = 'show' or body is not null)
);
create index if not exists ad_campaigns_firm_idx on ad_campaigns (firm_id, created_at desc);
create index if not exists ad_campaigns_active_idx on ad_campaigns (status) where status = 'active';
create index if not exists ad_campaigns_product_idx on ad_campaigns (product_id);
create index if not exists ad_campaigns_created_by_idx on ad_campaigns (created_by);
alter table ad_campaigns enable row level security;
drop policy if exists ad_campaigns_read on ad_campaigns;
create policy ad_campaigns_read on ad_campaigns for select to authenticated using (can_ads(firm_id) or is_platform_admin());
grant select on ad_campaigns to authenticated;

alter table ad_moves add column if not exists campaign_id uuid references ad_campaigns (id) on delete set null;
create index if not exists ad_moves_campaign_idx on ad_moves (campaign_id);

-- Դիտումներ և սեղմումներ (place = 'click')՝ մեկ մարդ · գովազդ · տեղ · օր
create table if not exists ad_views (
  campaign_id uuid not null references ad_campaigns (id) on delete cascade,
  user_id uuid not null,
  place text not null check (place in ('live', 'home', 'trusted', 'search', 'click')),
  day date not null,
  primary key (campaign_id, user_id, place, day)
);
create index if not exists ad_views_day_idx on ad_views (campaign_id, day);
alter table ad_views enable row level security;   -- միայն ֆունկցիաներով

-- Ծանուցում-գովազդ ստացած խանութները (սահմանների համար)
create table if not exists ad_push_log (
  campaign_id uuid not null references ad_campaigns (id) on delete cascade,
  shop_id uuid not null references shops (id) on delete cascade,
  firm_id uuid not null references firms (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (campaign_id, shop_id)
);
create index if not exists ad_push_log_shop_idx on ad_push_log (shop_id, created_at desc);
create index if not exists ad_push_log_firm_idx on ad_push_log (firm_id);
alter table ad_push_log enable row level security;

alter table shops add column if not exists ad_push_off boolean not null default false;   -- խանութը փոխում է իր էջում («👤 Ես»)

-- 4. Խանութի հետաքրքրությունները (ամեն գիշեր). գնածը (90 օր) + փնտրածը (30 օր) + նույն տեսակի խանութները
create table if not exists shop_searches (
  shop_id uuid not null references shops (id) on delete cascade,
  key text not null,
  day date not null default am_today(),
  primary key (shop_id, key, day)
);
alter table shop_searches enable row level security;
create table if not exists shop_interests (
  shop_id uuid not null references shops (id) on delete cascade,
  category text not null,
  w real not null,
  primary key (shop_id, category)
);
alter table shop_interests enable row level security;
create table if not exists kind_interests (
  kind text not null,
  category text not null,
  w real not null,
  primary key (kind, category)
);
alter table kind_interests enable row level security;

create or replace function note_search(p_q text) returns void
language plpgsql security definer set search_path = public as $$
declare k text := search_skeleton(coalesce(p_q, ''));
begin
  if length(k) < 2 then return; end if;
  insert into shop_searches (shop_id, key)
    select m.shop_id, left(k, 60) from shop_members m where m.user_id = (select auth.uid())
    on conflict do nothing;
end $$;
revoke execute on function note_search(text) from public, anon;
grant execute on function note_search(text) to authenticated;

create or replace function ad_interests_refresh() returns void
language plpgsql security definer set search_path = public as $$
begin
  delete from shop_searches where day < am_today() - 30;
  delete from shop_interests;
  insert into shop_interests (shop_id, category, w)
  select shop_id, category, least(1, sum(w))::real from (
    select o.shop_id, p.category, count(distinct o.id)::real / max(count(distinct o.id)) over (partition by o.shop_id) as w
    from orders o join order_items oi on oi.order_id = o.id join products p on p.id = oi.product_id
    where o.created_at > now() - interval '90 days' and p.category is not null
    group by o.shop_id, p.category
    union all
    select s.shop_id, p.category, 0.5
    from shop_searches s join products p on p.deleted_at is null and p.category is not null and p.search_key like '%' || s.key || '%'
    group by s.shop_id, p.category
  ) x group by shop_id, category;
  delete from kind_interests;
  insert into kind_interests (kind, category, w)
  select s.kind, i.category, (sum(i.w) / (select count(*) from shops s2 where s2.kind = s.kind))::real
  from shop_interests i join shops s on s.id = i.shop_id where s.kind is not null
  group by s.kind, i.category;
end $$;
revoke execute on function ad_interests_refresh() from public, anon, authenticated;

-- Գովազդի կատեգորիաները
create or replace function ad_cats(c ad_campaigns) returns text[]
language sql stable security definer set search_path = public as $$
  select case c.target
    when 'category' then array[c.category]
    when 'product' then array(select p.category from products p where p.id = c.product_id and p.category is not null)
    else array(select distinct p.category from products p where p.firm_id = c.firm_id and p.deleted_at is null and p.category is not null) end
$$;
revoke execute on function ad_cats(ad_campaigns) from public, anon, authenticated;

-- 5. Միացնել ցուցադրման գովազդ (կանգնեցնել չկա)
create or replace function start_show_ad(p_target text, p_category text, p_product uuid, p_image text, p_budget numeric, p_daily numeric default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); pr int := setting_int('ads', 'view_price'); bal numeric; cid uuid;
begin
  if me.id is null or not can_ads(me.firm_id) then raise exception 'Գովազդը միացնում է ղեկավարը'; end if;
  if pr <= 0 then raise exception 'Գինը դեռ նշված չէ'; end if;
  if p_target not in ('firm', 'category', 'product') then raise exception 'Ընտրեք, թե ինչ եք գովազդում'; end if;
  if p_target = 'category' and not exists (select 1 from products where firm_id = me.firm_id and deleted_at is null and category = p_category) then
    raise exception 'Այս կատեգորիայում ապրանք չունեք';
  end if;
  if p_target = 'product' and not exists (select 1 from products where id = p_product and firm_id = me.firm_id and deleted_at is null) then
    raise exception 'Ապրանքը չի գտնվել';
  end if;
  if p_budget is null or p_budget < greatest(1000, pr * 10) or p_budget > 10000000 then raise exception 'Գումարը՝ % – 10 000 000', greatest(1000, pr * 10); end if;
  if p_daily is not null and (p_daily < pr or p_daily > p_budget) then raise exception 'Օրական սահմանը՝ % – %', pr, p_budget; end if;
  perform 1 from firms where id = me.firm_id for update;
  bal := coalesce((select sum(delta) from ad_moves where firm_id = me.firm_id), 0);
  if bal < p_budget then raise exception 'Բալանսը բավարար չէ (%)', bal; end if;
  insert into ad_campaigns (firm_id, kind, target, category, product_id, image_url, price, budget, daily_cap, created_by)
    values (me.firm_id, 'show', p_target, case when p_target = 'category' then p_category end, case when p_target = 'product' then p_product end,
            nullif(btrim(p_image), ''), pr, round(p_budget), round(p_daily), me.id)
    returning id into cid;
  insert into ad_moves (firm_id, delta, reason, campaign_id) values (me.firm_id, -round(p_budget), 'ad', cid);
  return cid;
end $$;
revoke execute on function start_show_ad(text, text, uuid, text, numeric, numeric) from public, anon;
grant execute on function start_show_ad(text, text, uuid, text, numeric, numeric) to authenticated;

-- 6. Որ գովազդները ցույց տալ այս մարդուն (place՝ live/home/trusted/search, p_q՝ որոնման բառը)
create or replace function ads_for(p_place text, p_q text default null, p_limit int default 3)
returns table (id uuid, firm_id uuid, firm_name text, firm_logo text, target text, title text, image_url text, product_id uuid, category text)
language sql stable security definer set search_path = public as $$
  with me as (
    select s.id, s.kind from shops s join shop_members m on m.shop_id = s.id where m.user_id = (select auth.uid()) limit 1
  ), k as (select search_skeleton(coalesce(p_q, '')) as key), c as (
    select a.*, f.name as fname, f.logo_url, ad_cats(a) as cats
    from ad_campaigns a join firms f on f.id = a.firm_id
    where a.kind = 'show' and a.status = 'active' and a.spent + a.price <= a.budget
      and f.status = 'active' and (p_place <> 'trusted' or f.verified)
      and (a.daily_cap is null or (select count(*) from ad_views v where v.campaign_id = a.id and v.day = am_today() and v.place <> 'click') * a.price + a.price <= a.daily_cap)
  )
  select c.id, c.firm_id, c.fname, c.logo_url, c.target,
    case c.target when 'product' then p.name when 'category' then c.category else c.fname end,
    coalesce(c.image_url, p.image_url, c.logo_url), c.product_id, c.category
  from c cross join k left join products p on p.id = c.product_id
  order by
    (case when length(k.key) >= 2 and exists (select 1 from products x where x.firm_id = c.firm_id and x.deleted_at is null
        and (c.target <> 'product' or x.id = c.product_id) and (c.target <> 'category' or x.category = c.category)
        and x.search_key like '%' || k.key || '%') then 100 else 0 end
     + 50 * coalesce((select max(i.w) from shop_interests i join me on me.id = i.shop_id where i.category = any(c.cats)), 0)
     + 20 * coalesce((select max(ki.w) from kind_interests ki join me on me.kind = ki.kind where ki.category = any(c.cats)), 0)
     - case when exists (select 1 from ad_views v where v.campaign_id = c.id and v.user_id = (select auth.uid()) and v.place = p_place and v.day = am_today()) then 30 else 0 end
    ) desc,
    random()
  limit greatest(1, least(p_limit, 10))
$$;
revoke execute on function ads_for(text, text, int) from public, anon;
grant execute on function ads_for(text, text, int) to authenticated;

-- Գովազդը երևաց → դիտում (մեկ անգամ օրը, ամեն տեղում) և միավորի հանում; սեղմում՝ անվճար
create or replace function ad_seen(p_id uuid, p_place text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := (select auth.uid()); ok boolean;
begin
  if uid is null or p_place not in ('live', 'home', 'trusted', 'search', 'click') then return; end if;
  insert into ad_views values (p_id, uid, p_place, am_today()) on conflict do nothing;
  if not found then return; end if;
  if p_place = 'click' then
    update ad_campaigns set clicks = clicks + 1 where id = p_id;
    return;
  end if;
  update ad_campaigns a set spent = spent + price, views = views + 1,
      status = case when spent + 2 * price > budget then 'done' else status end
    where a.id = p_id and a.kind = 'show' and a.status = 'active' and a.spent + a.price <= a.budget
      and (a.daily_cap is null or (select count(*) from ad_views v where v.campaign_id = a.id and v.day = am_today() and v.place <> 'click') * a.price <= a.daily_cap)
    returning true into ok;
  if ok is null then delete from ad_views where campaign_id = p_id and user_id = uid and place = p_place and day = am_today(); end if;
end $$;
revoke execute on function ad_seen(uuid, text) from public, anon;
grant execute on function ad_seen(uuid, text) to authenticated;

-- 7. 🔔 Ծանուցում-գովազդ
create or replace function ad_push_targets(p_firm uuid, p_target text, p_category text, p_product uuid)
returns table (shop_id uuid)
language sql stable security definer set search_path = public as $$
  select distinct s.id from shops s join shop_interests i on i.shop_id = s.id
  where not s.ad_push_off and s.archived_at is null and coalesce(s.listed, true)
    and i.category = any(case p_target
      when 'category' then array[p_category]
      when 'product' then array(select p.category from products p where p.id = p_product and p.firm_id = p_firm and p.category is not null)
      else array(select distinct p.category from products p where p.firm_id = p_firm and p.deleted_at is null and p.category is not null) end)
    and (select count(*) from ad_push_log l where l.shop_id = s.id and l.created_at > now() - interval '7 days') < 2
    and not exists (select 1 from ad_push_log l where l.shop_id = s.id and l.firm_id = p_firm and l.created_at > now() - interval '7 days')
    and exists (select 1 from shop_members m where m.shop_id = s.id)
$$;
revoke execute on function ad_push_targets(uuid, text, text, uuid) from public, anon, authenticated;

-- Քանի խանութ կստանա և ինչ գնով
create or replace function ad_push_preview(p_target text, p_category text default null, p_product uuid default null)
returns table (shops int, price int)
language plpgsql stable security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or not can_ads(me.firm_id) then raise exception 'Գովազդը միացնում է ղեկավարը'; end if;
  return query select count(*)::int, setting_int('ads', 'push_price') from ad_push_targets(me.firm_id, p_target, p_category, p_product);
end $$;
revoke execute on function ad_push_preview(text, text, uuid) from public, anon;
grant execute on function ad_push_preview(text, text, uuid) to authenticated;

create or replace function send_push_ad(p_target text, p_category text, p_product uuid, p_text text, p_max int default null)
returns int
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); pr int := setting_int('ads', 'push_price'); ids uuid[]; n int; bal numeric; cid uuid; fname text;
begin
  if me.id is null or not can_ads(me.firm_id) then raise exception 'Գովազդը միացնում է ղեկավարը'; end if;
  if pr <= 0 then raise exception 'Գինը դեռ նշված չէ'; end if;
  if p_target not in ('firm', 'category', 'product') then raise exception 'Ընտրեք, թե ինչ եք գովազդում'; end if;
  if length(btrim(coalesce(p_text, ''))) < 5 or length(p_text) > 150 then raise exception 'Գրեք առաջարկը (5–150 նիշ)'; end if;
  if p_target = 'category' and not exists (select 1 from products where firm_id = me.firm_id and deleted_at is null and category = p_category) then
    raise exception 'Այս կատեգորիայում ապրանք չունեք';
  end if;
  if p_target = 'product' and not exists (select 1 from products where id = p_product and firm_id = me.firm_id and deleted_at is null) then
    raise exception 'Ապրանքը չի գտնվել';
  end if;
  perform 1 from firms where id = me.firm_id for update;
  ids := array(select t.shop_id from ad_push_targets(me.firm_id, p_target, p_category, p_product) t order by random()
               limit greatest(0, coalesce(p_max, 100000)));
  n := coalesce(array_length(ids, 1), 0);
  if n = 0 then raise exception 'Այս պահին ստացող խանութ չկա'; end if;
  bal := coalesce((select sum(delta) from ad_moves where firm_id = me.firm_id), 0);
  if bal < n * pr then raise exception 'Բալանսը բավարար չէ (%)', bal; end if;
  insert into ad_campaigns (firm_id, kind, target, category, product_id, body, price, budget, spent, sent, status, created_by)
    values (me.firm_id, 'push', p_target, case when p_target = 'category' then p_category end, case when p_target = 'product' then p_product end,
            btrim(p_text), pr, n * pr, n * pr, n, 'done', me.id)
    returning id into cid;
  insert into ad_moves (firm_id, delta, reason, campaign_id) values (me.firm_id, -(n * pr), 'ad', cid);
  insert into ad_push_log (campaign_id, shop_id, firm_id) select cid, unnest(ids), me.firm_id;
  select name into fname from firms where id = me.firm_id;
  perform push_to_users(array(select distinct m.user_id from shop_members m where m.shop_id = any(ids)),
    '📣 ' || fname, btrim(p_text),
    jsonb_build_object('url', case when p_target = 'product' then '/shop/firm/' || me.firm_id || '?product=' || p_product else '/shop/firm/' || me.firm_id end));
  return n;
end $$;
revoke execute on function send_push_ad(text, text, uuid, text, int) from public, anon;
grant execute on function send_push_ad(text, text, uuid, text, int) to authenticated;

-- 8. Հին գովազդը (7/14/30 օր) հանել. որոնման մեջ 📣-ով դասավորությունը՝ նույնպես (հիմա գովազդը՝ ամեն 5-րդ տեղում)
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('market_search(text, text, integer)'::regprocedure); d0 := d;
  d := regexp_replace(d, E'      coalesce\\(f\\.featured_until >= [a-z_()]+, false\\) as ad,\n', '');
  d := replace(d, 'h.in_stock, h.score, h.ad, h.checked', 'h.in_stock, h.score, h.checked');
  d := replace(d, E'    case when p_sort = ''best'' then r.ad::int end desc,\n', '');
  if d = d0 or d like '%featured_until%' or d like '%r.ad%' then raise exception 'market_search patch failed'; end if;
  execute d;
end $$;
drop function if exists buy_ad(int);
alter table firms drop column if exists featured_until;
