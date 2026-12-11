-- SPEC §125. 📜 Կանոնադրություն. դիրքեր (0 չստուգված → 1 ✓ → 2 առաջին գործողություն → 3 🥇 Ոսկե՝ վստահությամբ),
-- չստուգվածը չի կարող պատվիրել / առաջարկել, վահանի +50 չկա, 👍 նաև վճարման համար, օրվա «+N», Հետախույզ՝ տնօրեն ունեցող ֆիրմային։

-- 1. Վստահության ինդեքս և Ոսկե (հաշվվում է ամեն օր, 0123 cron)
alter table scores add column if not exists trust int;
alter table scores add column if not exists gold boolean not null default false;
insert into platform_settings (key, value) values ('gold', '{"index":90,"shop_orders":20,"firm_orders":50,"pay_count":5}')
  on conflict (key) do nothing;

create or replace function admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if p_key not in ('points', 'levels', 'shield', 'heart', 'gold') then raise exception 'Անհայտ կարգավորում'; end if;
  if p_key = 'levels' and jsonb_typeof(p_value) <> 'array' then raise exception 'Դիրքերը՝ թվերի ցանկ'; end if;
  if p_key <> 'levels' and jsonb_typeof(p_value) <> 'object' then raise exception 'Սխալ ձևաչափ'; end if;
  update platform_settings set value = p_value, updated_at = now() where key = p_key;
end $$;

