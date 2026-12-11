-- SPEC §125. code-review-ի ուղղումներ. 'ads' կարգավորումը, ժամանակին առաքում՝ ըստ առաքման իրադարձության,
-- overdue_debts մեկ անգամ, Ոսկեն՝ զրոյից ամեն գիշեր, 👍 վճարման՝ նաև ֆիրմային, Հետախույզ՝ նույն կանոնով, ինչ հավելվածում,
-- place_order_for_shop-ը՝ միայն ստուգված խանութին, հին (թեստային) հաշիվները՝ ստուգված։

create or replace function admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if p_key not in ('points', 'levels', 'shield', 'heart', 'ads', 'gold') then raise exception 'Անհայտ կարգավորում'; end if;
  if p_key = 'levels' and jsonb_typeof(p_value) <> 'array' then raise exception 'Դիրքերը՝ թվերի ցանկ'; end if;
  if p_key <> 'levels' and jsonb_typeof(p_value) <> 'object' then raise exception 'Սխալ ձևաչափ'; end if;
  if p_key = 'ads' then
    if coalesce((p_value ->> 'tax_pct')::numeric, 0) not between 0 and 100 then raise exception 'Հարկը՝ 0–100 %%'; end if;
    if exists (select 1 from jsonb_each_text(p_value) where key in ('activation_fee', 'days_7', 'days_14', 'days_30') and value::numeric < 0) then
      raise exception 'Գինը չի կարող լինել բացասական';
    end if;
  end if;
  update platform_settings set value = p_value, updated_at = now() where key = p_key;
end $$;

create or replace function firm_has_director(p_firm uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select firm_has_admin(p_firm)
$$;

create or replace function compute_trust() returns void
language plpgsql security definer set search_path = public as $$
declare g jsonb := (select value from platform_settings where key = 'gold');
  idx int := coalesce((g->>'index')::int, 90);
  r record; t numeric; n int; bad int; ok int; iss int; c int; fast int; avgh numeric; lk numeric;
  od uuid[] := (select coalesce(array_agg(distinct x.shop_id), '{}') from overdue_debts() x where x.overdue > 0);   -- մեկ անգամ
begin
  -- նախ՝ բոլորից հանում ենք (արխիվացված / ոչ ակտիվ / չհաշվվածը Ոսկե չի մնում), հետո՝ նորից հաշվում
  update scores set gold = false, trust = null where gold or trust is not null;
  -- խանութ. կանոնավոր պատվեր, ուշացած պարտք չկա, վերադարձ ≤ 3%, 👍
  for r in select s.id, coalesce(sc.up, 0) up, coalesce(sc.down, 0) dn from shops s left join scores sc on sc.kind = 'shop' and sc.id = s.id loop
    select count(*) filter (where status <> 'returned'), count(*) filter (where status = 'returned') into n, bad
      from orders where shop_id = r.id and created_at > now() - interval '90 days';
    lk := (r.up + 1.0) / (r.up + r.dn + 1);
    t := 25 * least(1, n / greatest(1, coalesce((g->>'shop_orders')::numeric, 20)))
       + case when r.id = any (od) then 0 else 25 end
       + 20 * greatest(0, 1 - greatest(0, coalesce(bad::numeric / nullif(n + bad, 0), 0) - 0.03) * 10)
       + 30 * least(1, lk / 0.9);
    insert into scores (kind, id, points, trust, gold) values ('shop', r.id, setting_int('points', 'start'), round(t), n > 0 and t >= idx)
      on conflict (kind, id) do update set trust = excluded.trust, gold = excluded.gold;
  end loop;
  -- մատակարար. շատ պատվեր մեր համակարգով, հետ չի տալիս, ժամանակին, խնդիրներ քիչ, 👍
  for r in select f.id, coalesce(sc.up, 0) up, coalesce(sc.down, 0) dn from firms f left join scores sc on sc.kind = 'firm' and sc.id = f.id where f.archived_at is null loop
    select count(*) filter (where status = 'delivered'), count(*) filter (where status = 'returned'),
           count(*) filter (where status = 'delivered' and (select (coalesce(min(e.at) filter (where e.text in ('Առաքեց', '📥 Ստացա', '✓ Առաքված')), max(e.at)) at time zone 'Asia/Yerevan')::date from order_events e where e.order_id = o.id) <= o.delivery_date)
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
      continue;
    end if;
    lk := (r.up + 1.0) / (r.up + r.dn + 1);
    t := 40 * least(1, (fast::numeric / c) / 0.95) + 30 * greatest(0, 1 - greatest(0, coalesce(avgh, 0) - 4) / 20) + 30 * least(1, lk / 0.9);
    insert into scores (kind, id, points, trust, gold) values ('user', r.user_id, setting_int('points', 'start'), round(t), t >= idx)
      on conflict (kind, id) do update set trust = excluded.trust, gold = excluded.gold;
  end loop;
end $$;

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
  if k = 'user' then   -- ինչպես rate()-ում՝ նաև ֆիրմային
    update scores set up = up + (case when p_up then 1 else 0 end), down = down + (case when p_up then 0 else 1 end) where kind = 'firm' and id = p.firm_id;
  end if;
end $$;

do $$
declare def text; patched text;
begin
  def := pg_get_functiondef('place_order_for_shop(uuid,uuid,date,jsonb)'::regprocedure);
  patched := regexp_replace(def, E'begin\n', E'begin\n  perform _need_verified(''shop'', p_shop);\n');
  if patched = def then raise exception 'patch failed: place_order_for_shop'; end if;
  execute patched;
end $$;

-- արդեն գործող (թեստային) խանութներն ու ֆիրմաները՝ ստուգված (օգտատիրոջ թույլտվությամբ, 2026-12-11)
insert into scores (kind, id, points, shield_override)
  select 'shop', id, setting_int('points', 'start'), true from shops
  union all select 'firm', id, setting_int('points', 'start'), true from firms
  on conflict (kind, id) do update set shield_override = true;
