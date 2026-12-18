-- §208. Քաղվածք՝ ըստ ամսվա/ամսաթվերի. ժամանակահատվածի սկզբի մնացորդը (p_before-ից առաջ ամեն ինչ)։
-- Նույն հաշվարկը, ինչ debts()-ում. առաքված պատվերներ (+), վերցված վերադարձներ (−), հաստատված վճարումներ (−)։
-- Օրը՝ Երևանի ժամով (ինչպես էկրանին)։ security invoker → RLS-ը նույնն է, ինչ debts()-ում։
create or replace function public.statement_opening(p_shop uuid, p_firm uuid, p_before date)
returns numeric language sql stable set search_path = public as $$
  select case when wh_money_ok(p_shop) or p_firm = (my_employee()).firm_id then
    coalesce((select sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price))
      from orders o join order_items i on i.order_id = o.id
      where o.shop_id = p_shop and o.firm_id = p_firm and o.status = 'delivered' and o.delivery_date < p_before), 0)
    - coalesce((select sum(x.amount) from order_issues x join orders o on o.id = x.order_id
      where o.shop_id = p_shop and o.firm_id = p_firm and x.status = 'picked'
        and (coalesce(x.picked_at, x.created_at) at time zone 'Asia/Yerevan')::date < p_before), 0)
    - coalesce((select sum(amount) from payments
      where shop_id = p_shop and firm_id = p_firm and confirmed_at is not null
        and (confirmed_at at time zone 'Asia/Yerevan')::date < p_before), 0)
  end
$$;
revoke all on function public.statement_opening(uuid, uuid, date) from public, anon;
grant execute on function public.statement_opening(uuid, uuid, date) to authenticated;
