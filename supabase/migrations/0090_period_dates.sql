-- SPEC §77. Ժամանակահատված՝ ամսաթվերով («սկսած … մինչև …», ներառյալ, Երևանի ժամով) «վերջին N օր»-ի փոխարեն
drop function if exists waste_by_day(uuid, int);
create function waste_by_day(p_place uuid, p_from date default (now() at time zone 'Asia/Yerevan')::date - 29, p_to date default (now() at time zone 'Asia/Yerevan')::date)
returns table (day date, qty numeric, amount numeric, items int)
language sql stable security definer set search_path = public as $$
  select (m.created_at at time zone 'Asia/Yerevan')::date, -sum(m.qty), -sum(m.qty * coalesce(m.price, (select price from products p where p.id = m.product_id), 0)), count(*)::int
  from place_moves m
  where m.place_id = p_place and m.kind in ('waste', 'writeoff') and can_use_place(p_place)
    and (m.created_at at time zone 'Asia/Yerevan')::date between p_from and p_to
  group by 1 order by 1
$$;
revoke execute on function waste_by_day(uuid, date, date) from public, anon;
grant execute on function waste_by_day(uuid, date, date) to authenticated;

drop function if exists business_overview(uuid, int);
create function business_overview(p_business uuid, p_from date default (now() at time zone 'Asia/Yerevan')::date - 29, p_to date default (now() at time zone 'Asia/Yerevan')::date)
returns table (order_id uuid, created_at timestamptz, place_id uuid, place text, warehouse boolean, firm text, who text, status text, amount numeric, items int)
language sql stable security definer set search_path = public as $$
  select o.id, o.created_at, s.id, s.name, s.is_warehouse, f.name,
    (select e.actor_name from order_events e where e.order_id = o.id order by e.at limit 1),
    o.status::text,
    coalesce((select sum(coalesce(i.final_price, i.price) * coalesce(i.actual_qty, i.sent_qty, i.qty)) from order_items i where i.order_id = o.id and i.replacement_of is null), 0),
    (select count(*)::int from order_items i where i.order_id = o.id)
  from orders o join shops s on s.id = o.shop_id join firms f on f.id = o.firm_id
  where s.business_id = p_business and business_role(p_business) in ('owner', 'accountant')
    and (o.created_at at time zone 'Asia/Yerevan')::date between p_from and least(p_to, p_from + 366)
  order by o.created_at desc
  limit 1000
$$;
revoke execute on function business_overview(uuid, date, date) from public, anon;
grant execute on function business_overview(uuid, date, date) to authenticated;
