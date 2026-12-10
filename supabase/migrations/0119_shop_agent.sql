-- SPEC §122. 🤖 ԱԲ խելացի օգնական. ամեն երեկո հավաքում է խանութի վաղվա զամբյուղը (ինքը ոչինչ չի ուղարկում)։
-- Բացվում է 2-րդ դիրքից և 28 օրում ≥ 8 պատվերից; խանութը ինքն է միացնում/անջատում; սովորում է փոփոխություններից։

create table if not exists shop_agent (
  shop_id uuid primary key references shops (id) on delete cascade,
  enabled boolean not null default false,
  enabled_at timestamptz,
  last_push date
);
alter table shop_agent enable row level security;
grant select on shop_agent to authenticated;
create policy shop_agent_read on shop_agent for select to authenticated
  using (exists (select 1 from shop_members m where m.shop_id = shop_agent.shop_id and m.user_id = (select auth.uid())));

-- ինչ առաջարկեց → ինչ թողեց խանութը (0՝ հանեց)
create table if not exists agent_feedback (
  id bigint generated always as identity primary key,
  shop_id uuid not null references shops (id) on delete cascade,
  product_id uuid not null references products (id) on delete cascade,
  suggested numeric(12,3) not null,
  final numeric(12,3) not null,
  created_at timestamptz not null default now()
);
create index if not exists agent_feedback_idx on agent_feedback (shop_id, product_id, created_at desc);
alter table agent_feedback enable row level security;
grant select on agent_feedback to authenticated;
create policy agent_feedback_read on agent_feedback for select to authenticated
  using (exists (select 1 from shop_members m where m.shop_id = agent_feedback.shop_id and m.user_id = (select auth.uid())));

create or replace function _is_shop_member(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from shop_members where shop_id = p_shop and user_id = (select auth.uid()))
$$;
revoke execute on function _is_shop_member(uuid) from public, anon;
grant execute on function _is_shop_member(uuid) to authenticated;

-- Հաշվարկը (ներքին). ամեն ապրանքի համար՝ պարբերականություն, շաբաթվա օրեր, քանակ նույն օրվա պատվերներից, ուղղումներ
create or replace function _agent_basket(p_shop uuid, p_day date)
returns table (product_id uuid, firm_id uuid, qty numeric, last_qty numeric, gap int, since int, times int, sure boolean)
language sql stable security definer set search_path = public as $$
  with hist as (
    select oi.product_id, o.firm_id, o.delivery_date d, o.created_at, coalesce(oi.actual_qty, oi.sent_qty, oi.qty) q
    from orders o join order_items oi on oi.order_id = o.id
    where o.shop_id = p_shop and o.status <> 'returned' and oi.replacement_of is null
      and o.created_at > now() - interval '180 days' and o.delivery_date < p_day
  ), per as (
    select h.product_id, (array_agg(h.firm_id order by h.created_at desc))[1] firm_id, array_agg(distinct h.d) days,
      count(distinct h.d)::int times, max(h.d) last_d, (array_agg(h.q order by h.created_at desc))[1] last_q
    from hist h group by h.product_id
  ), g as (
    select p.*, usual_gap(p.days, 0) gap, (p_day - p.last_d)::int since,
      (select count(*) from unnest(p.days) x where extract(dow from x) = extract(dow from p_day))::int on_day,
      (select count(distinct extract(dow from x)) from unnest(p.days) x)::int dows
    from per p where p.times >= 3
  ), fb as (
    select x.product_id, avg(case when x.suggested > 0 and x.final > 0 then x.final / x.suggested end) factor,
      count(*) filter (where x.final = 0)::int removed
    from (select f.*, row_number() over (partition by f.product_id order by f.created_at desc) rn from agent_feedback f where f.shop_id = p_shop) x
    where x.rn <= 3 group by x.product_id
  ), q as (
    select g.*,
      (select percentile_cont(0.5) within group (order by y.q) from (select h.q from hist h where h.product_id = g.product_id and extract(dow from h.d) = extract(dow from p_day) order by h.created_at desc limit 5) y) q_day,
      (select count(*) from hist h where h.product_id = g.product_id and extract(dow from h.d) = extract(dow from p_day))::int n_day,
      (select percentile_cont(0.5) within group (order by y.q) from (select h.q from hist h where h.product_id = g.product_id order by h.created_at desc limit 5) y) q_all
    from g
  )
  select q.product_id, q.firm_id,
    greatest(1, round((coalesce(case when q.n_day >= 2 then q.q_day end, q.q_all) * coalesce(fb.factor, 1))::numeric)) qty,
    q.last_q, q.gap, q.since, q.times,
    q.times >= 5 and coalesce(fb.removed, 0) = 0 sure
  from q
  left join fb on fb.product_id = q.product_id
  join products p on p.id = q.product_id and p.archived_at is null and p.blocked_at is null and p.in_stock
  join firms f on f.id = q.firm_id and f.archived_at is null and coalesce(f.suspended_until, now()) <= now()
  join shop_firm_links l on l.shop_id = p_shop and l.firm_id = q.firm_id and l.status = 'active' and l.archived_at is null and not l.blocked
  where coalesce(fb.removed, 0) < 2
    -- շաբաթվա օրերի սովորություն (օր.՝ միայն երկ/հնգ). վաղը՝ իր օրն է և անցել է պարբերականության կեսը; այլապես՝ պարբերականությունը լրանում է
    and (case when q.times >= 4 and q.dows <= 3 then q.on_day > 0 and q.since >= greatest(1, floor(q.gap * 0.5))
              else q.since >= q.gap - (case when q.gap >= 7 then 1 else 0 end) end)
    -- արդեն պատվիրված է վաղվա / հետագա առաքման համար
    and not exists (select 1 from orders o join order_items oi on oi.order_id = o.id
                    where o.shop_id = p_shop and oi.product_id = q.product_id and o.status in ('sent', 'accepted', 'preparing', 'on_the_way') and o.delivery_date >= p_day)
