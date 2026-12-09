-- §93 Հաշվետվություն. ըստ պատվերի օրվա (Երևանի ժամով), առաքվածների թիվը և պատվերների ցանկը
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
  drop table if exists _r_p;
  -- պատվերների ցանկը (SPEC §93). նորերը՝ վերևում, առավելագույնը 300
  res := res || jsonb_build_object('list', coalesce((
    select jsonb_agg(jsonb_build_object('id', x.id, 'shop', x.shop, 'firm', x.firm, 'status', x.status, 'amt', x.amt, 'at', x.created_at) order by x.created_at desc)
    from (select o.id, o.status, o.amt, o.created_at, s.name shop, f.name firm
          from _r_o o join shops s on s.id = o.shop_id join firms f on f.id = o.firm_id
          order by o.created_at desc limit 300) x), '[]'));
  drop table if exists _r_o;
  return res || jsonb_build_object('groups', groups);
end $$;
revoke execute on function _report(uuid, date, date) from public, anon, authenticated;
