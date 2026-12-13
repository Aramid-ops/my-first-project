-- §145. ⏰ Գների կանոն. եղած ապրանքի գինը փոխվում է 12:00–17:00 (Երևան), ուժի մեջ է մտնում 18:00-ին՝ բոլորի մոտ միասին,
-- 💲 18:00-ին խանութին՝ մեկ ծանուցում (գնած ապրանքների փոփոխությունները), 🏷 ապրանքի զեղչ բոլորի համար, 🔒 պատվերի գինը չի փոխվում։

-- Ժամերը՝ ադմինի ⚙️-ից
insert into platform_settings (key, value) values ('prices', '{"open":12,"close":17,"apply":18}')
on conflict (key) do nothing;

do $$
declare d text; d0 text;
begin
  d0 := pg_get_functiondef('admin_set_setting(text,jsonb)'::regprocedure);
  d := replace(d0, '''stars'', ''photo''', '''stars'', ''photo'', ''prices''');
  d := replace(d, '  if p_key = ''stars'' and', '  if p_key = ''prices'' and not (coalesce((p_value ->> ''open'')::int, -1) between 0 and 23
      and coalesce((p_value ->> ''close'')::int, -1) between (p_value ->> ''open'')::int + 1 and 23
      and coalesce((p_value ->> ''apply'')::int, -1) between (p_value ->> ''close'')::int and 23) then
    raise exception ''Գների ժամեր. 0 ≤ open < close ≤ apply ≤ 23'';
  end if;
  if p_key = ''stars'' and');
  if d = d0 or position('prices' in d) = 0 then raise exception 'admin_set_setting patch failed'; end if;
  execute d;
end $$;

-- Ընթացիկ ժամը Երևանում (թեստերում՝ app.test_hour, միայն postgres-ի նիստում)
create or replace function _yerevan_hour() returns int language sql stable set search_path = public as $$
  select coalesce(case when session_user = 'postgres' then nullif(current_setting('app.test_hour', true), '')::int end,
                  extract(hour from now() at time zone 'Asia/Yerevan')::int)
$$;

create or replace function _price_open() returns boolean language sql stable set search_path = public as $$
  select _yerevan_hour() >= coalesce((s.value ->> 'open')::int, 12) and _yerevan_hour() < coalesce((s.value ->> 'close')::int, 17)
  from (select (select value from platform_settings where key = 'prices') as value) s
$$;

alter table products
  add column if not exists next_price numeric(12, 2) check (next_price >= 0),          -- ⏳ նոր գին՝ ուժի մեջ 18:00-ին
  add column if not exists sale_price numeric(12, 2) check (sale_price > 0),           -- 🏷 զեղչի գին (բոլորի համար)
  add column if not exists sale_until timestamptz;

-- Գների պատմություն (18:00-ի ծանուցման և «💲 Գների փոփոխություններ» էջի համար)
create table if not exists price_changes (
  id bigint generated always as identity primary key,
  product_id uuid not null references products (id) on delete cascade,
  firm_id uuid not null references firms (id) on delete cascade,
  kind text not null check (kind in ('price', 'sale')),
  old_price numeric(12, 2) not null,
  new_price numeric(12, 2) not null,
  sale_until timestamptz,
  at timestamptz not null default now(),
  notified boolean not null default false
);
create index if not exists price_changes_product_at on price_changes (product_id, at desc);
create index if not exists price_changes_unnotified on price_changes (at) where not notified;
alter table price_changes enable row level security;   -- կարդում ենք միայն ֆունկցիաներով
revoke all on price_changes from anon, authenticated;

-- Ապրանքի գնի/զեղչի կանոնը (միայն օգտատերերի համար. cron-ը, ադմինի SQL-ը՝ ազատ)
create or replace function products_price_rule() returns trigger language plpgsql security definer set search_path = public as $$
declare
  open_now boolean;
  had_sale boolean := old.sale_price is not null and old.sale_until > now();