-- 2. Ստուգված է՞. խանութ/ֆիրմա՝ վահանի բոլոր կետերը; աշխատողը՝ ֆիրման է հրավիրել (ակտիվ է)
create or replace function is_verified(p_kind text, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_shield(p_kind, p_id)
    or (p_kind = 'user' and exists (select 1 from employees where user_id = p_id and active and not pending))
$$;
revoke execute on function is_verified(text, uuid) from public, anon, authenticated;

create or replace function _need_verified(p_kind text, p_id uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if p_id is not null and not is_verified(p_kind, p_id) then
    raise exception 'Նախ դարձեք ստուգված. լրացրեք «👤 Ես» էջի կետերը';
  end if;
end $$;
revoke execute on function _need_verified(text, uuid) from public, anon;
grant execute on function _need_verified(text, uuid) to authenticated;   -- place_order-ը security invoker է

-- 3. Դիրքը. 0 չստուգված, 1 ստուգված, 2 առաջին իրական գործողությունից հետո, 3 🥇 Ոսկե
create or replace function subject_level(p_kind text, p_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select case
    when not is_verified(p_kind, p_id) then 0
    when coalesce((select gold from scores where kind = p_kind and id = p_id), false) then 3
    when (p_kind = 'shop' and exists (select 1 from orders where shop_id = p_id))
      or (p_kind = 'firm' and exists (select 1 from orders where firm_id = p_id))
      or (p_kind = 'user' and exists (select 1 from score_events where kind = 'user' and subject = p_id
                                       and reason not in ('shield', 'up', 'down', 'brought', 'admin', 'reset'))) then 2
    else 1 end
$$;
revoke execute on function subject_level(text, uuid) from public, anon, authenticated;

-- 4. Գործողությունները՝ միայն ստուգվածին (կետերը փոխարինում ենք ֆունկցիայի մեջ)
do $$
declare f record; def text; patched text;
begin
  for f in select * from (values
      ('place_order(uuid,uuid,date,jsonb)', E'begin\n', E'begin\n  perform _need_verified(''shop'', p_shop);\n'),
      ('send_text_order(uuid,text)', E'begin\n', E'begin\n  perform _need_verified(''shop'', sid);\n'),
      ('request_join(uuid)', E'begin\n', E'begin\n  perform _need_verified(''shop'', sid);\n'),
      ('offer_partnership(uuid)', E'begin\n', E'begin\n  perform _need_verified(''firm'', me.firm_id);\n')
    ) as t(sig, find, repl)
  loop
    def := pg_get_functiondef(f.sig::regprocedure);
    patched := regexp_replace(def, f.find, f.repl);   -- միայն առաջինը
    if patched = def then raise exception 'patch failed: %', f.sig; end if;
    execute patched;
  end loop;
end $$;

-- 5. 🕵️ Հետախույզ՝ միայն տնօրեն ունեցող ֆիրմային (թիմով գրանցվածի առավելություն)
create or replace function firm_has_director(p_firm uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from firms where id = p_firm and verified is not false)
    and exists (select 1 from employees where firm_id = p_firm and role = 'admin' and active and user_id is not null)
$$;
revoke execute on function firm_has_director(uuid) from public, anon, authenticated;
do $$
declare s text; def text; patched text;
begin
  foreach s in array array['shop_directory()', 'shop_demand(text)'] loop
    def := pg_get_functiondef(s::regprocedure);
    patched := replace(def, 'where e.user_id = (select auth.uid()) and e.active limit 1)',
                            'where e.user_id = (select auth.uid()) and e.active and firm_has_director(e.firm_id) limit 1)');
    if patched = def then raise exception 'patch failed: %', s; end if;
    execute patched;
  end loop;
end $$;

-- 6. Քարտ և նշաններ՝ նոր դիրքով; վահանի +50 այլևս չի տրվում
create or replace function score_card(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare s scores; br int := 0;
begin
  if not can_see_score(p_kind, p_id) then raise exception 'Հասանելի չէ'; end if;
  if p_kind = 'user' and user_score_role(p_id) is null and not is_verified('user', p_id) then return null; end if;
  insert into scores (kind, id, points) values (p_kind, p_id, setting_int('points', 'start')) on conflict do nothing;
  select * into s from scores where kind = p_kind and id = p_id;
  if p_kind = 'firm' then br := firm_brought(p_id); end if;
  return jsonb_build_object(
    'points', s.points + br, 'brought', br, 'level', subject_level(p_kind, p_id), 'up', s.up, 'down', s.down,
    'trust', s.trust, 'gold', s.gold, 'gold_index', (select (value->>'index')::int from platform_settings where key = 'gold'),
    'shield', has_shield(p_kind, p_id), 'verified', is_verified(p_kind, p_id), 'override', s.shield_override,
    'role', case when p_kind = 'user' then user_score_role(p_id) else p_kind end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('item', item, 'done', done)) from shield_items(p_kind, p_id)), '[]'));
end $$;

create or replace function public_badges(p_kind text, p_ids uuid[])
returns table (id uuid, level int, up int, down int, shield boolean, heart boolean)
language sql stable security definer set search_path = public as $$
  select x.id, subject_level(p_kind, x.id),
    coalesce(s.up, 0), coalesce(s.down, 0),
    is_verified(p_kind, x.id),
    p_kind = 'firm' and exists (select 1 from health_certs c where c.firm_id = x.id and c.status = 'approved' and c.valid_until >= current_date)
  from unnest(p_ids[1:200]) as x(id)
  left join scores s on s.kind = p_kind and s.id = x.id
  where p_kind in ('shop', 'firm', 'user') and (p_kind <> 'user' or user_score_role(x.id) is not null)
$$;

-- ԱԲ օգնական՝ 2-րդ դիրք (առաջին պատվեր) + 28 օրում 8 պատվեր
create or replace function _agent_unlocked(p_shop uuid, out lvl int, out n int) returns record
language sql stable security definer set search_path = public as $$
  select subject_level('shop', p_shop),
    (select count(*)::int from orders where shop_id = p_shop and status <> 'returned' and created_at > now() - interval '28 days')
$$;

-- 7. Վստահության ինդեքս 0–100 (վերջին 90 օրը) → Ոսկե (≥ index)
create or replace function compute_trust() returns void
language plpgsql security definer set search_path = public as $$
declare g jsonb := (select value from platform_settings where key = 'gold');
  idx int := coalesce((g->>'index')::int, 90);
  r record; t numeric; n int; bad int; ok int; iss int; c int; fast int; avgh numeric; lk numeric;
begin
  -- խանութ. կանոնավոր պատվեր, ուշացած պարտք չկա, վերադարձ ≤ 3%, 👍
  for r in select s.id, coalesce(sc.up, 0) up, coalesce(sc.down, 0) dn from shops s left join scores sc on sc.kind = 'shop' and sc.id = s.id loop
    select count(*) filter (where status <> 'returned'), count(*) filter (where status = 'returned') into n, bad
      from orders where shop_id = r.id and created_at > now() - interval '90 days';
    lk := (r.up + 1.0) / (r.up + r.dn + 1);
    t := 25 * least(1, n / greatest(1, coalesce((g->>'shop_orders')::numeric, 20)))
       + case when exists (select 1 from overdue_debts() x where x.shop_id = r.id and x.overdue > 0) then 0 else 25 end
       + 20 * greatest(0, 1 - greatest(0, coalesce(bad::numeric / nullif(n + bad, 0), 0) - 0.03) * 10)
       + 30 * least(1, lk / 0.9);
    insert into scores (kind, id, points, trust, gold) values ('shop', r.id, setting_int('points', 'start'), round(t), n > 0 and t >= idx)
      on conflict (kind, id) do update set trust = excluded.trust, gold = excluded.gold;
  end loop;
  -- մատակարար. շատ պատվեր մեր համակարգով, հետ չի տալիս, ժամանակին, խնդիրներ քիչ, 👍
  for r in select f.id, coalesce(sc.up, 0) up, coalesce(sc.down, 0) dn from firms f left join scores sc on sc.kind = 'firm' and sc.id = f.id where f.archived_at is null loop
    select count(*) filter (where status = 'delivered'), count(*) filter (where status = 'returned'),
           count(*) filter (where status = 'delivered' and (select (max(e.at) at time zone 'Asia/Yerevan')::date from order_events e where e.order_id = o.id) <= o.delivery_date)
      into n, bad, ok from orders o where firm_id = r.id and created_at > now() - interval '90 days';
    iss := (select count(*) from order_issues i join orders o on o.id = i.order_id where o.firm_id = r.id and i.created_at > now() - interval '90 days');
    lk := (r.up + 1.0) / (r.up + r.dn + 1);
    t := 20 * least(1, n / greatest(1, coalesce((g->>'firm_orders')::numeric, 50)))
       + 20 * greatest(0, 1 - greatest(0, coalesce(bad::numeric / nullif(n + bad, 0), 0) - 0.02) * 10)
       + 25 * least(1, coalesce(ok::numeric / nullif(n, 0), 0) / 0.95)
       + 15 * greatest(0, 1 - greatest(0, coalesce(iss::numeric / nullif(n, 0), 0) - 0.02) * 10)
       + 20 * least(1, lk / 0.9);
    insert into scores (kind, id, points, trust, gold) values ('firm', r.id, setting_int('points', 'start'), round(t), n > 0 and t >= idx)
      on conflict (kind, id) do update set trust = excluded.trust, gold = excluded.gold;
  end loop;
  -- հաշվետար (վճարումներ գրանցողը). 24 ժամում, միջին ժամանակ, 👍
  for r in select e.user_id, coalesce(sc.up, 0) up, coalesce(sc.down, 0) dn
           from (select distinct user_id from employees where user_id is not null and active) e
           left join scores sc on sc.kind = 'user' and sc.id = e.user_id loop
    select count(*), count(*) filter (where p.confirmed_at - coalesce(p.marked_paid_by_shop_at, p.confirmed_at) <= interval '24 hours'),
           avg(extract(epoch from p.confirmed_at - coalesce(p.marked_paid_by_shop_at, p.confirmed_at)) / 3600)
      into c, fast, avgh
      from payments p join employees x on x.id = p.confirmed_by
      where x.user_id = r.user_id and p.confirmed_at > now() - interval '90 days' and p.undone_at is null;
    if c < coalesce((g->>'pay_count')::int, 5) then
      update scores set trust = null, gold = false where kind = 'user' and id = r.user_id and (trust is not null or gold);
      continue;
    end if;
    lk := (r.up + 1.0) / (r.up + r.dn + 1);
    t := 40 * least(1, (fast::numeric / c) / 0.95) + 30 * greatest(0, 1 - greatest(0, coalesce(avgh, 0) - 4) / 20) + 30 * least(1, lk / 0.9);
    insert into scores (kind, id, points, trust, gold) values ('user', r.user_id, setting_int('points', 'start'), round(t), t >= idx)
      on conflict (kind, id) do update set trust = excluded.trust, gold = excluded.gold;
  end loop;
end $$;
revoke execute on function compute_trust() from public, anon, authenticated;

-- 8. 👍/👎 նաև վճարման համար (առանց սահմանափակման՝ ամեն վճարում, ամեն մասնակից մեկ անգամ)
alter table ratings alter column order_id drop not null;
alter table ratings add column if not exists payment_id uuid references payments (id) on delete cascade;
create unique index if not exists ratings_payment_uniq on ratings (payment_id, rater, kind, subject) where payment_id is not null;

create or replace function rate_payment(p_payment uuid, p_up boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p payments; k text; subj uuid; uid uuid := auth.uid();
begin
  select * into p from payments where id = p_payment and confirmed_at is not null and undone_at is null;
  if p.id is null then raise exception 'Վճարումը դեռ հաստատված չէ'; end if;
  if exists (select 1 from shop_members where shop_id = p.shop_id and user_id = uid) then
    k := 'user'; subj := (select user_id from employees where id = p.confirmed_by);      -- խանութը՝ գրանցողին
  elsif exists (select 1 from employees where user_id = uid and firm_id = p.firm_id and active and role in ('manager', 'admin', 'staff')) then
    k := 'shop'; subj := p.shop_id;                                                        -- ֆիրման՝ խանութին
  end if;
  if subj is null or subj = uid then raise exception 'Չեք կարող գնահատել'; end if;
  if not p_up and coalesce(trim(p_reason), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  insert into ratings (payment_id, rater, kind, subject, up, reason) values (p_payment, uid, k, subj, p_up, nullif(trim(p_reason), ''))
    on conflict do nothing;
  if not found then raise exception 'Արդեն գնահատել եք'; end if;
  perform add_points(k, subj, case when p_up then 'up' else 'down' end, 'pay:' || p_payment || ':' || uid,
    setting_int('points', case when p_up then 'up' else 'down' end), case when k = 'user' then p.firm_id end, uid, p_reason);
  update scores set up = up + (case when p_up then 1 else 0 end), down = down + (case when p_up then 0 else 1 end) where kind = k and id = subj;
end $$;
revoke execute on function rate_payment(uuid, boolean, text) from public, anon;
grant execute on function rate_payment(uuid, boolean, text) to authenticated;

-- 9. ✨ Օրվա արդյունք. վերջին անգամից հետո՝ +N և որտեղից (թիվ՝ ըստ պատճառի)
create or replace function score_recap(p_kind text, p_id uuid, p_since timestamptz) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare tot int; items jsonb; pts int;
begin
  if not can_see_score(p_kind, p_id) then raise exception 'Հասանելի չէ'; end if;
  select coalesce(sum(d), 0)::int, coalesce(jsonb_agg(jsonb_build_object('reason', reason, 'n', n, 'delta', d) order by d desc), '[]')
    into tot, items
    from (select reason, count(*)::int n, sum(delta)::int d from score_events
          where kind = p_kind and subject = p_id and at > greatest(p_since, now() - interval '7 days') and at <= now()
          group by reason) x;
  pts := coalesce((select points from scores where kind = p_kind and id = p_id), setting_int('points', 'start'))
         + case when p_kind = 'firm' then firm_brought(p_id) else 0 end;
  return jsonb_build_object('total', tot, 'items', items, 'points', pts, 'level', subject_level(p_kind, p_id));
end $$;
revoke execute on function score_recap(text, uuid, timestamptz) from public, anon;
grant execute on function score_recap(text, uuid, timestamptz) to authenticated;
