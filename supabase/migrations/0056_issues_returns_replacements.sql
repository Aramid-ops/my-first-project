-- Փուլ 5 (SPEC §47). ⚠️ Խնդիր → մենեջերը՝ ↩️ վերադարձ / 🔄 փոխարինում տեղում / 🔄 հաջորդ պատվերին / ✕ մերժել (պատճառով)
-- Վերադարձ. վարորդը «✓ Վերցրի» → խանութի պարտքը նվազում է հենց այդ պահին (կրեդիտ չկա, §41)
-- Փոխարինում հաջորդ պատվերին՝ 0 ֏ տող «🔄», հղումով սկզբնական խնդրին. խնդրի ժամկետ՝ լռելյայն 10 օր առաքումից

alter table order_issues add column if not exists status text not null default 'open';
alter table order_issues drop constraint if exists order_issues_status_check;
alter table order_issues add constraint order_issues_status_check
  check (status in ('open', 'return', 'rejected', 'picked', 'replace_next', 'replaced', 'resolved'));
alter table order_issues add column if not exists reject_reason text;
alter table order_issues add column if not exists driver_id uuid references employees(id) on delete set null;
alter table order_issues add column if not exists picked_at timestamptz;
alter table order_issues add column if not exists amount numeric;              -- պարտքից հանվող գումարը (վերցնելիս)
alter table order_issues add column if not exists replace_order_id uuid references orders(id) on delete set null;
update order_issues set status = 'resolved' where resolved_at is not null and status = 'open';

alter table order_items add column if not exists replacement_of uuid references order_issues(id) on delete set null;
alter table shop_firm_links add column if not exists return_days int check (return_days between 0 and 60);   -- null → 10

-- Խնդրի ժամկետ. առաքումից հետո return_days օր (լռելյայն 10)
create or replace function order_issues_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare o orders; d int;
begin
  select * into o from orders where id = new.order_id;
  -- տեղում (առաքման պահին) կամ ստանալուց հետո
  if o.status not in ('on_the_way', 'delivered') then raise exception 'Խնդիր կարելի է նշել միայն ստացված պատվերի համար'; end if;
  select coalesce(return_days, 10) into d from shop_firm_links where shop_id = o.shop_id and firm_id = o.firm_id;
  if o.delivery_date + coalesce(d, 10) < current_date then raise exception 'Խնդիր նշելու ժամկետն անցել է (% օր)', coalesce(d, 10); end if;
  new.status := 'open'; new.amount := null; new.picked_at := null; new.resolved_at := null; new.resolved_by := null;
  new.driver_id := null; new.reject_reason := null; new.replace_order_id := null;
  return new;
end $$;
revoke execute on function order_issues_guard() from public, anon, authenticated;
drop trigger if exists order_issues_guard on order_issues;
create trigger order_issues_guard before insert on order_issues for each row execute function order_issues_guard();

