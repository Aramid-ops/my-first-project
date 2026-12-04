-- SPEC §68. 🔁 Ավտոմատ պատվեր. խանութը (միայն ինքը) դնում է ապրանքներ + առաքման օրեր, ամեն մատակարարի մոտ՝ առավելագույնը 2։
-- Վերջնաժամից 30 րոպե առաջ՝ push («անջատեք կամ փոխեք, թե չէ պատվերը կգնա մենեջերին»), վերջնաժամին՝ ինքն է ուղարկվում։
-- Վերջնաժամ չունեցող գծում՝ առաքման նախորդ օրը 18:00 (հիշեցում՝ 17:30)։ «Չկա» ապրանքը՝ բաց է թողնվում, արգելափակման դեպքում՝ չի ուղարկվում։

create table if not exists auto_orders (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops (id) on delete cascade,
  firm_id uuid not null references firms (id) on delete cascade,
  name text not null check (length(name) between 1 and 60),
  items jsonb not null check (jsonb_typeof(items) = 'array'),      -- [{"product_id": "...", "qty": 30}]
  days int[] not null check (cardinality(days) between 1 and 7 and days <@ array[1, 2, 3, 4, 5, 6, 7]),   -- առաքման օրեր (1 = երկ)
  active boolean not null default true,
  paused_until date,
  last_prices jsonb,                                                -- վերջին ուղարկվածի գները՝ փոփոխությունը ցույց տալու համար
  created_at timestamptz not null default now()
);
create index if not exists auto_orders_shop_firm_idx on auto_orders (shop_id, firm_id);
create index if not exists auto_orders_firm_idx on auto_orders (firm_id);

-- Ամեն առաքման օրվա համար՝ մեկ տող (հիշեցում, «բաց թողնել», «փոխել այս անգամ», արդյունք)
create table if not exists auto_order_runs (
  auto_order_id uuid not null references auto_orders (id) on delete cascade,
  delivery date not null,
  status text not null default 'planned' check (status in ('planned', 'skipped', 'sent', 'failed')),
  items jsonb,                         -- «✏️ Փոխել այս անգամ»
  reminded_at timestamptz,
  order_id uuid references orders (id) on delete set null,
  note text,
  primary key (auto_order_id, delivery)
);
create index if not exists auto_order_runs_order_idx on auto_order_runs (order_id);

alter table orders add column if not exists auto_order_id uuid references auto_orders (id) on delete set null;
create index if not exists orders_auto_order_idx on orders (auto_order_id) where auto_order_id is not null;

alter table auto_orders enable row level security;
alter table auto_order_runs enable row level security;
drop policy if exists auto_orders_read on auto_orders;
create policy auto_orders_read on auto_orders for select to authenticated using (is_shop_member(shop_id));
drop policy if exists auto_orders_delete on auto_orders;
create policy auto_orders_delete on auto_orders for delete to authenticated using (is_shop_member(shop_id));
drop policy if exists auto_order_runs_read on auto_order_runs;
create policy auto_order_runs_read on auto_order_runs for select to authenticated
  using (exists (select 1 from auto_orders a where a.id = auto_order_id and is_shop_member(a.shop_id)));
grant select, delete on auto_orders to authenticated;
grant select on auto_order_runs to authenticated;

-- Թույլատրված առաքման օրերը (գծի → կապի → ամեն օր) և վերջնաժամը (չկա՝ 18:00)
create or replace function auto_order_line(p_shop uuid, p_firm uuid, out days int[], out cutoff time)
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(ln.delivery_days::int[], '{}'), nullif(l.delivery_days::int[], '{}'), array[1, 2, 3, 4, 5, 6, 7]),
    coalesce(ln.order_cutoff, '18:00'::time)
  from shop_firm_links l left join lines ln on ln.id = l.line_id
  where l.shop_id = p_shop and l.firm_id = p_firm
$$;
revoke execute on function auto_order_line(uuid, uuid) from public, anon, authenticated;

