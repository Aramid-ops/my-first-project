-- §103. Պահեստի քանակ՝ ըստ ցանկության (track_stock), 10% → «պակասում է», քանակից ավել չպատվիրել,
-- ↺ ուղղում՝ «undo» թույլտվությամբ (առանց պահեստի), վճարման «✕ Չի ստացվել» / «✕ Հետ կանչել»,
-- Live պահանջը՝ առանց 30 օրվա սահմանի, ինքն է փակվում ապրանքը ստանալիս, ամփոփման պարզ տեքստ

-- ───────────── 1. Ապրանքի քանակ՝ ըստ ցանկության ─────────────
alter table products add column if not exists track_stock boolean not null default false;
alter table products add column if not exists stock_base numeric(12, 3);   -- վերջին մուտքից/ուղղումից հետո մնացորդը (10%-ի համար)
update products p set track_stock = true where not p.track_stock and exists (select 1 from stock_moves m where m.product_id = p.id);
update products p set stock_base = nullif(greatest((select coalesce(sum(m.qty), 0) from stock_moves m where m.product_id = p.id), 0), 0)
  where p.track_stock and p.stock_base is null;
-- ձեռքով «⚠️ Ծանուցել, երբ մնա»-ն փոխարինվում է 10%-ով
alter table products drop column if exists low_stock;

-- Ապրանքը «Կա» է դառնում, եթե կատեգորիան հայտնի է (ընտրված կամ գուշակված, բայց ոչ «Այլ»),
-- իսկ քանակով ապրանքը՝ նաև պահեստում քանակ լինելու դեպքում։ Նորը (նաև Excel-ից)՝ միանգամից «Կա»
create or replace function products_stock_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if (select auth.uid()) is null then return new; end if;   -- սերվերային սկրիպտներ / seed
  if new.in_stock and (tg_op = 'INSERT' or not old.in_stock) then
    if new.category_auto and coalesce(new.category, 'Այլ') = 'Այլ' then
      if tg_op = 'INSERT' then new.in_stock := false; else raise exception 'Ընտրեք ապրանքի կատեգորիան, որ ապրանքը երևա'; end if;
    elsif tg_op = 'UPDATE' and new.track_stock and coalesce((select sum(qty) from stock_moves where product_id = new.id), 0) <= 0 then
      raise exception 'Ավելացրեք քանակը պահեստում, որ ապրանքը երևա';
    end if;
  end if;
  return new;
end $$;

-- մնացորդ, ազատ քանակ (ընդունված, դեռ չառաքված պատվերներից հետո)
create or replace function stock_free(p_product uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(qty) from stock_moves where product_id = p_product), 0)
       - coalesce((select sum(coalesce(i.sent_qty, i.qty)) from order_items i join orders o on o.id = i.order_id
                   where i.product_id = p_product and o.status in ('sent', 'accepted', 'preparing', 'on_the_way')), 0)
$$;
revoke execute on function stock_free(uuid) from public, anon, authenticated;

create or replace function stock_balance()
returns table (product_id uuid, balance numeric, reserved numeric, last_in timestamptz)
language sql stable security definer set search_path = public as $$
  with me as (select (my_employee()).firm_id as firm_id)
  select p.id,
    coalesce((select sum(m.qty) from stock_moves m where m.product_id = p.id), 0),
    coalesce((select sum(coalesce(i.sent_qty, i.qty)) from order_items i join orders o on o.id = i.order_id
              where i.product_id = p.id and o.status in ('sent', 'accepted', 'preparing', 'on_the_way')), 0),
    (select max(created_at) from stock_moves m where m.product_id = p.id and m.kind = 'in')
  from products p cross join me
  where p.firm_id = me.firm_id and p.track_stock
$$;

-- Ապրանքի էջից. քանակ (null՝ «✅ Կա» առանց քանակի). ով ապրանք է ավելացնում, քանակն էլ է նշում
create or replace function set_product_stock(p_product uuid, p_qty numeric) returns void
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  cur numeric;
begin
  if me.id is null or not (has_perm('products', me.firm_id) or has_perm('stock', me.firm_id)) then raise exception 'Թույլտվություն չունեք'; end if;
  if not exists (select 1 from products where id = p_product and firm_id = me.firm_id) then raise exception 'Ապրանքը չի գտնվել'; end if;
  if p_qty is null then
    update products set track_stock = false, stock_base = null where id = p_product;
    return;
  end if;
  if p_qty < 0 then raise exception 'Քանակը չի կարող լինել բացասական'; end if;
  cur := coalesce((select sum(qty) from stock_moves where product_id = p_product), 0);
  update products set track_stock = true where id = p_product;
  if p_qty <> cur then
    insert into stock_moves (firm_id, product_id, qty, kind, note, employee_id)
      values (me.firm_id, p_product, p_qty - cur,
              case when cur = 0 and p_qty > 0 then 'in' else 'adjust' end, 'Ապրանքի էջից', me.id);
  else
    update products set stock_base = nullif(p_qty, 0), in_stock = in_stock and p_qty > 0 where id = p_product;
  end if;