-- Մենեջերի (ղեկավարի, ֆիրմայի աշխատողի) որոշումը
create or replace function decide_issue(p_issue uuid, p_action text, p_driver uuid default null, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  i order_issues := (select i from order_issues i where i.id = p_issue);
  o orders := (select o from orders o where o.id = i.order_id);
  pname text := (select name from products where id = i.product_id);
  shop_users uuid[] := array(select user_id from shop_members where shop_id = o.shop_id);
  fname text := (select name from firms where id = o.firm_id);
  drv uuid;
begin
  if i.id is null or me.id is null or o.firm_id <> me.firm_id then raise exception 'Չի գտնվել'; end if;
  if me.role = 'manager' and o.manager_id <> me.id and firm_has_admin(o.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if i.status <> 'open' then raise exception 'Խնդիրն արդեն որոշված է'; end if;
  if p_action = 'reject' then
    if coalesce(trim(p_reason), '') = '' then raise exception 'Գրեք մերժման պատճառը'; end if;
    update order_issues set status = 'rejected', reject_reason = trim(p_reason), resolved_at = now(), resolved_by = me.name where id = p_issue;
    perform push_to_users(shop_users, fname, '✕ Խնդիրը մերժված է՝ ' || trim(p_reason), jsonb_build_object('orderId', o.id));
  elsif p_action = 'return' then
    if coalesce(i.qty, 0) <= 0 then raise exception 'Վերադարձի համար պետք է քանակ (խանութը չի նշել)'; end if;
    drv := coalesce(p_driver, o.driver_id);
    if drv is not null and not exists (select 1 from employees where id = drv and firm_id = o.firm_id and active) then raise exception 'Վարորդը չի գտնվել'; end if;
    update order_issues set status = 'return', driver_id = drv, resolved_by = me.name where id = p_issue;
    perform push_to_users(shop_users, fname, '↩️ Վերադարձն ընդունված է. վարորդը կվերցնի ' || coalesce(pname, ''), jsonb_build_object('orderId', o.id));
    if drv is not null then
      perform push_to_users(array(select user_id from employees where id = drv and user_id is not null),
        '↩️ Վերցնել՝ ' || (select name from shops where id = o.shop_id), coalesce(pname, '') || ' × ' || trim_scale(i.qty)::text, jsonb_build_object('orderId', o.id));
    end if;
  elsif p_action = 'replace_now' then
    update order_issues set status = 'replaced', resolved_at = now(), resolved_by = me.name where id = p_issue;
    perform push_to_users(shop_users, fname, '🔄 Փոխարինված է տեղում՝ ' || coalesce(pname, ''), jsonb_build_object('orderId', o.id));
  elsif p_action = 'replace_next' then
    if coalesce(i.qty, 0) <= 0 then raise exception 'Փոխարինման համար պետք է քանակ'; end if;
    update order_issues set status = 'replace_next', resolved_by = me.name where id = p_issue;
    perform push_to_users(shop_users, fname, '🔄 ' || coalesce(pname, '') || ' × ' || trim_scale(i.qty)::text || '՝ կբերենք հաջորդ պատվերով (0 ֏)', jsonb_build_object('orderId', o.id));
  elsif p_action = 'resolve' then
    update order_issues set status = 'resolved', resolved_at = now(), resolved_by = me.name where id = p_issue;
    perform push_to_users(shop_users, fname, '✓ Խնդիրը լուծված է', jsonb_build_object('orderId', o.id));
  else
    raise exception 'Անհայտ գործողություն';
  end if;
end $$;
revoke execute on function decide_issue(uuid, text, uuid, text) from public, anon;
grant execute on function decide_issue(uuid, text, uuid, text) to authenticated;

-- Հին «✓ Լուծված է» կոճակը՝ նույն տրամաբանությամբ
create or replace function resolve_issue(p_issue uuid) returns void
language sql security definer set search_path = public as $$ select decide_issue(p_issue, 'resolve') $$;

-- Վարորդը (կամ մենեջերը) վերցրեց → պարտքը նվազում է, ապրանքը վերադառնում է պահեստ (եթե հաշվառվում է)
create or replace function pick_return(p_issue uuid) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  i order_issues := (select i from order_issues i where i.id = p_issue);
  o orders := (select o from orders o where o.id = i.order_id);
  amt numeric;
begin
  if i.id is null or me.id is null or o.firm_id <> me.firm_id or i.status <> 'return' then raise exception 'Չի գտնվել'; end if;
  if not (i.driver_id = me.id or me.role in ('admin', 'manager', 'staff')) then raise exception 'Թույլտվություն չունեք'; end if;
  select round(i.qty * coalesce(it.final_price, it.price), 2) into amt from order_items it
    where it.order_id = o.id and it.product_id = i.product_id and it.replacement_of is null order by it.id limit 1;
  update order_issues set status = 'picked', picked_at = now(), amount = coalesce(amt, 0), resolved_at = now(),
    resolved_by = coalesce(resolved_by, me.name) where id = p_issue;
  insert into order_events (order_id, actor_user, actor_name, text) values (o.id, auth.uid(), me.name,
    '↩️ Վերադարձ վերցված՝ ' || (select name from products where id = i.product_id) || ' × ' || trim_scale(i.qty)::text || ' · −' || trim_scale(coalesce(amt, 0))::text || ' ֏');
  if exists (select 1 from stock_moves where product_id = i.product_id) then
    insert into stock_moves (firm_id, product_id, qty, kind, order_id, note, employee_id)
      values (o.firm_id, i.product_id, i.qty, 'in', o.id, '↩️ Վերադարձ՝ ' || (select name from shops where id = o.shop_id), me.id);
  end if;
  perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id), (select name from firms where id = o.firm_id),
    '↩️ Վերադարձը վերցված է · պարտքը նվազեց ' || trim_scale(round(coalesce(amt, 0)))::text || ' ֏', jsonb_build_object('orderId', o.id));
  return coalesce(amt, 0);