-- Հաջորդ առաքումը, որի ուղարկման ժամը դեռ չի անցել (Երևանի ժամով)
create or replace function auto_order_next(a auto_orders, out delivery date, out send_at timestamp)
language plpgsql stable security definer set search_path = public as $$
declare now_am timestamp := now() at time zone 'Asia/Yerevan'; c time := (auto_order_line(a.shop_id, a.firm_id)).cutoff; d date;
begin
  for k in 1..8 loop
    d := now_am::date + k;
    if extract(isodow from d)::int = any (a.days) and (d - 1) + c > now_am and (a.paused_until is null or d > a.paused_until) then
      delivery := d; send_at := (d - 1) + c; return;
    end if;
  end loop;
end $$;
revoke execute on function auto_order_next(auto_orders) from public, anon, authenticated;

-- Ապրանքների ստուգում. մատակարարինն է, քանակը՝ դրական
create or replace function auto_order_items_ok(p_firm uuid, p_items jsonb) returns boolean
language sql stable security definer set search_path = public as $$
  select jsonb_typeof(p_items) = 'array' and jsonb_array_length(p_items) between 1 and 200
    and not exists (select 1 from jsonb_array_elements(p_items) x
                    where coalesce((x->>'qty')::numeric, 0) <= 0
                       or not exists (select 1 from products p where p.id = (x->>'product_id')::uuid and p.firm_id = p_firm))
$$;
revoke execute on function auto_order_items_ok(uuid, jsonb) from public, anon, authenticated;