end $$;
revoke execute on function set_product_stock(uuid, numeric) from public, anon;
grant execute on function set_product_stock(uuid, numeric) to authenticated;

-- Մնացորդը փոխվեց. «Չկա» / «Կա», 10% → «⚠️ Պակասում է», 0 → «⛔ Վերջացավ» (միայն քանակով ապրանքները)
create or replace function stock_moves_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  bal numeric := coalesce((select sum(qty) from stock_moves where product_id = new.product_id), 0);
  p products := (select p from products p where p.id = new.product_id);
  lim numeric;
  who uuid[];
begin
  -- ձեռքով մուտք/ուղղում → ապրանքը քանակով է, և 10%-ը հաշվվում է այս թվից
  if new.kind in ('in', 'adjust') and new.employee_id is not null then
    update products set track_stock = true, stock_base = case when bal > 0 then bal else stock_base end where id = p.id;
    p.track_stock := true;
    if bal > 0 then p.stock_base := bal; end if;
  end if;
  if not p.track_stock then return new; end if;
  if bal <= 0 then
    update products set in_stock = false where id = p.id and in_stock;
  elsif not p.category_auto or coalesce(p.category, 'Այլ') <> 'Այլ' then
    update products set in_stock = true where id = p.id and not in_stock;
  end if;
  lim := p.stock_base * 0.1;
  who := array(select e.user_id from employees e where e.firm_id = new.firm_id and e.active and e.user_id is not null and emp_has_perm(e.id, 'stock'));
  if bal <= 0 and bal - new.qty > 0 then
    perform push_to_users(who, '⛔ Վերջացավ', p.name || '՝ խանութները այլևս չեն տեսնում', jsonb_build_object('productId', p.id));
  elsif lim > 0 and bal > 0 and bal <= lim and bal - new.qty > lim then
    perform push_to_users(who, '⚠️ Պակասում է', p.name || '՝ մնացել է ' || trim_scale(bal)::text || ' ' || p.unit::text, jsonb_build_object('productId', p.id));
  end if;
  return new;
end $$;

-- Առաքում → ելք՝ միայն քանակով ապրանքներից
create or replace function orders_stock_out() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'delivered' and old.status <> 'delivered' then
    insert into stock_moves (firm_id, product_id, qty, kind, order_id)
      select new.firm_id, i.product_id, -coalesce(i.actual_qty, i.sent_qty, i.qty), 'out', new.id
      from order_items i join products p on p.id = i.product_id
      where i.order_id = new.id and coalesce(i.actual_qty, i.sent_qty, i.qty) > 0 and p.track_stock;
  end if;
  return new;
end $$;

-- Քանակով ապրանքը՝ ոչ ավելի, քան ազատ մնացորդը
create or replace function order_items_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  p products;
  o orders;
  k numeric;
  free numeric;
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
    if p.track_stock then
      perform pg_advisory_xact_lock(hashtext(p.id::text));
      free := stock_free(p.id);
      if new.qty > free then
        raise exception '% · կա միայն % %', p.name, trim_scale(greatest(free, 0)), p.unit;
      end if;
    end if;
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

-- ───────────── 2. ↺ Ուղղում՝ «undo» թույլտվությամբ, առանց պահեստի (պահեստը՝ «Փաստացի մնացորդ»-ով) ─────────────
create or replace function my_permissions() returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(p), '{}') from unnest(array['shops_new', 'shop_terms', 'blacklist', 'lines', 'products', 'invite',
    'payments_view', 'payments_confirm', 'stock', 'order_edit', 'undo']) p
  where has_perm(p, (select (my_employee()).firm_id))
$$;