begin
  if auth.uid() is null or current_setting('app.price_apply', true) = 'on' then return new; end if;
  open_now := _price_open();
  -- ⏰ գին
  if new.price is distinct from old.price then
    if old.price = 0 or old.created_at > now() - interval '1 hour' then
      new.next_price := null;                       -- նոր ապրանք՝ ազատ
    elsif new.price = old.next_price then
      new.price := old.price;                       -- նույն ⏳ նոր գինը՝ առանց փոփոխության
    elsif not open_now then
      raise exception '🔒 Գինը կարելի է փոխել %:00–%:00, խանութները կտեսնեն %:00-ին',
        setting_int('prices', 'open'), setting_int('prices', 'close'), setting_int('prices', 'apply');
    else
      new.next_price := new.price;
      new.price := old.price;
    end if;
  elsif new.next_price is distinct from old.next_price then
    -- ⏳ նոր գինը չեղարկել (next_price = null)՝ միայն գների ժամերին, այլ արժեք՝ միայն գնի միջոցով
    if new.next_price is not null then new.next_price := old.next_price;
    elsif not open_now then raise exception '🔒 Գինը կարելի է փոխել միայն գների ժամերին';
    end if;
  end if;
  -- 🏷 զեղչ
  if new.sale_price is distinct from old.sale_price or new.sale_until is distinct from old.sale_until then
    if new.sale_price is not null then
      if new.sale_price >= new.price then raise exception 'Զեղչի գինը պետք է լինի ցածր, քան % ֏', trim_scale(new.price); end if;
      if new.sale_until is null or new.sale_until <= now() or new.sale_until > now() + interval '60 days' then
        raise exception 'Զեղչի ժամկետը՝ մինչև 60 օր';
      end if;
    end if;
    if had_sale and not open_now and (new.sale_price is null or new.sale_price > old.sale_price or new.sale_until < old.sale_until) then
      raise exception '🔒 Զեղչը կարելի է հանել կամ փոքրացնել %:00–%:00', setting_int('prices', 'open'), setting_int('prices', 'close');
    end if;
    if new.sale_price is null then new.sale_until := null; end if;
    if new.sale_price is not null and (not had_sale or new.sale_price < old.sale_price) then
      insert into price_changes (product_id, firm_id, kind, old_price, new_price, sale_until)
      values (new.id, new.firm_id, 'sale', least(new.price, coalesce(case when had_sale then old.sale_price end, new.price)), new.sale_price, new.sale_until);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists products_price_rule on products;
create trigger products_price_rule before update on products for each row execute function products_price_rule();

-- Գինը խանութի համար. անհատական գին/զեղչ կամ 🏷 ընդհանուր զեղչ՝ որն էժան է
create or replace function price_for(p_shop uuid, p_product uuid) returns numeric language sql stable security definer set search_path = public as $$
  select least(
    coalesce((select price from shop_prices where shop_id = p_shop and product_id = p_product),
             round(p.price * (1 - coalesce(l.discount_pct, 0) / 100), 2)),
    case when p.sale_price is not null and p.sale_until > now() then p.sale_price end)
  from products p left join shop_firm_links l on l.firm_id = p.firm_id and l.shop_id = p_shop
  where p.id = p_product
$$;

-- 🔍 Որոնում. price՝ իրական գինը (զեղչով), old_price՝ հիմնական գինը (−% պիտակի համար)
drop function if exists market_search(text, text, integer);
create function market_search(q text, p_sort text default 'best', max_rows integer default 40)
returns table (product_id uuid, firm_id uuid, firm_name text, firm_logo text, sku text, name text, unit text, pack_note text, price numeric,
  old_price numeric, in_stock boolean, sold numeric, link_status text, manager_name text, manager_phone text, serves_district boolean)
