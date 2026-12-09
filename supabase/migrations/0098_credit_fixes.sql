-- §83 review-ի ուղղումներ. պահեստի աշխատողը գումարները չի տեսնում նաև բազայում,
-- պահեստի անուն/հասցե/ՀՎՀՀ՝ սխալով (ոչ թե լուռ), ֆիրմայի կողմում՝ միայն պայմանների իրավունքով

-- 1) վճարումներ և պարտքեր. պահեստում՝ միայն պահեստապետ/տնօրեն/հաշվետար
drop policy if exists payments_read on payments;
create policy payments_read on payments for select to authenticated using (
  wh_money_ok(shop_id) or firm_id = (my_employee()).firm_id
);
drop policy if exists payments_shop_mark on payments;
create policy payments_shop_mark on payments for insert to authenticated with check (
  wh_money_ok(shop_id) and confirmed_at is null
);

create or replace function debts()
returns table (shop_id uuid, firm_id uuid, delivered numeric, paid numeric, pending numeric, debt numeric)
language sql stable security invoker set search_path = public as $$
  with d as (
    select o.shop_id, o.firm_id, sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price)) amt
    from orders o join order_items i on i.order_id = o.id
    where o.status = 'delivered' group by 1, 2
  ), r as (
    select o.shop_id, o.firm_id, sum(x.amount) amt from order_issues x join orders o on o.id = x.order_id
    where x.status = 'picked' group by 1, 2
  ), p as (
    select shop_id, firm_id,
      sum(amount) filter (where confirmed_at is not null) paid,
      sum(amount) filter (where confirmed_at is null) pending
    from payments group by 1, 2
  )
  select * from (
    select coalesce(d.shop_id, p.shop_id) shop_id, coalesce(d.firm_id, p.firm_id) firm_id,
      coalesce(d.amt, 0) - coalesce(r.amt, 0), coalesce(p.paid, 0), coalesce(p.pending, 0),
      coalesce(d.amt, 0) - coalesce(r.amt, 0) - coalesce(p.paid, 0)
    from d full join p on p.shop_id = d.shop_id and p.firm_id = d.firm_id
    left join r on r.shop_id = coalesce(d.shop_id, p.shop_id) and r.firm_id = coalesce(d.firm_id, p.firm_id)
  ) x where wh_money_ok(x.shop_id) or x.firm_id = (my_employee()).firm_id
$$;

-- 2) պահեստ. լոգո, հեռախոս և այլն՝ անդամները, իսկ անուն/հասցե/ՀՎՀՀ՝ միայն տնօրենը (սխալով)
drop policy if exists shops_update_own on shops;
create policy shops_update_own on shops for update to authenticated
  using (is_shop_member(id)) with check (is_shop_member(id));

create or replace function _wh_identity_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.is_warehouse and (select auth.uid()) is not null and not is_business_owner(old.business_id)
     and (new.name, new.legal_name, new.tax_id, new.address) is distinct from (old.name, old.legal_name, old.tax_id, old.address) then
    raise exception 'Պահեստի անունը, հասցեն և ՀՎՀՀ-ն փոխում է միայն տնօրենը';
  end if;
  return new;
end $$;
revoke execute on function _wh_identity_guard() from public, anon, authenticated;
drop trigger if exists shops_wh_identity on shops;
create trigger shops_wh_identity before update on shops for each row execute function _wh_identity_guard();

-- 3) ֆիրմայի կողմում սահմանաչափը՝ ղեկավար, կապի մենեջեր կամ «պայմաններ» իրավունքով
create or replace function credit_status() returns table (shop_id uuid, firm_id uuid, credit_limit numeric, used numeric, block boolean)
language sql stable security definer set search_path = public as $$
  select l.shop_id, l.firm_id, l.credit_limit, _credit_used(l.shop_id, l.firm_id), l.block_over_limit
  from shop_firm_links l
  where l.credit_limit is not null and l.status = 'active'
    and (wh_money_ok(l.shop_id) or exists (select 1 from employees e where e.user_id = (select auth.uid()) and e.active and e.firm_id = l.firm_id
      and (e.role = 'admin' or e.id = l.manager_id or has_perm('shop_terms', l.firm_id))))
$$;

-- 4) սահմանաչափի ստուգումը՝ միայն իր պատվերի համար (այլապես կբացահայտեր ուրիշի պայմանները)
create or replace function check_order_limits(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  o orders := (select o from orders o where o.id = p_order);
  total numeric := (select coalesce(sum(qty * price), 0) from order_items where order_id = p_order);
  minimum numeric := (select min_order_amount from firms where id = o.firm_id);
  l shop_firm_links := (select l from shop_firm_links l where shop_id = o.shop_id and firm_id = o.firm_id);
begin
  if (select auth.uid()) is not null and not (is_shop_member(o.shop_id) or o.firm_id = (my_employee()).firm_id) then raise exception 'Չեք կարող'; end if;
  if total < minimum then
    raise exception 'Նվազագույն պատվերը այս մատակարարի համար՝ % ֏', trim_scale(minimum);
  end if;
  if l.credit_limit is not null and l.block_over_limit and _credit_used(o.shop_id, o.firm_id, p_order) + total > l.credit_limit then
    raise exception '🔴 Սահմանաչափը (% ֏) լրացել է. վճարեք կամ կապվեք մատակարարի հետ', trim_scale(l.credit_limit);
  end if;
end $$;
revoke execute on function check_order_limits(uuid) from public, anon;
grant execute on function check_order_limits(uuid) to authenticated;
