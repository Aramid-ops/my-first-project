-- §83. Կրեդիտի սահմանաչափը՝ տեսանելի երկու կողմում. արգելել պատվերը, թե ոչ՝ որոշում է մատակարարը.
-- պահեստի պարտքերը՝ պահեստապետը և տնօրենը. պահեստի անուն/հասցե/ՀՎՀՀ՝ միայն տնօրենը

-- ☐ «Սահմանաչափն անցնելուց հետո չթողնել պատվիրել». մինչ այժմ սահմանաչափը միշտ արգելում էր, դրա համար եղածները՝ միացված
alter table shop_firm_links add column if not exists block_over_limit boolean not null default false;
update shop_firm_links set block_over_limit = true where credit_limit is not null and not block_over_limit;

create or replace function links_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); r shop_firm_links;
begin
  new.shop_id := old.shop_id;
  new.firm_id := old.firm_id;
  new.initiated_by := old.initiated_by;
  if current_setting('app.partnership', true) = 'on' or (select auth.uid()) is null then return new; end if;
  new.status_before_archive := old.status_before_archive;
  if new.archived_at is distinct from old.archived_at and is_shop_member(old.shop_id) then
    r := old;
    r.archived_at := new.archived_at;
    if new.archived_at is not null then
      if old.archived_at is null then r.status_before_archive := old.status; end if;
      r.status := 'paused';
    else
      r.status := case when old.status = 'paused' then coalesce(old.status_before_archive, 'active') else old.status end;
      r.status_before_archive := null;
    end if;
    return r;
  end if;
  if me.id is null then return old; end if;
  if old.initiated_by = 'firm' and old.status = 'pending' and new.status <> old.status then
    new.status := old.status;
  end if;
  if not is_firm_admin(old.firm_id) then
    if not (old.status = 'pending' and new.status = 'active' and has_perm('shops_new', old.firm_id)
            and (new.manager_id = me.id or me.role <> 'manager')) then
      new.status := old.status;
      new.manager_id := old.manager_id;
    end if;
    if not has_perm('shop_terms', old.firm_id) then
      new.discount_pct := old.discount_pct;
      new.credit_limit := old.credit_limit;
      new.payment_days := old.payment_days;
      new.block_over_limit := old.block_over_limit;
    end if;
    if not has_perm('blacklist', old.firm_id) then
      new.blocked := old.blocked;
    end if;
    if not has_perm('lines', old.firm_id) and not has_perm('shop_terms', old.firm_id) then
      new.line_id := old.line_id;
    end if;
  end if;
  if new.line_id is not null and not exists (select 1 from lines where id = new.line_id and firm_id = old.firm_id) then
    raise exception 'Գիծը չի պատկանում այս ֆիրմային';
  end if;
  return new;
end $$;

-- օգտագործված սահմանաչափ՝ չվերադարձված պատվերներ − հաստատված վճարումներ (նույնը, ինչ check_order_limits-ում)
create or replace function _credit_used(p_shop uuid, p_firm uuid, p_except uuid default null) returns numeric
language sql stable security definer set search_path = public as $$
  select coalesce((select sum(i.qty * i.price) from orders x join order_items i on i.order_id = x.id
      where x.shop_id = p_shop and x.firm_id = p_firm and x.status <> 'returned' and x.id is distinct from p_except), 0)
    - coalesce((select sum(amount) from payments where shop_id = p_shop and firm_id = p_firm and confirmed_at is not null), 0)
$$;
revoke execute on function _credit_used(uuid, uuid, uuid) from public, anon, authenticated;

create or replace function check_order_limits(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  o orders := (select o from orders o where o.id = p_order);
  total numeric := (select coalesce(sum(qty * price), 0) from order_items where order_id = p_order);
  minimum numeric := (select min_order_amount from firms where id = o.firm_id);
  l shop_firm_links := (select l from shop_firm_links l where shop_id = o.shop_id and firm_id = o.firm_id);
begin
  if total < minimum then
    raise exception 'Նվազագույն պատվերը այս մատակարարի համար՝ % ֏', trim_scale(minimum);
  end if;
  if l.credit_limit is not null and l.block_over_limit and _credit_used(o.shop_id, o.firm_id, p_order) + total > l.credit_limit then
    raise exception '🔴 Սահմանաչափը (% ֏) լրացել է. վճարեք կամ կապվեք մատակարարի հետ', trim_scale(l.credit_limit);
  end if;
end $$;
revoke execute on function check_order_limits(uuid) from public, anon;
grant execute on function check_order_limits(uuid) to authenticated;

-- պահեստի գումարները՝ միայն պահեստապետ/տնօրեն/հաշվետար (խանութում՝ անդամները)
create or replace function wh_money_ok(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select case when s.is_warehouse then is_wh_chief(s.business_id) else is_shop_member(s.id) end from shops s where s.id = p_shop), false)
$$;

-- 📊 սահմանաչափ, օգտագործված. խանութը՝ իրենը, ֆիրման՝ իր խանութներինը
create or replace function credit_status() returns table (shop_id uuid, firm_id uuid, credit_limit numeric, used numeric, block boolean)
language sql stable security definer set search_path = public as $$
  select l.shop_id, l.firm_id, l.credit_limit, _credit_used(l.shop_id, l.firm_id), l.block_over_limit
  from shop_firm_links l
  where l.credit_limit is not null and l.status = 'active'
    and (wh_money_ok(l.shop_id) or exists (select 1 from employees e where e.user_id = (select auth.uid()) and e.active and e.firm_id = l.firm_id))
$$;

-- 💳 Բոլոր պահեստների պարտքերը՝ ըստ մատակարարի
create or replace function warehouses_debts(p_business uuid)
returns table (warehouse_id uuid, warehouse text, firm_id uuid, firm text, delivered numeric, paid numeric, debt numeric, credit_limit numeric, used numeric, block boolean)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, f.id, f.name, d.delivered, d.paid, d.delivered - d.paid, l.credit_limit, _credit_used(w.id, f.id), l.block_over_limit
  from shops w
  join shop_firm_links l on l.shop_id = w.id and l.status = 'active'
  join firms f on f.id = l.firm_id
  cross join lateral (select
      coalesce((select sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price)) from orders o join order_items i on i.order_id = o.id
        where o.shop_id = w.id and o.firm_id = f.id and o.status = 'delivered'), 0)
      - coalesce((select sum(x.amount) from order_issues x join orders o on o.id = x.order_id where o.shop_id = w.id and o.firm_id = f.id and x.status = 'picked'), 0) delivered,
      coalesce((select sum(amount) from payments p where p.shop_id = w.id and p.firm_id = f.id and p.confirmed_at is not null), 0) paid) d
  where w.business_id = p_business and w.is_warehouse and w.archived_at is null and is_wh_chief(p_business)
  order by w.created_at, f.name
$$;

-- պահեստի անուն, հասցե, ՀՎՀՀ՝ միայն տնօրենը (պահեստապետը և աշխատողը՝ ոչ)
drop policy if exists shops_update_own on shops;
create policy shops_update_own on shops for update to authenticated
  using (is_shop_member(id) and (not is_warehouse or is_business_owner(business_id)))
  with check (is_shop_member(id) and (not is_warehouse or is_business_owner(business_id)));

do $$
declare f text;
begin
  foreach f in array array['wh_money_ok(uuid)', 'credit_status()', 'warehouses_debts(uuid)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