create or replace function undoable_actions()
returns table (kind text, ref_id uuid, at timestamptz, what text, who text)
language sql stable security definer set search_path = public as $$
  with me as (select e from (select my_employee() e) x where emp_has_perm((x.e).id, 'undo')),
  f as (select (e).firm_id id from me),
  lim as (select now() - interval '48 hours' t)
  select 'payment', p.id, p.confirmed_at,
    '💳 Վճարման հաստատում · ' || s.name || ' · ' || to_char(round(p.amount), 'FM999G999G999') || ' ֏',
    (select x.name from employees x where x.id = p.confirmed_by)
    from payments p join shops s on s.id = p.shop_id, lim
    where p.firm_id = (select id from f) and p.confirmed_at > lim.t and p.undone_at is null
  union all
  select 'pick', i.id, i.picked_at,
    '↩️ Վերադարձ վերցված · ' || s.name || ' · ' || pr.name || ' × ' || trim_scale(i.qty)::text || ' ' || pr.unit::text
      || ' · −' || to_char(round(coalesce(i.amount, 0)), 'FM999G999G999') || ' ֏',
    i.resolved_by
    from order_issues i join orders o on o.id = i.order_id join shops s on s.id = o.shop_id join products pr on pr.id = i.product_id, lim
    where o.firm_id = (select id from f) and i.status = 'picked' and i.picked_at > lim.t and i.wh_status is distinct from 'done'
  union all
  select 'decision', i.id, i.decided_at,
    '⚠️ Խնդրի որոշում · ' || s.name || ' · ' || pr.name || ' · ' ||
      case i.status when 'return' then '↩️ վերադարձ' when 'rejected' then '✕ մերժված' when 'replace_next' then '🔄 հաջորդ պատվերին'
                    when 'replaced' then '🔄 տեղում' else '✓ լուծված' end,
    i.resolved_by
    from order_issues i join orders o on o.id = i.order_id join shops s on s.id = o.shop_id join products pr on pr.id = i.product_id, lim
    where o.firm_id = (select id from f) and i.decided_at > lim.t
      and i.status in ('return', 'rejected', 'replace_next', 'replaced', 'resolved') and i.replace_order_id is null and i.wh_status is distinct from 'done'
  union all
  select 'receive', i.id, i.wh_at,
    '📦 Վերադարձի ընդունում · ' || pr.name || ' · ✓ ' || trim_scale(i.wh_good)::text || ' ' || pr.unit::text
      || coalesce(' · 🗑 ' || nullif(trim_scale(i.wh_bad), 0)::text || ' ' || pr.unit::text, ''),
    (select x.name from employees x where x.id = i.wh_by)
    from order_issues i join orders o on o.id = i.order_id join products pr on pr.id = i.product_id, lim
    where o.firm_id = (select id from f) and i.wh_status = 'done' and i.wh_at > lim.t
  order by 3 desc
$$;

-- undo_action. իրավունքը՝ «undo», պահեստի շարժը՝ այլևս ոչ
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('undo_action(text, uuid, text)'::regprocedure); d0 := d;
  d := replace(d, $x$if not can_request_count(me) then raise exception 'Չեղարկել կարող է միայն ղեկավարը'; end if;$x$,
                  $x$if me.id is null or not emp_has_perm(me.id, 'undo') then raise exception 'Ուղղելու թույլտվություն չունեք'; end if;$x$);
  if d = d0 then raise exception 'undo_action: patch failed'; end if;
  execute d;
end $$;

drop policy if exists undo_log_read on undo_log;
create policy undo_log_read on undo_log for select to authenticated
  using (firm_id = (select (my_employee()).firm_id) and (select has_perm('undo', firm_id)));