language sql stable security definer set search_path = public as $$
  with me as (
    select s.* from shops s join shop_members m on m.shop_id = s.id where m.user_id = (select auth.uid()) limit 1
  ), k as (
    select search_skeleton(q) as key, upper(regexp_replace(q, '\s', '', 'g')) as code
  ), hits as (
    select p.*, f.name as fname, f.logo_url, f.base_lat, f.base_lng,
      (f.status = 'active' and f.verified) as checked,
      (case
         when p.sku = k.code then 100
         when p.sku like k.code || '%' and length(k.code) >= 2 then 50
         when p.search_key like k.key || '%' then 30
         when p.search_key like '% ' || k.key || '%' then 25
         when p.search_key like '%' || k.key || '%' then 15
         else 0
       end + 10 * word_similarity(k.key, p.search_key))::real as score
    from products p join firms f on f.id = p.firm_id cross join k
    where length(k.key) >= 1 and exists (select 1 from me) and (
        p.sku = k.code
        or (length(k.code) >= 2 and p.sku like k.code || '%')
        or p.search_key like k.key || '%'
        or p.search_key like '% ' || k.key || '%'
        or (length(k.key) >= 3 and p.search_key like '%' || k.key || '%')
        or (length(k.key) >= 3 and k.key <% p.search_key))
    order by score desc
    limit 300
  ), rows as (
    select h.id, h.firm_id, h.fname, h.logo_url, h.sku, h.name, h.unit::text, h.pack_note, h.in_stock, h.score, h.checked, h.price as base,
      case when l.status = 'active' then price_for(me.id, h.id)
           else least(h.price, case when h.sale_price is not null and h.sale_until > now() then h.sale_price end) end as price,
      coalesce((select sum(oi.qty) from order_items oi join orders o on o.id = oi.order_id
                where oi.product_id = h.id and o.created_at > now() - interval '90 days' and o.status <> 'returned'), 0) as sold,
      l.status as link_status,
      coalesce(l.manager_id, district_manager(h.firm_id, me.district)) as mgr,
      firm_serves_shop(h.firm_id, me.id) as serves,
      level_of(coalesce((select sc.points from scores sc where sc.kind = 'firm' and sc.id = h.firm_id), setting_int('points', 'start')) + firm_brought(h.firm_id)) as lvl
    from hits h cross join me
    left join shop_firm_links l on l.firm_id = h.firm_id and l.shop_id = me.id
  )
  select r.id, r.firm_id, r.fname, r.logo_url, r.sku, r.name, r.unit, r.pack_note, r.price, r.base, r.in_stock, r.sold, r.link_status,
    e.name, e.phone, r.serves
  from rows r left join employees e on e.id = r.mgr
  order by
    r.in_stock desc,
    case when p_sort = 'cheap' then r.price end asc,
    case when p_sort = 'expensive' then r.price end desc,
    case when p_sort = 'near' then (not r.serves)::int end asc,
    case when p_sort = 'popular' then r.sold end desc,
    case when p_sort = 'best' then (r.score >= 25)::int end desc,
    case when p_sort = 'best' then r.checked::int end desc,
    case when p_sort = 'best' then r.lvl end desc,
    case when p_sort = 'best' then r.serves::int end desc,
    r.score desc, r.price asc
  limit greatest(1, least(max_rows, 100))
$$;
grant execute on function market_search(text, text, integer) to authenticated;

-- 🔒 Պատվերի գինը չի փոխվում. մենեջերը ուղղում է միայն քանակը
drop function if exists edit_order_item(uuid, numeric, numeric);
create function edit_order_item(p_item uuid, p_sent_qty numeric) returns void language plpgsql security definer set search_path = public as $$
declare
  i order_items := (select i from order_items i where i.id = p_item);
  o orders := (select o from orders o where o.id = i.order_id);
  pname text := (select name from products where id = i.product_id);
begin
  if i.id is null or not can_edit_order(o) then raise exception 'Թույլտվություն չունեք'; end if;
  if p_sent_qty is not null and p_sent_qty < 0 then raise exception 'Սխալ արժեք'; end if;
  perform set_config('app.order_edit', 'on', true);
  update order_items set sent_qty = p_sent_qty where id = p_item;
  perform set_config('app.order_edit', 'off', true);
  if p_sent_qty is not null and p_sent_qty <> i.qty then
    insert into order_events (order_id, actor_name, text) values (o.id, '', '✏️ ' || pname || '. ' || trim_scale(i.qty)::text || ' → ' || trim_scale(p_sent_qty)::text);
    if (select (my_employee()).role) <> 'staff' then perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id),
      '✏️ ' || (select name from firms where id = o.firm_id), pname || '. ' || trim_scale(i.qty)::text || ' → ' || trim_scale(p_sent_qty)::text,
      jsonb_build_object('orderId', o.id)); end if;
  end if;
end $$;
grant execute on function edit_order_item(uuid, numeric) to authenticated;