$$;
revoke execute on function _agent_basket(uuid, date) from public, anon, authenticated;

-- վիճակը. բացված է՞ (2-րդ դիրք + 28 օրում 8 պատվեր), միացված է՞, ճշգրտություն
create or replace function agent_state(p_shop uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare lvl int; n int; acc numeric;
begin
  if not _is_shop_member(p_shop) then raise exception 'Միայն խանութը'; end if;
  lvl := level_of(coalesce((select points from scores where kind = 'shop' and id = p_shop), 1000));
  n := (select count(*) from orders where shop_id = p_shop and status <> 'returned' and created_at > now() - interval '28 days');
  acc := (select round(100.0 * count(*) filter (where final = suggested) / nullif(count(*), 0))
          from (select * from agent_feedback where shop_id = p_shop order by created_at desc limit 60) x);
  return jsonb_build_object('level', lvl, 'need_level', 2, 'orders', n, 'need_orders', 8, 'unlocked', lvl >= 2 and n >= 8,
    'enabled', coalesce((select enabled from shop_agent where shop_id = p_shop), false), 'accuracy', acc);
end $$;
revoke execute on function agent_state(uuid) from public, anon;
grant execute on function agent_state(uuid) to authenticated;

create or replace function set_agent(p_shop uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not _is_shop_member(p_shop) then raise exception 'Միայն խանութը'; end if;
  if p_on and not (agent_state(p_shop)->>'unlocked')::boolean then raise exception 'ԱԲ օգնականը կբացվի 2-րդ դիրքից և 8 պատվերից'; end if;
  insert into shop_agent (shop_id, enabled, enabled_at) values (p_shop, p_on, case when p_on then now() end)
    on conflict (shop_id) do update set enabled = p_on, enabled_at = case when p_on then now() else shop_agent.enabled_at end;
end $$;
revoke execute on function set_agent(uuid, boolean) from public, anon;
grant execute on function set_agent(uuid, boolean) to authenticated;

-- վաղվա (Երևանի ժամով) զամբյուղը
create or replace function agent_basket(p_shop uuid) returns setof jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not _is_shop_member(p_shop) then raise exception 'Միայն խանութը'; end if;
  if not coalesce((select enabled from shop_agent where shop_id = p_shop), false) then return; end if;
  return query select to_jsonb(b) from _agent_basket(p_shop, (now() at time zone 'Asia/Yerevan')::date + 1) b;
end $$;
revoke execute on function agent_basket(uuid) from public, anon;
grant execute on function agent_basket(uuid) to authenticated;

-- [{product_id, suggested, final}]՝ «Ավելացնել զամբյուղ» սեղմելիս
create or replace function agent_feedback_add(p_shop uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not _is_shop_member(p_shop) then raise exception 'Միայն խանութը'; end if;
  insert into agent_feedback (shop_id, product_id, suggested, final)
    select p_shop, (x->>'product_id')::uuid, (x->>'suggested')::numeric, greatest(0, (x->>'final')::numeric)
    from jsonb_array_elements(p_items) x
    where exists (select 1 from products where id = (x->>'product_id')::uuid);
end $$;
revoke execute on function agent_feedback_add(uuid, jsonb) from public, anon;
grant execute on function agent_feedback_add(uuid, jsonb) to authenticated;

-- 19:07 Երևան. միացված խանութներին՝ push, եթե զամբյուղում ինչ-որ բան կա (cron՝ 0120)
create or replace function agent_push() returns void
language plpgsql security definer set search_path = public as $$
declare r record; n int; d date := (now() at time zone 'Asia/Yerevan')::date;
begin
  for r in select a.shop_id from shop_agent a where a.enabled and a.last_push is distinct from d loop
    n := (select count(*) from _agent_basket(r.shop_id, d + 1));
    if n > 0 then
      perform push_to_users(array(select user_id from shop_members where shop_id = r.shop_id),
        '🤖 ԱԲ օգնականը հավաքեց վաղվա զամբյուղը', n || ' ապրանք · նայեք և հաստատեք', jsonb_build_object('tab', 'agent'));
      update shop_agent set last_push = d where shop_id = r.shop_id;
    end if;
  end loop;
end $$;
revoke execute on function agent_push() from public, anon, authenticated;
