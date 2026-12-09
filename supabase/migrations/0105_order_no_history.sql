-- SPEC §104. Պատվերի № (ամեն մատակարարի համար առանձին), հաշվետվություն՝ առանց պատվերների ցանկի,
-- խանութի/մատակարարի տողում՝ id և 💳 վերջին վճարումը; push-երում՝ №։

-- 1. orders.order_no
alter table orders add column if not exists order_no int;
update orders o set order_no = x.n
  from (select id, row_number() over (partition by firm_id order by created_at, id) n from orders) x
  where x.id = o.id and o.order_no is null;
alter table orders alter column order_no set not null;
create unique index if not exists orders_firm_no on orders (firm_id, order_no);

-- նորին՝ հաջորդ համարը (մատակարարի մեջ, կողպեքով); փոխել չի կարելի
create or replace function orders_order_no() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.order_no := old.order_no;
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('order_no:' || new.firm_id::text, 0));
  new.order_no := coalesce((select max(order_no) from orders where firm_id = new.firm_id), 0) + 1;
  return new;
end $$;
revoke execute on function orders_order_no() from public, anon, authenticated;
drop trigger if exists orders_order_no on orders;
create trigger orders_order_no before insert or update of order_no on orders
  for each row execute function orders_order_no();

-- 2. Push-երում՝ «Կարաս · № 12»
do $$
declare d text; d0 text; fn text;
begin
  foreach fn in array array['orders_notify()', 'orders_recipients_push()'] loop
    d := pg_get_functiondef(fn::regprocedure); d0 := d;
    d := replace(d, 'shop_name text := (select name from shops where id = new.shop_id);',
                    'shop_name text := (select name from shops where id = new.shop_id) || '' · № '' || new.order_no;');
    if d = d0 then raise exception '% : patch failed', fn; end if;
    execute d;
  end loop;
  d := pg_get_functiondef('orders_notify()'::regprocedure); d0 := d;
  d := replace(d, 'firm_name text := (select name from firms where id = new.firm_id);',
                  'firm_name text := (select name from firms where id = new.firm_id) || '' · № '' || new.order_no;');
  if d = d0 then raise exception 'orders_notify firm: patch failed'; end if;
  execute d;
end $$;

