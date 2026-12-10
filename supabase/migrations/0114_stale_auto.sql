-- SPEC §118. «📋 Իմ ապրանքները». 🤖 Ինքը (stale_days = 0՝ ամեն ապրանքի սովորական պարբերականությունը), հիշեցում օր առաջ + ⏰ push;
-- պահեստ՝ «➕ Նոր ապրանք» մեկ քայլով (ապրանք + մուտք)
alter table shops drop constraint if exists shops_stale_days_check;
alter table shops add constraint shops_stale_days_check check (stale_days between 0 and 365);
alter table shops alter column stale_days set default 0;
alter table firms drop constraint if exists firms_stale_days_check;
alter table firms add constraint firms_stale_days_check check (stale_days between 0 and 365);
alter table firms alter column stale_days set default 0;
-- չփոխված լռելյայնը (20)՝ 🤖 Ինքը
update shops set stale_days = 0 where stale_days = 20;
update firms set stale_days = 0 where stale_days = 20;

-- սովորական պարբերականությունը (օր). ֆիքսված, կամ օրերի միջև տարբերությունների միջինը (median), քիչ տվյալի դեպքում՝ 20
create or replace function usual_gap(p_days date[], p_fixed int) returns int
language sql immutable set search_path = public as $$
  select case when p_fixed > 0 then p_fixed
    when cardinality(p_days) >= 2 then greatest(1, round((select percentile_cont(0.5) within group (order by g) from (
      select d - lag(d) over (order by d) g from unnest(p_days) d) x where g is not null))::int)
    else 20 end
$$;

-- ⏰ ամեն առավոտ՝ «վաղը պատվիրելու / մուտքի օրն է» (սովորականից 1 օր առաջ)
create or replace function stale_reminders() returns void
language plpgsql security definer set search_path = public as $$
declare r record; today date := (now() at time zone 'Asia/Yerevan')::date;
begin
  for r in
    with d as (
      select o.shop_id, i.product_id, array_agg(distinct (o.created_at at time zone 'Asia/Yerevan')::date) days
      from orders o join order_items i on i.order_id = o.id
      where o.status <> 'returned' and o.created_at > now() - interval '180 days' group by 1, 2)
    select d.shop_id, string_agg(p.name, ', ' order by p.name) names
    from d join shops s on s.id = d.shop_id join products p on p.id = d.product_id
    where today - (select max(x) from unnest(d.days) x) = usual_gap(d.days, s.stale_days) - 1
    group by d.shop_id
  loop
    perform push_to_users(array(select user_id from shop_members where shop_id = r.shop_id), '⏰ Վաղը պատվիրելու օրն է', r.names, jsonb_build_object('tab', 'items'));
  end loop;
  for r in
    with d as (
      select m.firm_id, m.product_id, array_agg(distinct (m.created_at at time zone 'Asia/Yerevan')::date) days
      from stock_moves m where m.kind = 'in' and m.undone_at is null and m.order_id is null and m.created_at > now() - interval '180 days' group by 1, 2)
    select d.firm_id, string_agg(p.name, ', ' order by p.name) names
    from d join firms f on f.id = d.firm_id join products p on p.id = d.product_id
    where p.archived_at is null and today - (select max(x) from unnest(d.days) x) = usual_gap(d.days, f.stale_days) - 1
    group by d.firm_id
  loop
    perform push_to_users(array(select e.user_id from employees e where e.firm_id = r.firm_id and e.active and e.user_id is not null and emp_has_perm(e.id, 'stock')),
      '⏰ Վաղը մուտքի օրն է', r.names, jsonb_build_object('tab', 'items'));
  end loop;
end $$;
revoke execute on function stale_reminders() from public, anon, authenticated;

-- 📦 ➕ Նոր ապրանք՝ պահեստից. ապրանք + 📥 մուտք; գին չկա → չի երևում, մենեջերին՝ «դրեք գինը»
create or replace function warehouse_new_product(p_name text, p_unit text, p_qty numeric, p_price numeric default null, p_category text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); pid uuid;
begin
  if me.id is null or not has_perm('stock', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(p_qty, 0) <= 0 then raise exception 'Գրեք անունը և քանակը'; end if;
  if p_price is not null and p_price <= 0 then raise exception 'Գինը պետք է լինի 0-ից մեծ'; end if;
  insert into products (firm_id, name, unit, price, category, category_auto, in_stock)
    values (me.firm_id, trim(p_name), p_unit, coalesce(p_price, 0), nullif(trim(p_category), ''), nullif(trim(p_category), '') is null, false)
    returning id into pid;
  insert into stock_moves (firm_id, product_id, qty, kind, note, employee_id) values (me.firm_id, pid, p_qty, 'in', '➕ Նոր ապրանք', me.id);
  if p_price is null then
    update products set in_stock = false where id = pid;
    perform push_to_users(array(select user_id from employees where firm_id = me.firm_id and role in ('admin', 'manager') and active and user_id is not null),
      '🆕 Պահեստում նոր ապրանք', trim(p_name) || '՝ դրեք գինը, որ խանութները տեսնեն', jsonb_build_object('productId', pid));
  end if;
  return pid;
end $$;
revoke execute on function warehouse_new_product(text, text, numeric, numeric, text) from public, anon;
grant execute on function warehouse_new_product(text, text, numeric, numeric, text) to authenticated;

-- գինը դրվեց (0 → >0), պահեստում կա → ապրանքը երևում է
create or replace function products_price_on() returns trigger
language plpgsql set search_path = public as $$
begin
  if old.price = 0 and new.price > 0 and new.track_stock and not new.in_stock
     and (not new.category_auto or coalesce(new.category, 'Այլ') <> 'Այլ')
     and coalesce((select sum(qty) from stock_moves where product_id = new.id), 0) > 0 then
    new.in_stock := true;
  end if;
  return new;
end $$;
drop trigger if exists products_price_on on products;
create trigger products_price_on before update of price on products for each row execute function products_price_on();