-- Ստեղծել կամ փոխել (միայն խանութը)
create or replace function save_auto_order(p_id uuid, p_shop uuid, p_firm uuid, p_name text, p_items jsonb, p_days int[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare aid uuid; allowed int[];
begin
  if not is_shop_member(p_shop) then raise exception 'Միայն խանութը'; end if;
  if not exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = p_firm and status = 'active') then raise exception 'Դուք կապված չեք այս մատակարարին'; end if;
  if coalesce(btrim(p_name), '') = '' then raise exception 'Գրեք անունը'; end if;
  if not auto_order_items_ok(p_firm, p_items) then raise exception 'Ստուգեք ապրանքներն ու քանակները'; end if;
  allowed := (auto_order_line(p_shop, p_firm)).days;
  if coalesce(cardinality(p_days), 0) = 0 or not (p_days <@ allowed) then raise exception 'Ընտրեք մատակարարի առաքման օրերից'; end if;
  if p_id is null then
    perform pg_advisory_xact_lock(hashtext('auto' || p_shop::text || p_firm::text));
    if (select count(*) from auto_orders where shop_id = p_shop and firm_id = p_firm) >= 2 then
      raise exception 'Մեկ մատակարարի մոտ՝ առավելագույնը 2 ավտոմատ պատվեր';
    end if;
    insert into auto_orders (shop_id, firm_id, name, items, days) values (p_shop, p_firm, btrim(p_name), p_items, (select array_agg(distinct d order by d) from unnest(p_days) d))
      returning id into aid;
  else
    update auto_orders set name = btrim(p_name), items = p_items, days = (select array_agg(distinct d order by d) from unnest(p_days) d)
      where id = p_id and shop_id = p_shop and firm_id = p_firm returning id into aid;
    if aid is null then raise exception 'Չի գտնվել'; end if;
  end if;
  return aid;
end $$;

-- Միացնել / անջատել / դադար մինչև
create or replace function set_auto_order(p_id uuid, p_active boolean, p_paused_until date default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  update auto_orders set active = p_active, paused_until = case when p_paused_until > current_date then p_paused_until end
    where id = p_id and is_shop_member(shop_id);
  if not found then raise exception 'Չի գտնվել'; end if;
end $$;

-- Հաջորդ առաքումը (էկրանի համար)
create or replace function auto_order_upcoming(p_id uuid)
returns table (delivery date, send_at timestamp, status text, items jsonb)
language sql stable security definer set search_path = public as $$
  select n.delivery, n.send_at, coalesce(r.status, 'planned'), r.items
  from auto_orders a cross join lateral auto_order_next(a) n
  left join auto_order_runs r on r.auto_order_id = a.id and r.delivery = n.delivery
  where a.id = p_id and is_shop_member(a.shop_id) and a.active and n.delivery is not null
$$;

-- «⏭ Բաց թողնել այս անգամ» (p_skip) կամ «✏️ Փոխել այս անգամ» (p_items) կամ վերադարձնել սովորականին (երկուսն էլ null/false)
create or replace function auto_order_this_time(p_id uuid, p_skip boolean, p_items jsonb default null) returns void
language plpgsql security definer set search_path = public as $$
declare a auto_orders; n record;
begin
  select * into a from auto_orders where id = p_id and is_shop_member(shop_id);
  if a.id is null then raise exception 'Չի գտնվել'; end if;
  select * into n from auto_order_next(a);
  if n.delivery is null then raise exception 'Մոտակա առաքում չկա'; end if;
  if p_items is not null and not auto_order_items_ok(a.firm_id, p_items) then raise exception 'Ստուգեք ապրանքներն ու քանակները'; end if;
  insert into auto_order_runs (auto_order_id, delivery, status, items) values (p_id, n.delivery, case when p_skip then 'skipped' else 'planned' end, p_items)
    on conflict (auto_order_id, delivery) do update set status = excluded.status, items = excluded.items
    where auto_order_runs.status in ('planned', 'skipped');
end $$;

revoke execute on function save_auto_order(uuid, uuid, uuid, text, jsonb, int[]), set_auto_order(uuid, boolean, date), auto_order_upcoming(uuid),
  auto_order_this_time(uuid, boolean, jsonb) from public, anon;
grant execute on function save_auto_order(uuid, uuid, uuid, text, jsonb, int[]), set_auto_order(uuid, boolean, date), auto_order_upcoming(uuid),
  auto_order_this_time(uuid, boolean, jsonb) to authenticated;

-- Ուղարկել մեկ ավտոմատ պատվեր (ներքին)
create or replace function auto_order_send(a auto_orders, p_delivery date) returns void
language plpgsql security definer set search_path = public as $$
declare
  l shop_firm_links := (select l from shop_firm_links l where l.shop_id = a.shop_id and l.firm_id = a.firm_id);
  its jsonb := coalesce((select items from auto_order_runs where auto_order_id = a.id and delivery = p_delivery), a.items);
  fname text := (select name from firms where id = a.firm_id);
  users uuid[] := array(select user_id from shop_members where shop_id = a.shop_id);
  oid uuid; x jsonb; pname text; skipped text[] := '{}'; n int := 0;
begin
  insert into auto_order_runs (auto_order_id, delivery) values (a.id, p_delivery) on conflict do nothing;
  begin
    if l.shop_id is null or l.status <> 'active' then raise exception 'Կապը մատակարարի հետ ակտիվ չէ'; end if;
    insert into orders (shop_id, firm_id, manager_id, assignee_id, status, delivery_date, auto_order_id)
      values (a.shop_id, a.firm_id, l.manager_id, l.manager_id, 'sent', p_delivery, a.id) returning id into oid;
    for x in select * from jsonb_array_elements(its) loop
      select name into pname from products where id = (x->>'product_id')::uuid;
      begin
        if not exists (select 1 from products where id = (x->>'product_id')::uuid and firm_id = a.firm_id and in_stock and archived_at is null) then
          raise exception 'չկա';
        end if;
        insert into order_items (order_id, product_id, qty, price) values (oid, (x->>'product_id')::uuid, (x->>'qty')::numeric, 0);
        n := n + 1;
      exception when others then
        skipped := skipped || coalesce(pname, '?');
      end;
    end loop;
    if n = 0 then raise exception 'Ապրանքներից ոչ մեկը առկա չէ'; end if;
    perform check_order_limits(oid);
    insert into order_events (order_id, actor_name, text) values (oid, (select name from shops where id = a.shop_id),
      '🔁 Ավտոմատ պատվեր՝ «' || a.name || '»' || case when cardinality(skipped) > 0 then ' · բաց թողնված (չկա)՝ ' || array_to_string(skipped, ', ') else '' end);
    update auto_order_runs set status = 'sent', order_id = oid, note = nullif(array_to_string(skipped, ', '), '') where auto_order_id = a.id and delivery = p_delivery;
    update auto_orders set last_prices = (select jsonb_object_agg(product_id, price) from order_items where order_id = oid) where id = a.id;
    perform push_to_users(users, fname, '🔁 Ավտոմատ պատվերը ուղարկված է մենեջերին · ' || to_char(p_delivery, 'DD.MM')
      || case when cardinality(skipped) > 0 then ' · չկա՝ ' || array_to_string(skipped, ', ') else '' end, jsonb_build_object('orderId', oid));
  exception when others then
    update auto_order_runs set status = 'failed', note = sqlerrm where auto_order_id = a.id and delivery = p_delivery;
    perform push_to_users(users, fname, '🔁 Ավտոմատ պատվերը չուղարկվեց՝ ' || sqlerrm, jsonb_build_object('url', '/shop/auto'));
  end;
end $$;
revoke execute on function auto_order_send(auto_orders, date) from public, anon, authenticated;

-- Cron (ամեն 5 րոպե). 30 րոպե առաջ՝ հիշեցում, ժամին՝ ուղարկում
create or replace function auto_orders_tick() returns void
language plpgsql security definer set search_path = public as $$
declare
  now_am timestamp := now() at time zone 'Asia/Yerevan';
  a auto_orders; c time; d date; send_at timestamp; r auto_order_runs; changes text;
begin
  for a in select * from auto_orders where active loop
    c := (auto_order_line(a.shop_id, a.firm_id)).cutoff;
    if c is null then continue; end if;
    -- վաղը կամ այսօր (եթե ուղարկման ժամը հենց հիմա է անցել)
    foreach d in array array[now_am::date + 1, now_am::date] loop
      send_at := (d - 1) + c;
      continue when not (extract(isodow from d)::int = any (a.days)) or (a.paused_until is not null and d <= a.paused_until);
      select * into r from auto_order_runs where auto_order_id = a.id and delivery = d;
      if r.status in ('skipped', 'sent', 'failed') then continue; end if;
      if now_am >= send_at and now_am < send_at + interval '3 hours' then
        perform auto_order_send(a, d);
      elsif now_am >= send_at - interval '30 minutes' and now_am < send_at and r.reminded_at is null then
        select string_agg(p.name || '՝ ' || trim_scale((a.last_prices->>p.id::text)::numeric)::text || ' → ' || trim_scale(price_for(a.shop_id, p.id))::text || ' ֏', ', ')
          into changes
          from jsonb_array_elements(coalesce(r.items, a.items)) x join products p on p.id = (x->>'product_id')::uuid
          where a.last_prices ? p.id::text and (a.last_prices->>p.id::text)::numeric <> price_for(a.shop_id, p.id);
        insert into auto_order_runs (auto_order_id, delivery, reminded_at) values (a.id, d, now())
          on conflict (auto_order_id, delivery) do update set reminded_at = now();
        perform push_to_users(array(select user_id from shop_members where shop_id = a.shop_id), (select name from firms where id = a.firm_id),
          '🔁 Ունեք ավտոմատ պատվեր «' || a.name || '»։ Անջատեք կամ փոխեք, թե չէ ' || to_char(send_at, 'HH24:MI') || '-ին պատվերը կգնա մենեջերին'
          || coalesce(' · գինը փոխվել է՝ ' || changes, ''), jsonb_build_object('url', '/shop/auto'));
      end if;
    end loop;
  end loop;
end $$;
revoke execute on function auto_orders_tick() from public, anon, authenticated;