-- ───────────── 3. Վճարում. «✕ Չի ստացվել» (ֆիրմա) և «✕ Հետ կանչել» (խանութ)՝ մինչև հաստատումը ─────────────
create or replace function payment_reject(p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  p payments := (select x from payments x where x.id = p_id);
  why text := btrim(coalesce(p_reason, ''));
  shop text;
begin
  if p.id is null or p.firm_id is distinct from me.firm_id then raise exception 'Վճարումը չի գտնվել'; end if;
  if not can_confirm_payment(p.firm_id, p.shop_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if p.confirmed_at is not null then raise exception 'Արդեն հաստատված է'; end if;
  if length(why) < 3 then raise exception 'Գրեք պատճառը'; end if;
  shop := (select name from shops where id = p.shop_id);
  delete from payments where id = p_id;
  insert into undo_log (firm_id, kind, ref_id, summary, reason, employee_id)
    values (p.firm_id, 'payment', p_id, '✕ Վճարումը չի ստացվել · ' || shop || ' · ' || to_char(round(p.amount), 'FM999G999G999') || ' ֏', why, me.id);
  perform push_to_users(array(select user_id from shop_members where shop_id = p.shop_id), (select name from firms where id = p.firm_id),
    '✕ Վճարումը չի ստացվել · ' || to_char(round(p.amount), 'FM999G999G999') || ' ֏ · ' || why, jsonb_build_object('firmId', p.firm_id));
end $$;
revoke execute on function payment_reject(uuid, text) from public, anon;
grant execute on function payment_reject(uuid, text) to authenticated;

create or replace function payment_recall(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare p payments := (select x from payments x where x.id = p_id);
begin
  if p.id is null or not wh_money_ok(p.shop_id) or not is_shop_member(p.shop_id) then raise exception 'Վճարումը չի գտնվել'; end if;
  if p.confirmed_at is not null then raise exception 'Մատակարարն արդեն հաստատել է'; end if;
  delete from payments where id = p_id;
  perform push_to_users(
    array(select e.user_id from employees e where e.firm_id = p.firm_id and e.active and e.user_id is not null
            and (emp_has_perm(e.id, 'payments_confirm') or e.id = (select manager_id from shop_firm_links where shop_id = p.shop_id and firm_id = p.firm_id))),
    '✕ ' || (select name from shops where id = p.shop_id) || '-ը հետ կանչեց վճարումը',
    to_char(round(p.amount), 'FM999G999G999') || ' ֏', jsonb_build_object('shopId', p.shop_id));
end $$;
revoke execute on function payment_recall(uuid) from public, anon;
grant execute on function payment_recall(uuid) to authenticated;

-- ───────────── 4. Live շուկա. պահանջը մնում է, մինչև խանութը հանի կամ ստանա ապրանքը ─────────────
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('live_requests()'::regprocedure); d0 := d;
  d := replace(d, $x$where r.status = 'open' and r.created_at > now() - interval '30 days' and$x$, $x$where r.status = 'open' and$x$);
  if d = d0 then raise exception 'live_requests: patch failed'; end if;
  execute d;
end $$;

-- Խանութը ստացավ (առաքված) → նույն անունով բաց պահանջները փակվում են
create or replace function orders_close_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'delivered' and old.status <> 'delivered' then
    update supply_requests r set status = 'closed'
    where r.shop_id = new.shop_id and r.status = 'open'
      and exists (select 1 from order_items i join products p on p.id = i.product_id
                  where i.order_id = new.id
                    and (p.name ilike '%' || btrim(r.text) || '%' or r.text ilike '%' || btrim(p.name) || '%'));
  end if;
  return new;
end $$;
revoke execute on function orders_close_requests() from public, anon, authenticated;
drop trigger if exists orders_close_requests on orders;
create trigger orders_close_requests after update of status on orders for each row execute function orders_close_requests();

-- ───────────── 5. 🔔 Ամփոփում՝ հասկանալի վերնագրով ─────────────
create or replace function send_reports() returns void
language plpgsql security definer set search_path = public as $$
declare
  r record;
  t timestamp := now() at time zone 'Asia/Yerevan';
  d date := t::date;
  f date;
  tt date;
  rep jsonb;
  head text;
  amd text := 'FM999G999G999';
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
      head := 'Ձեր օրվա հաշվետվությունը · ' || to_char(d, 'DD.MM');
    elsif r.freq = 'week' and extract(isodow from t) = r.weekday then f := d - 7; tt := d - 1;
      head := 'Ձեր շաբաթվա հաշվետվությունը · ' || to_char(f, 'DD.MM') || '–' || to_char(tt, 'DD.MM');
    elsif r.freq = 'month' and extract(day from t) = r.monthday then
      f := (date_trunc('month', d) - interval '1 month')::date; tt := (date_trunc('month', d) - interval '1 day')::date;
      head := 'Ձեր ամսվա հաշվետվությունը · ' || to_char(f, 'MM.YYYY');
    else continue;
    end if;
    rep := _report(r.uid, f, tt);
    continue when rep is null;
    perform push_to_users(array[r.uid], '📊 ' || head,
      (rep->'totals'->>'orders') || ' պատվեր · ' || to_char((rep->'totals'->>'ordered')::numeric, amd) || ' ֏ · առաքված '
        || to_char((rep->'totals'->>'delivered')::numeric, amd) || ' ֏ · վճարված '
        || to_char((rep->'totals'->>'paid')::numeric, amd) || ' ֏ · պարտք '
        || to_char((rep->'totals'->>'debt')::numeric, amd) || ' ֏ · սեղմեք՝ մանրամասն',
      jsonb_build_object('url', '/reports?from=' || f || '&to=' || tt));
    insert into report_settings (user_id, last_sent_at) values (r.uid, now())
      on conflict (user_id) do update set last_sent_at = now();
  end loop;
end $$;
revoke execute on function send_reports() from public, anon, authenticated;