-- 3. Հաշվետվություն
create or replace function _report(p_uid uuid, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  e employees;
  sid uuid;
  scope text;
  res jsonb;
  groups jsonb := '[]';
  plan jsonb;
  m0 date := date_trunc('month', p_to)::date;
begin
  select * into e from employees where user_id = p_uid and active limit 1;
  if e.id is null then select shop_id into sid from shop_members where user_id = p_uid limit 1; end if;
  scope := case when sid is not null then 'shop' when e.id is null then null when e.role = 'driver' then 'driver'
                when e.role = 'manager' then 'manager' else 'firm' end;
  if scope is null then return null; end if;

  drop table if exists _r_o;
  create temp table _r_o as
    select o.id, o.shop_id, o.firm_id, o.manager_id, o.status, o.created_at,
      (select coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price, 0)), 0) from order_items i where i.order_id = o.id) amt
    from orders o
    where (o.created_at at time zone 'Asia/Yerevan')::date between p_from and p_to and o.status <> 'returned'
      and case scope when 'shop' then o.shop_id = sid when 'driver' then o.driver_id = e.id
                     when 'manager' then o.firm_id = e.firm_id and o.manager_id = e.id else o.firm_id = e.firm_id end;
  -- վճարումներ (հաստատված ժամանակահատվածում) և ընթացիկ պարտք՝ նույն շրջանակով
  drop table if exists _r_p;
  create temp table _r_p as
    select d.shop_id, d.firm_id, d.debt,
      (select coalesce(sum(p.amount), 0) from payments p where p.shop_id = d.shop_id and p.firm_id = d.firm_id
         and p.confirmed_at >= p_from and p.confirmed_at < p_to + 1) paid
    from debts() d
    where case scope when 'shop' then d.shop_id = sid when 'driver' then false
                     when 'manager' then d.firm_id = e.firm_id
                       and exists (select 1 from shop_firm_links l where l.shop_id = d.shop_id and l.firm_id = d.firm_id and l.manager_id = e.id)
                     else d.firm_id = e.firm_id end;

  res := jsonb_build_object('scope', scope, 'from', p_from, 'to', p_to,
    'title', case scope when 'shop' then (select name from shops where id = sid) else (select name from firms where id = e.firm_id) end
             || case when scope in ('manager', 'driver') then ' · ' || e.name else '' end,
    'totals', jsonb_build_object(
      'orders', (select count(*) from _r_o), 'ordered', (select coalesce(sum(amt), 0) from _r_o),
      'delivered', (select coalesce(sum(amt), 0) from _r_o where status = 'delivered'),
      'delivered_count', (select count(*) from _r_o where status = 'delivered'),
      'paid', (select coalesce(sum(paid), 0) from _r_p), 'debt', (select coalesce(sum(debt), 0) from _r_p)));

  if scope = 'shop' then
    groups := groups || jsonb_build_object('title', 'Ըստ մատակարարների', 'money', true, 'rows', coalesce((
      select jsonb_agg(x order by x->>'name') from (
        select jsonb_build_object('id', f.id, 'name', f.name,
          'last_pay', (select jsonb_build_object('at', p.confirmed_at, 'amount', p.amount) from payments p
            where p.shop_id = sid and p.firm_id = f.id and p.confirmed_at is not null order by p.confirmed_at desc limit 1),
          'orders', (select count(*) from _r_o o where o.firm_id = f.id), 'ordered', (select coalesce(sum(amt), 0) from _r_o o where o.firm_id = f.id),
          'delivered', (select coalesce(sum(amt), 0) from _r_o o where o.firm_id = f.id and o.status = 'delivered'),
          'paid', (select coalesce(sum(paid), 0) from _r_p p where p.firm_id = f.id), 'debt', (select coalesce(sum(debt), 0) from _r_p p where p.firm_id = f.id)) x
        from firms f where f.id in (select firm_id from _r_o union select firm_id from _r_p)) t), '[]'));
  else
    -- ըստ խանութների (բոլորին, բացի խանութից)
    groups := groups || jsonb_build_object('title', 'Ըստ խանութների', 'money', scope <> 'driver', 'rows', coalesce((
      select jsonb_agg(x order by (x->>'ordered')::numeric desc) from (
        select jsonb_build_object('id', s.id, 'name', s.name,
          'last_pay', case when scope <> 'driver' then (select jsonb_build_object('at', p.confirmed_at, 'amount', p.amount) from payments p
            where p.shop_id = s.id and p.firm_id = e.firm_id and p.confirmed_at is not null order by p.confirmed_at desc limit 1) end,
          'orders', (select count(*) from _r_o o where o.shop_id = s.id), 'ordered', (select coalesce(sum(amt), 0) from _r_o o where o.shop_id = s.id),
          'delivered', (select coalesce(sum(amt), 0) from _r_o o where o.shop_id = s.id and o.status = 'delivered'),
          'paid', (select coalesce(sum(paid), 0) from _r_p p where p.shop_id = s.id), 'debt', (select coalesce(sum(debt), 0) from _r_p p where p.shop_id = s.id)) x
        from shops s where s.id in (select shop_id from _r_o union select shop_id from _r_p)) t), '[]'));
  end if;

  if scope = 'firm' then
    groups := jsonb_build_object('title', 'Ըստ մենեջերների', 'money', false, 'rows', coalesce((
      select jsonb_agg(x order by (x->>'ordered')::numeric desc) from (
        select jsonb_build_object('name', coalesce(m.name, 'Առանց մենեջերի'),
          'orders', count(*), 'ordered', sum(o.amt), 'delivered', coalesce(sum(o.amt) filter (where o.status = 'delivered'), 0),
          'plan', (select amount from manager_plans pl where pl.employee_id = m.id and pl.month = m0)) x
        from _r_o o left join employees m on m.id = o.manager_id group by m.id, m.name) t), '[]'))
      || groups
      || jsonb_build_object('title', 'Ըստ գծերի', 'money', false, 'rows', coalesce((
      select jsonb_agg(x order by (x->>'ordered')::numeric desc) from (
        select jsonb_build_object('name', coalesce(ln.name, 'Առանց գծի'), 'orders', count(*), 'ordered', sum(o.amt),
          'delivered', coalesce(sum(o.amt) filter (where o.status = 'delivered'), 0)) x
        from _r_o o left join shop_firm_links l on l.shop_id = o.shop_id and l.firm_id = o.firm_id
        left join lines ln on ln.id = l.line_id group by ln.id, ln.name) t), '[]'));
  end if;

  if scope = 'manager' then
    plan := (select jsonb_build_object('amount', pl.amount, 'month', pl.month,
               'done', (select coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price, 0)), 0)
                        from orders o join order_items i on i.order_id = o.id
                        where o.manager_id = e.id and o.status = 'delivered' and o.delivery_date >= m0 and o.delivery_date < (m0 + interval '1 month')::date))
             from manager_plans pl where pl.employee_id = e.id and pl.month = m0);
    res := res || jsonb_build_object('plan', plan, 'can_plan', not firm_has_admin(e.firm_id), 'employee_id', e.id);
  end if;
  drop table if exists _r_p;
  drop table if exists _r_o;
  return res || jsonb_build_object('groups', groups);
end $$;
revoke execute on function _report(uuid, date, date) from public, anon, authenticated;
