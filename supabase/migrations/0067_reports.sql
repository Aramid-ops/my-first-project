-- SPEC §65. 📊 Հաշվետվություններ (ամփոփում).
-- Ով ինչ է տեսնում. խանութ՝ ըստ մատակարարների; ղեկավար և ներքին աշխատող՝ ամբողջ ֆիրման (մենեջերներ, խանութներ, գծեր);
-- մենեջեր՝ իր պատվերներն ըստ խանութների + ամսվա պլան; վարորդ՝ իր առաքումները։
-- Ինքնաշխատ՝ ղեկավարին և մենեջերին push, երբ իրենք են ընտրել (օր/շաբաթ/ամիս, ժամ). սկզբնականը՝ ամսի 1-ին, 09:00։

-- 1. Ամսվա պլան (մենեջերի)
create table if not exists manager_plans (
  employee_id uuid not null references employees(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(14,2) not null check (amount >= 0),
  primary key (employee_id, month)
);
alter table manager_plans enable row level security;
drop policy if exists manager_plans_read on manager_plans;
create policy manager_plans_read on manager_plans for select to authenticated using (
  exists (select 1 from employees e where e.id = manager_plans.employee_id and e.firm_id = (select (my_employee()).firm_id)));
grant select on manager_plans to authenticated;

-- Պլանը դնում է ղեկավարը, իսկ ինքնուրույն մենեջերը՝ ինքն իրեն
create or replace function set_plan(p_employee uuid, p_month date, p_amount numeric) returns void
language plpgsql security definer set search_path = public as $$
declare e employees;
begin
  select * into e from employees where id = p_employee and active and role = 'manager';
  if e.id is null then raise exception 'Մենեջերը չի գտնվել'; end if;
  if not (is_firm_admin(e.firm_id) or (e.user_id = (select auth.uid()) and not firm_has_admin(e.firm_id))) then
    raise exception 'Պլանը դնում է ղեկավարը';
  end if;
  if p_amount is null or p_amount <= 0 then
    delete from manager_plans where employee_id = e.id and month = date_trunc('month', p_month)::date;
  else
    insert into manager_plans values (e.id, date_trunc('month', p_month)::date, p_amount)
      on conflict (employee_id, month) do update set amount = excluded.amount;
  end if;
end $$;
revoke execute on function set_plan(uuid, date, numeric) from public, anon;
grant execute on function set_plan(uuid, date, numeric) to authenticated;

-- 2. Երբ ուղարկել (ամեն մարդ ինքն է ընտրում)
create table if not exists report_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  freq text not null default 'month' check (freq in ('day', 'week', 'month', 'off')),
  weekday smallint not null default 1 check (weekday between 1 and 7),     -- 1 = երկուշաբթի
  monthday smallint not null default 1 check (monthday between 1 and 28),
  hour smallint not null default 9 check (hour between 0 and 23),
  last_sent_at timestamptz
);
alter table report_settings enable row level security;
drop policy if exists report_settings_own on report_settings;
create policy report_settings_own on report_settings for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
grant select, insert, update on report_settings to authenticated;