end $$;
revoke execute on function pick_return(uuid) from public, anon;
grant execute on function pick_return(uuid) to authenticated;

-- Վարորդի «վերցնելու բան կա» ցանկը
create or replace function my_pickups()
returns table (issue_id uuid, order_id uuid, shop_id uuid, shop text, address text, phone text, product text, qty numeric, unit text, note text)
language sql stable security definer set search_path = public as $$
  select i.id, o.id, s.id, s.name, s.address, s.phone, p.name, i.qty, p.unit, i.note
  from order_issues i join orders o on o.id = i.order_id join shops s on s.id = o.shop_id join products p on p.id = i.product_id
  where i.status = 'return' and i.driver_id = (select (my_employee()).id)
  order by s.name
$$;
revoke execute on function my_pickups() from public, anon;
grant execute on function my_pickups() to authenticated;

-- Տողի պաշտպանություն + 🔄 փոխարինման բացառություն
create or replace function order_items_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p products;
  o orders;
  k numeric;
begin
  if tg_op = 'UPDATE' and current_setting('app.order_edit', true) = 'on' then return new; end if;
  -- 🔄 փոխարինում (0 ֏)՝ միայն orders_add_replacements-ից
  if tg_op = 'INSERT' and new.replacement_of is not null and current_setting('app.replacement', true) = 'on' then
    new.price := 0; new.sent_qty := null; new.final_price := null; new.sub_product_id := null; new.sub_qty := null; new.sub_status := null;
    return new;
  end if;
  if tg_op = 'INSERT' then new.replacement_of := null; else new.replacement_of := old.replacement_of; end if;
  select * into o from orders where id = new.order_id;
  select * into p from products where id = new.product_id;
  if p.id is null or o.id is null or p.firm_id <> o.firm_id then
    raise exception 'Ապրանքը չի պատկանում այս մատակարարին';
  end if;
  if tg_op = 'INSERT' then
    if not p.in_stock then raise exception 'Ապրանքը առկա չէ. %', p.name; end if;
    if new.qty < p.min_qty then raise exception 'Նվազագույն քանակը՝ % %', trim_scale(p.min_qty), p.unit; end if;
    k := (new.qty - p.min_qty) / p.step;
    if k <> trunc(k) then raise exception 'Քանակը պետք է լինի % քայլով', trim_scale(p.step); end if;
    new.price := price_for(o.shop_id, p.id);
    new.sent_qty := null; new.final_price := null;
    new.sub_product_id := null; new.sub_qty := null; new.sub_status := null;
  else
    new.price := old.price;
    new.product_id := old.product_id;
    new.order_id := old.order_id;
    new.sent_qty := old.sent_qty;
    new.final_price := old.final_price;
    new.sub_product_id := old.sub_product_id;
    new.sub_qty := old.sub_qty;
    new.sub_status := old.sub_status;
  end if;
  return new;
