-- Փուլ 4 (SPEC §46). խանութը տեսնում է իր բիզնեսի պահեստի մնացորդը (ներքին պատվերի համար)
create or replace function warehouse_stock_for(p_shop uuid)
returns table (warehouse_id uuid, warehouse text, key text, product_id uuid, name text, unit text, qty numeric)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, item_key(m.product_id, m.name), (array_agg(m.product_id))[1], (array_agg(m.name order by m.created_at desc))[1],
    (array_agg(m.unit order by m.created_at desc))[1], sum(m.qty)
  from shops s join shops w on w.business_id = s.business_id and w.is_warehouse
  join place_moves m on m.place_id = w.id and m.status = 'done'
  where s.id = p_shop and not s.is_warehouse and can_use_place(p_shop)
  group by w.id, w.name, 3 having sum(m.qty) > 0 order by 5
$$;
revoke execute on function warehouse_stock_for(uuid) from public, anon;
grant execute on function warehouse_stock_for(uuid) to authenticated;