-- ⏰ Ամեն ժամ (cron). «apply» ժամին՝ ⏳ նոր գները ուժի մեջ + 💲 մեկ ծանուցում ամեն խանութին
create or replace function price_tick() returns int language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  r record;
begin
  if _yerevan_hour() <> setting_int('prices', 'apply') then return 0; end if;
  insert into price_changes (product_id, firm_id, kind, old_price, new_price)
    select id, firm_id, 'price', price, next_price from products where next_price is not null and next_price <> price;
  perform set_config('app.price_apply', 'on', true);
  update products set price = next_price, next_price = null where next_price is not null;
  perform set_config('app.price_apply', 'off', true);
  for r in
    with c as (select * from price_changes where not notified),
    buyers as (
      select distinct o.shop_id, c.id, c.kind, c.old_price, c.new_price, c.firm_id
      from c join order_items i on i.product_id = c.product_id join orders o on o.id = i.order_id
    )
    select b.shop_id, count(*) filter (where kind = 'price' and new_price < old_price) as down,
      count(*) filter (where kind = 'price' and new_price > old_price) as up,
      count(*) filter (where kind = 'sale') as sale,
      string_agg(distinct f.name, ', ') as firms
    from buyers b join firms f on f.id = b.firm_id group by b.shop_id
  loop
    perform push_to_users(array(select user_id from shop_members where shop_id = r.shop_id),
      '💲 Այսօր գները փոխվեցին',
      concat_ws(' · ', concat_ws(', ', case when r.down > 0 then r.down || ' ▼' end, case when r.up > 0 then r.up || ' ▲' end,
        case when r.sale > 0 then r.sale || ' 🏷 զեղչ' end), r.firms),
      jsonb_build_object('url', '/shop/prices'));
    n := n + 1;
  end loop;
  update price_changes set notified = true where not notified;
  return n;
end $$;
revoke execute on function price_tick() from public, anon, authenticated;

-- 💲 Խանութի գնած ապրանքների գների փոփոխությունները (վերջին N օր)
create or replace function my_price_changes(p_shop uuid, p_days int default 7)
returns table (product_id uuid, firm_id uuid, firm_name text, name text, image_url text, unit text, kind text,
  old_price numeric, new_price numeric, sale_until timestamptz, at timestamptz, linked boolean)
language sql stable security definer set search_path = public as $$
  select c.product_id, c.firm_id, f.name, p.name, p.image_url, p.unit::text, c.kind, c.old_price, c.new_price, c.sale_until, c.at,
    exists (select 1 from shop_firm_links l where l.shop_id = p_shop and l.firm_id = c.firm_id and l.status = 'active')
  from price_changes c join products p on p.id = c.product_id join firms f on f.id = c.firm_id
  where exists (select 1 from shop_members m where m.shop_id = p_shop and m.user_id = (select auth.uid()))
    and (c.kind = 'sale' or c.notified)
    and c.at > now() - make_interval(days => least(greatest(p_days, 1), 30))
    and p.archived_at is null and p.deleted_at is null
    and exists (select 1 from order_items i join orders o on o.id = i.order_id where i.product_id = c.product_id and o.shop_id = p_shop)
  order by c.at desc
$$;
grant execute on function my_price_changes(uuid, int) to authenticated;

-- Մատակարարի էջ (դեռ չմիացած). price՝ 🏷 զեղչով, old_price՝ հիմնական գինը
drop function if exists firm_assortment(uuid);
create function firm_assortment(p_firm uuid)
returns table (id uuid, sku text, name text, image_url text, unit text, pack_note text, in_stock boolean, price numeric, old_price numeric)
language sql stable security definer set search_path = public as $$
  select p.id, p.sku, p.name, p.image_url, p.unit::text, p.pack_note, p.in_stock,
    least(p.price, case when p.sale_price is not null and p.sale_until > now() then p.sale_price end), p.price
  from products p
  where p.firm_id = p_firm and (select auth.uid()) is not null
  order by p.in_stock desc, p.name
  limit 300
$$;
revoke execute on function firm_assortment(uuid) from public, anon;
grant execute on function firm_assortment(uuid) to authenticated;
revoke execute on function my_price_changes(uuid, int) from public, anon;
revoke execute on function edit_order_item(uuid, numeric) from public, anon;
revoke execute on function market_search(text, text, integer) from public, anon;
