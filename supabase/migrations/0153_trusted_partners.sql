-- SPEC §164. ⭐ Վստահելի գործընկերներ (նախկին 🏆 Թոփ)
-- 1) compute_trust. մենեջերի ինդեքսը՝ իր աշխատանքով (պատվերներ, ժամանակին ընդունում, վերադարձ, պարտք, 👍),
--    ոչ թե վճարումներով։ Առանց աշխատանքի (90 օրում 0 պատվեր) խանութ/ֆիրմա՝ ինդեքս չունի (null)։
-- 2) top_list. դասավորում՝ վստահություն = աշխատանք (0–100) + ⭐ աստղեր (×5, ≤25) + այս ամսվա միավորներ (🎁 պարգև, 🗳 քվե…, /20, ≤25)։
--    Պատասխանի ձևը նույնն է (ադմին ծրագիրն էլ է կանչում), «points»-ը հիմա վստահության ընդհանուր թիվն է։
-- 3) top_coop_offer. մատակարարի աշխատողը ցուցակից սպառողին առաջարկում է համագործակցել (ֆիրմային՝ օրական 3)։

do $m$
declare d text := pg_get_functiondef('public.compute_trust()'::regprocedure);
  a text := $a$    insert into scores (kind, id, points, trust, gold) values ('shop', r.id, setting_int('points', 'start'), round(t), n > 0 and t >= idx)$a$;
  b text := $a$    insert into scores (kind, id, points, trust, gold) values ('firm', r.id, setting_int('points', 'start'), round(t), n > 0 and t >= idx)$a$;
  c text := $a$    if c < coalesce((g->>'pay_count')::int, 5) then
      continue;
    end if;$a$;
begin
  if position(a in d) = 0 or position(b in d) = 0 or position(c in d) = 0 then raise exception 'compute_trust: ձևանմուշը չգտնվեց'; end if;
  d := replace(d, a, $a$    if n = 0 then continue; end if;
$a$ || a);
  d := replace(d, b, $a$    if n = 0 then continue; end if;
$a$ || b);
  d := replace(d, c, $a$    if user_score_role(r.user_id) = 'manager' then
      -- մենեջեր. իր պատվերները (orders.manager_id), «Ընդունեց»՝ 2 ժամում, վերադարձ, իր սպառողների ուշացած պարտք
      select count(*) filter (where o.status <> 'returned'), count(*) filter (where o.status = 'returned'),
             count(*) filter (where a.at is not null), count(*) filter (where a.at <= o.created_at + interval '2 hours'),
             count(distinct o.shop_id), count(distinct o.shop_id) filter (where o.shop_id = any (od))
        into n, bad, c, fast, ok, iss
        from orders o join employees x on x.id = o.manager_id
        left join lateral (select min(e.at) at from order_events e where e.order_id = o.id and e.text = 'Ընդունեց') a on true
        where x.user_id = r.user_id and o.created_at > now() - interval '90 days';
      if n = 0 then continue; end if;
      lk := (r.up + 1.0) / (r.up + r.dn + 1);
      t := 25 * least(1, n / greatest(1, coalesce((g->>'manager_orders')::numeric, 20)))
         + 20 * case when c = 0 then 1 else least(1, (fast::numeric / c) / 0.9) end
         + 15 * greatest(0, 1 - greatest(0, coalesce(bad::numeric / nullif(n + bad, 0), 0) - 0.03) * 10)
         + 15 * (1 - iss::numeric / greatest(ok, 1))
         + 25 * least(1, lk / 0.9);
      insert into scores (kind, id, points, trust, gold) values ('user', r.user_id, setting_int('points', 'start'), round(t), t >= idx)
        on conflict (kind, id) do update set trust = excluded.trust, gold = excluded.gold;
      continue;
    end if;
$a$ || c);
  execute d;
end $m$;

