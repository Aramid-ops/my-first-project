-- §103 review-ի ուղղումներ. «undo» թույլտվությունը պահվում է, «✅ Կա»-ն ինքն իրեն քանակով չի դառնում,
-- «✅ Կա»-ն միանգամից երևում է, Live պահանջը փակվում է միայն նույն անունով ապրանքից, ↺-ից՝ պահեստի ճյուղը ջնջված,
-- Հաշվետվության պատվերների ցանկը՝ մինչև 2000 (որոնումը՝ ամբողջի մեջ)

-- 1. «↺ Սխալի ուղղում» թույլտվությունը
alter table firm_perms drop constraint if exists firm_perms_perm_check;
alter table firm_perms add constraint firm_perms_perm_check check (perm in ('shops_new', 'shop_terms', 'blacklist', 'lines', 'products', 'invite',
  'payments_view', 'payments_confirm', 'stock', 'order_edit', 'undo'));

-- 2. Քանակով է դառնում միայն պահեստի էջից/ապրանքի էջից (ոչ վերադարձից, ոչ ↺-ից)
create or replace function stock_moves_after() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  bal numeric := coalesce((select sum(qty) from stock_moves where product_id = new.product_id), 0);
  p products := (select p from products p where p.id = new.product_id);
  manual boolean := new.kind in ('in', 'adjust') and new.employee_id is not null and new.order_id is null
                    and new.note is distinct from '↺ Չեղարկում';
  lim numeric;
  who uuid[];
begin
  if manual then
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

-- վերադարձի ընդունում. պահեստ է մտնում միայն քանակով ապրանքը
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('receive_return(uuid, numeric, numeric)'::regprocedure); d0 := d;
  d := replace(d, $x$if p_good > 0 and exists (select 1 from stock_moves where product_id = i.product_id) then$x$,
                  $x$if p_good > 0 and (select track_stock from products where id = i.product_id) then$x$);
  if d = d0 then raise exception 'receive_return: patch failed'; end if;
  execute d;
end $$;

-- 3. «✅ Կա» (առանց քանակի)՝ միանգամից երևում է (եթե կատեգորիան հայտնի է)
create or replace function set_product_stock(p_product uuid, p_qty numeric) returns void
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  cur numeric;
begin
  if me.id is null or not (has_perm('products', me.firm_id) or has_perm('stock', me.firm_id)) then raise exception 'Թույլտվություն չունեք'; end if;
  if not exists (select 1 from products where id = p_product and firm_id = me.firm_id) then raise exception 'Ապրանքը չի գտնվել'; end if;
  if p_qty is null then
    update products set track_stock = false, stock_base = null,
      in_stock = in_stock or not category_auto or coalesce(category, 'Այլ') <> 'Այլ'
      where id = p_product;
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

-- 4. Live պահանջը՝ միայն նույն անունով ապրանքը ստանալիս (մեծատառ/բացատ՝ անկախ)
create or replace function orders_close_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'delivered' and old.status <> 'delivered' then
    update supply_requests r set status = 'closed'
    where r.shop_id = new.shop_id and r.status = 'open'
      and exists (select 1 from order_items i join products p on p.id = i.product_id
                  where i.order_id = new.id and lower(btrim(p.name)) = lower(btrim(r.text)));
  end if;
  return new;
end $$;

-- 5. ↺. պահեստի ճյուղը՝ ջնջված (պահեստը ուղղվում է քանակի դաշտով)
create or replace function undo_action(p_kind text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
  why text := btrim(coalesce(p_reason, ''));
  what text;
  i order_issues; o orders; p payments;
begin
  if me.id is null or not emp_has_perm(me.id, 'undo') then raise exception 'Ուղղելու թույլտվություն չունեք'; end if;
  if length(why) < 3 then raise exception 'Գրեք պատճառը'; end if;
  select x.what into what from undoable_actions() x where x.kind = p_kind and x.ref_id = p_id;
  if what is null then raise exception 'Չեղարկել հնարավոր չէ (48 ժամն անցել է, արդեն չեղարկված է կամ կախված է հաջորդ քայլից)'; end if;

  if p_kind = 'payment' then
    select * into p from payments where id = p_id;
    update payments set confirmed_at = null, confirmed_by = null, undone_at = now() where id = p_id;
    perform push_to_users(array(select user_id from shop_members where shop_id = p.shop_id), (select name from firms where id = p.firm_id),
      '↺ Վճարման հաստատումը չեղարկվեց · ' || trim_scale(round(p.amount))::text || ' ֏ · ' || why, jsonb_build_object('firmId', p.firm_id));
  else
    select * into i from order_issues where id = p_id;
    select * into o from orders where id = i.order_id;
    if p_kind = 'pick' then
      update order_issues set status = 'return', amount = null, picked_at = null, resolved_at = null, wh_status = null, wh_since = null, wh_reminded_at = null
        where id = p_id;
      perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id), (select name from firms where id = o.firm_id),
        '↺ Վերադարձի վերցնումը չեղարկվեց, պարտքը վերականգնվեց · ' || why, jsonb_build_object('orderId', o.id));
    elsif p_kind = 'decision' then
      update order_issues set status = 'open', driver_id = null, reject_reason = null, resolved_at = null, resolved_by = null,
        wh_status = null, wh_since = null, wh_reminded_at = null where id = p_id;
      perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id), (select name from firms where id = o.firm_id),
        '↺ Խնդրի որոշումը չեղարկվեց, խնդիրը նորից բաց է', jsonb_build_object('orderId', o.id));
    else
      if i.wh_move is not null then
        insert into stock_moves (firm_id, product_id, qty, kind, note, employee_id)
          select firm_id, product_id, -qty, 'adjust', '↺ Չեղարկում', me.id from stock_moves where id = i.wh_move;
        update stock_moves set undone_at = now() where id = i.wh_move;
      end if;
      update order_issues set wh_status = 'pending', wh_good = null, wh_bad = null, wh_by = null, wh_at = null, wh_move = null where id = p_id;
    end if;
    insert into order_events (order_id, actor_user, actor_name, text) values (o.id, auth.uid(), me.name, '↺ Չեղարկեց՝ ' || what || ' · ' || why);
  end if;

  insert into undo_log (firm_id, kind, ref_id, summary, reason, employee_id) values (me.firm_id, p_kind, p_id, what, why, me.id);
end $$;
alter table undo_log drop constraint if exists undo_log_kind_check;
alter table undo_log add constraint undo_log_kind_check check (kind in ('payment', 'pick', 'decision', 'receive'));

-- 6. Հաշվետվության պատվերների ցանկը՝ մինչև 2000 (որոնումն ու «Ցույց տալ ավելին»-ը՝ հավելվածում)
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('_report(uuid, date, date)'::regprocedure); d0 := d;
  d := replace(d, 'order by o.created_at desc limit 300) x', 'order by o.created_at desc limit 2000) x');
  if d = d0 then raise exception '_report: patch failed'; end if;
  execute d;
end $$;