-- 3. Հաշվետվությունը (ներքին՝ նաև cron-ի համար)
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
    select o.id, o.shop_id, o.firm_id, o.manager_id, o.status,
      (select coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price, 0)), 0) from order_items i where i.order_id = o.id) amt
    from orders o
    where o.delivery_date between p_from and p_to and o.status <> 'returned'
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
      'paid', (select coalesce(sum(paid), 0) from _r_p), 'debt', (select coalesce(sum(debt), 0) from _r_p)));

  if scope = 'shop' then
    groups := groups || jsonb_build_object('title', 'Ըստ մատակարարների', 'money', true, 'rows', coalesce((
      select jsonb_agg(x order by x->>'name') from (
        select jsonb_build_object('name', f.name,
          'orders', (select count(*) from _r_o o where o.firm_id = f.id), 'ordered', (select coalesce(sum(amt), 0) from _r_o o where o.firm_id = f.id),
          'delivered', (select coalesce(sum(amt), 0) from _r_o o where o.firm_id = f.id and o.status = 'delivered'),
          'paid', (select coalesce(sum(paid), 0) from _r_p p where p.firm_id = f.id), 'debt', (select coalesce(sum(debt), 0) from _r_p p where p.firm_id = f.id)) x
        from firms f where f.id in (select firm_id from _r_o union select firm_id from _r_p)) t), '[]'));
  else
    -- ըստ խանութների (բոլորին, բացի խանութից)
    groups := groups || jsonb_build_object('title', 'Ըստ խանութների', 'money', scope <> 'driver', 'rows', coalesce((
      select jsonb_agg(x order by (x->>'ordered')::numeric desc) from (
        select jsonb_build_object('name', s.name,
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
  drop table if exists _r_o;
  drop table if exists _r_p;
  return res || jsonb_build_object('groups', groups);
end $$;
revoke execute on function _report(uuid, date, date) from public, anon, authenticated;

create or replace function report_summary(p_from date, p_to date) returns jsonb
language sql volatile security definer set search_path = public as $$
  select case when (select auth.uid()) is null or p_to < p_from or p_to - p_from > 400 then null
              else _report((select auth.uid()), p_from, p_to) end
$$;
revoke execute on function report_summary(date, date) from public, anon;
grant execute on function report_summary(date, date) to authenticated;

-- 4. Ինքնաշխատ ուղարկում (ամեն ժամ ստուգում է, ում ժամն է)
create or replace function send_reports() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  t timestamp := now() at time zone 'Asia/Yerevan';
  d date := t::date;
  f date;
  tt date;
  rep jsonb;
begin
  for r in
    select u.uid, coalesce(s.freq, 'month') freq, coalesce(s.weekday, 1) weekday, coalesce(s.monthday, 1) monthday,
           coalesce(s.hour, 9) as hour, s.last_sent_at
    from (select distinct user_id uid from employees where active and user_id is not null and role in ('admin', 'manager')) u
    left join report_settings s on s.user_id = u.uid
  loop
    continue when r.freq = 'off' or extract(hour from t) <> r.hour;
    continue when r.last_sent_at is not null and r.last_sent_at > now() - interval '20 hours';
    if r.freq = 'day' then f := d; tt := d;
    elsif r.freq = 'week' and extract(isodow from t) = r.weekday then f := d - 7; tt := d - 1;
    elsif r.freq = 'month' and extract(day from t) = r.monthday then
      f := (date_trunc('month', d) - interval '1 month')::date; tt := (date_trunc('month', d) - interval '1 day')::date;
    else continue;
    end if;
    rep := _report(r.uid, f, tt);
    continue when rep is null;
    perform push_to_users(array[r.uid],
      '📊 ' || case r.freq when 'day' then 'Այսօր' when 'week' then 'Շաբաթը' else 'Ամիսը' end || ' · ' || coalesce(rep->>'title', ''),
      (rep->'totals'->>'orders') || ' պատվեր · ' || to_char((rep->'totals'->>'ordered')::numeric, 'FM999G999G999') || ' ֏ · առաքված '
        || to_char((rep->'totals'->>'delivered')::numeric, 'FM999G999G999') || ' ֏ · վճարված '
        || to_char((rep->'totals'->>'paid')::numeric, 'FM999G999G999') || ' ֏ · պարտք '
        || to_char((rep->'totals'->>'debt')::numeric, 'FM999G999G999') || ' ֏',
      jsonb_build_object('url', '/reports?from=' || f || '&to=' || tt));
    insert into report_settings (user_id, last_sent_at) values (r.uid, now())
      on conflict (user_id) do update set last_sent_at = now();
  end loop;
end $$;
revoke execute on function send_reports() from public, anon, authenticated;