create or replace function top_list(p_tab text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  k text := case p_tab when 'shop' then 'shop' when 'firm' then 'firm' when 'manager' then 'user' when 'staff' then 'user' end;
  since timestamptz := date_trunc('month', am_today())::timestamp at time zone 'Asia/Yerevan';
  me_id uuid; rows jsonb; my_place int; my_points int; last int; total int;
begin
  if k is null then raise exception 'Սխալ բաժին'; end if;
  me_id := case p_tab
    when 'shop' then (select m.shop_id from shop_members m where m.user_id = (select auth.uid()) limit 1)
    when 'firm' then (my_employee()).firm_id
    else (select auth.uid()) end;
  if k = 'user' and (case p_tab when 'manager' then user_score_role(me_id) = 'manager'
                      else user_score_role(me_id) in ('driver', 'staff', 'accountant') end) is not true then me_id := null; end if;
  with base as (
    -- թեկնածուներ՝ աշխատանքի ինդեքս ունեցողներ + այս ամիս միավոր կամ ⭐ ստացածներ
    select s.id from scores s where s.kind = k and s.trust is not null
    union select e.subject from score_events e where e.kind = k and e.at >= since
    union select r.subject from rewards r where r.kind = k and r.badge is not null and r.cancelled_at is null
  ), x as (
    select b.id,
      coalesce((select s.trust from scores s where s.kind = k and s.id = b.id), 0) work,
      (select count(*)::int from rewards r where r.kind = k and r.subject = b.id and r.badge is not null and r.cancelled_at is null) stars,
      greatest(0, coalesce((select sum(e.delta) from score_events e where e.kind = k and e.subject = b.id and e.at >= since
                            and e.reason not in ('shield', 'reset', 'brought')), 0))::int pts
    from base b
    where is_verified(k, b.id)
      and (k <> 'user' or case p_tab when 'manager' then user_score_role(b.id) = 'manager'
                                     else user_score_role(b.id) in ('driver', 'staff', 'accountant') end)
  ), t as (
    select x.*, (x.work + least(25, 5 * x.stars) + least(25, x.pts / 20))::int points from x
  ), r as (
    select t.*, rank() over (order by t.points desc)::int place from t where t.points > 0
  ), top as (select * from r order by place, work desc limit 30)
  select
    (select coalesce(jsonb_agg(jsonb_build_object('id', top.id, 'place', top.place, 'points', top.points, 'work', top.work, 'name', _star_name(k, top.id),
        'sub', case when k = 'user' then (select f.name from employees e join firms f on f.id = e.firm_id where e.user_id = top.id and e.active order by e.created_at desc limit 1)
                    when k = 'shop' then (select district from shops where id = top.id) end,
        'firm', case when k = 'user' then (select e.firm_id from employees e where e.user_id = top.id and e.active order by e.created_at desc limit 1) end,
        'stars', top.stars, 'me', top.id = me_id) order by top.place, top.work desc), '[]') from top),
    (select place from r where id = me_id), (select points from r where id = me_id),
    (select min(points) from top), (select count(*)::int from r)
    into rows, my_place, my_points, last, total;
  return jsonb_build_object('rows', rows, 'me', case when me_id is not null then
    jsonb_build_object('name', _star_name(k, me_id), 'place', my_place, 'points', coalesce(my_points, 0),
      'need', case when my_place <= 30 then 0 when total < 30 then 1 - least(coalesce(my_points, 0), 0)
                   else last - coalesce(my_points, 0) + 1 end) end);
end $$;
revoke execute on function top_list(text) from public, anon;
grant execute on function top_list(text) to authenticated;

-- 🤝 ցուցակից. չաթ + համագործակցության առաջարկ (coop_propose). ֆիրմային՝ օրական 3
create or replace function top_coop_offer(p_shop uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare e employees := my_employee(); u uuid; cid uuid;
begin
  if e.id is null or e.role = 'driver' then raise exception 'Առաջարկել կարող է մատակարարի աշխատողը'; end if;
  if not is_verified('shop', p_shop) then raise exception 'Սպառողը չի գտնվել'; end if;
  if exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = e.firm_id and status in ('active', 'pending') and archived_at is null) then
    raise exception 'Արդեն համագործակցում եք (կամ հայտը սպասում է)';
  end if;
  if (select count(*) from coop_requests q where q.firm_id = e.firm_id and q.created_at > now() - interval '1 day'
        and q.from_user in (select user_id from employees where firm_id = e.firm_id)) >= 3 then
    raise exception 'Օրական՝ առավելագույնը 3 առաջարկ';
  end if;
  u := (select user_id from shop_members where shop_id = p_shop order by by_chief limit 1);
  if u is null then raise exception 'Սպառողը չի գտնվել'; end if;
  cid := chat_post_live(auth.uid(), u, e.name || ' · ' || (select name from firms where id = e.firm_id), (select name from shops where id = p_shop), null,
    '👋 Բարև։ Տեսանք ձեզ «⭐ Վստահելի գործընկերներ» ցուցակում');
  perform coop_propose(cid);
  return cid;
end $$;
revoke execute on function top_coop_offer(uuid) from public, anon;
grant execute on function top_coop_offer(uuid) to authenticated;