end $$;

-- Հաջորդ պատվերին՝ 🔄 փոխարինում 0 ֏ (պատվերը ստեղծվելիս)
create or replace function orders_add_replacements() returns trigger
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  perform set_config('app.replacement', 'on', true);
  for r in select i.*, o.invoice_number src_invoice from order_issues i join orders o on o.id = i.order_id
           where i.status = 'replace_next' and o.shop_id = new.shop_id and o.firm_id = new.firm_id loop
    insert into order_items (order_id, product_id, qty, price, replacement_of) values (new.id, r.product_id, r.qty, 0, r.id);
    update order_issues set status = 'replaced', replace_order_id = new.id, resolved_at = now() where id = r.id;
    insert into order_events (order_id, actor_name, text) values (new.id, 'Մատակարար',
      '🔄 Փոխարինում՝ ' || (select name from products where id = r.product_id) || ' × ' || trim_scale(r.qty)::text || ', 0 ֏ (խնդիր՝ պատվեր ' || coalesce('№' || r.src_invoice, 'նախորդ') || ')');
  end loop;
  perform set_config('app.replacement', 'off', true);
  return null;
end $$;
revoke execute on function orders_add_replacements() from public, anon, authenticated;
drop trigger if exists orders_add_replacements on orders;
create trigger orders_add_replacements after insert on orders for each row execute function orders_add_replacements();

-- Պարտք = առաքված − վերցված վերադարձներ − հաստատված վճարումներ
create or replace function debts()
returns table (shop_id uuid, firm_id uuid, delivered numeric, paid numeric, pending numeric, debt numeric)
language sql stable security invoker set search_path = public as $$
  with d as (
    select o.shop_id, o.firm_id, sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price)) amt
    from orders o join order_items i on i.order_id = o.id
    where o.status = 'delivered' group by 1, 2
  ), r as (
    select o.shop_id, o.firm_id, sum(x.amount) amt from order_issues x join orders o on o.id = x.order_id
    where x.status = 'picked' group by 1, 2
  ), p as (
    select shop_id, firm_id,
      sum(amount) filter (where confirmed_at is not null) paid,
      sum(amount) filter (where confirmed_at is null) pending
    from payments group by 1, 2
  )
  select coalesce(d.shop_id, p.shop_id), coalesce(d.firm_id, p.firm_id),
    coalesce(d.amt, 0) - coalesce(r.amt, 0), coalesce(p.paid, 0), coalesce(p.pending, 0),
    coalesce(d.amt, 0) - coalesce(r.amt, 0) - coalesce(p.paid, 0)
  from d full join p on p.shop_id = d.shop_id and p.firm_id = d.firm_id
  left join r on r.shop_id = coalesce(d.shop_id, p.shop_id) and r.firm_id = coalesce(d.firm_id, p.firm_id)
$$;

create or replace function overdue_debts()
returns table (shop_id uuid, firm_id uuid, overdue numeric, days_late int)
language sql stable security invoker set search_path = public as $$
  select l.shop_id, l.firm_id,
    greatest(0, coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price)), 0)
      - coalesce((select sum(x.amount) from order_issues x join orders o2 on o2.id = x.order_id where o2.shop_id = l.shop_id and o2.firm_id = l.firm_id and x.status = 'picked'), 0)
      - coalesce((select sum(amount) from payments p where p.shop_id = l.shop_id and p.firm_id = l.firm_id and p.confirmed_at is not null), 0)),
    coalesce(max(current_date - (o.delivery_date + l.payment_days)), 0)::int
  from shop_firm_links l
  join orders o on o.shop_id = l.shop_id and o.firm_id = l.firm_id and o.status = 'delivered' and o.delivery_date + l.payment_days < current_date
  join order_items i on i.order_id = o.id
  where l.payment_days is not null
  group by l.shop_id, l.firm_id
$$;
