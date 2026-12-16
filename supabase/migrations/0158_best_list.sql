-- SPEC §178. 🏆 Թոփ՝ բոլորի համար նույնը. լավագույն ֆիրմա / մենեջեր / սպառող՝ ամսվա կամ տարվա միավորով
-- (⭐ Վստահելին՝ top_list, անփոփոխ)
create or replace function best_list(p_tab text, p_period text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  k text := case p_tab when 'shop' then 'shop' when 'firm' then 'firm' when 'manager' then 'user' end;
  since timestamptz := date_trunc(case p_period when 'year' then 'year' else 'month' end, am_today())::timestamp at time zone 'Asia/Yerevan';
  me_id uuid; rows jsonb; my_place int; my_points int; last int; total int;
begin
  if k is null or p_period not in ('month', 'year') then raise exception 'Սխալ բաժին'; end if;
  me_id := case p_tab
    when 'shop' then (select m.shop_id from shop_members m where m.user_id = (select auth.uid()) limit 1)
    when 'firm' then (my_employee()).firm_id
    else (select auth.uid()) end;
  if k = 'user' and user_score_role(me_id) is distinct from 'manager' then me_id := null; end if;
  with x as (
    select e.subject id, greatest(0, sum(e.delta))::int points
    from score_events e
    where e.kind = k and e.at >= since and e.reason not in ('shield', 'reset', 'brought')
    group by e.subject
  ), r as (
    select x.*, rank() over (order by x.points desc)::int place from x
    where x.points > 0 and is_verified(k, x.id) and (k <> 'user' or user_score_role(x.id) = 'manager')
  ), top as (select * from r order by place limit 30)
  select
    (select coalesce(jsonb_agg(jsonb_build_object('id', top.id, 'place', top.place, 'points', top.points, 'name', _star_name(k, top.id),
        'sub', case when k = 'user' then (select f.name from employees e join firms f on f.id = e.firm_id where e.user_id = top.id and e.active order by e.created_at desc limit 1)
                    when k = 'shop' then (select district from shops where id = top.id) end,
        'stars', (select count(*)::int from rewards w where w.kind = k and w.subject = top.id and w.badge is not null and w.cancelled_at is null),
        'me', top.id = me_id) order by top.place), '[]') from top),
    (select place from r where id = me_id), (select points from r where id = me_id),
    (select min(points) from top), (select count(*)::int from r)
    into rows, my_place, my_points, last, total;
  return jsonb_build_object('rows', rows, 'me', case when me_id is not null then
    jsonb_build_object('name', _star_name(k, me_id), 'place', my_place, 'points', coalesce(my_points, 0),
      'need', case when my_place <= 30 then 0 when total < 30 then 1 - least(coalesce(my_points, 0), 0)
                   else last - coalesce(my_points, 0) + 1 end) end);
end $$;
revoke execute on function best_list(text, text) from public, anon;
grant execute on function best_list(text, text) to authenticated;
