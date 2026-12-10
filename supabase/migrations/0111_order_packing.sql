-- SPEC §115. Պահեստ՝ «✓ Հավաքված է». փոփոխված պատվերը՝ նախ մենեջերին (կապույտ քարտ) → ✓ Ընդունել / ↩ Հետ պահեստ։
alter table orders add column if not exists pack_state text check (pack_state in ('packed', 'review', 'returned'));
alter table orders add column if not exists pack_note text;

-- pack_state/pack_note՝ միայն ստորև RPC-ներով
create or replace function orders_pack_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.pack_state is distinct from old.pack_state or new.pack_note is distinct from old.pack_note)
     and coalesce(current_setting('app.pack', true), '') <> 'on' then
    raise exception 'Հավաքման վիճակը փոխվում է միայն «Հավաքված է» կոճակով';
  end if;
  return new;
end $$;
drop trigger if exists orders_pack_guard on orders;
create trigger orders_pack_guard before update on orders for each row execute function orders_pack_guard();

-- պահեստում փոխված տողերը (քանակ/գին)՝ տեքստով
create or replace function order_changes_text(p_order uuid) returns text
language sql stable security definer set search_path = public as $$
  select string_agg(p.name || ' ' || trim_scale(i.qty)::text || ' → ' || trim_scale(i.sent_qty)::text, ', ' order by p.name)
  from order_items i join products p on p.id = i.product_id
  where i.order_id = p_order and i.sent_qty is not null and i.sent_qty <> i.qty
$$;
revoke execute on function order_changes_text(uuid) from public, anon, authenticated;

-- պահեստի աշխատողի (staff) ուղղումը խանութին՝ միայն մենեջերի «✓ Ընդունել»-ից հետո
do $$ declare d text; begin
  d := pg_get_functiondef('edit_order_item(uuid, numeric, numeric)'::regprocedure);
  if position('perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id),' in d) = 0 then raise exception 'edit_order_item: patch target not found'; end if;
  d := replace(d, 'perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id),',
    'if (select (my_employee()).role) <> ''staff'' then perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id),');
  d := replace(d, $q$pname || '. ' || array_to_string(parts, ', '), jsonb_build_object('orderId', o.id));$q$,
    $q$pname || '. ' || array_to_string(parts, ', '), jsonb_build_object('orderId', o.id)); end if;$q$);
  execute d;
end $$;

-- պահեստ՝ «✓ Հավաքված է»
create or replace function pack_order(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare o orders := (select o from orders o where o.id = p_order); me employees := my_employee(); ch text;
begin
  if o.id is null or me.id is null or me.firm_id <> o.firm_id then raise exception 'Թույլտվություն չունեք'; end if;
  if o.status not in ('accepted', 'preparing') then raise exception 'Պատվերն արդեն ճանապարհին է կամ ավարտված'; end if;
  if not (o.assignee_id = me.id or me.id = any(o.recipients) or o.manager_id = me.id or me.role = 'admin') then raise exception 'Պատվերը ձեզ փոխանցված չէ'; end if;
  ch := order_changes_text(o.id);
  perform set_config('app.pack', 'on', true);
  if ch is not null and me.role = 'staff' then
    update orders set pack_state = 'review', pack_note = null where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '📦 Հավաքված է, փոփոխված. ' || ch || ' · սպասում է մենեջերին');
    perform push_to_users(array(select user_id from employees where id = o.manager_id and user_id is not null),
      '🔵 Պահեստում փոփոխվել է · № ' || o.order_no, ch, jsonb_build_object('orderId', o.id));
  else
    update orders set pack_state = 'packed', pack_note = null where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '📦 Հավաքված է');
  end if;
  perform set_config('app.pack', 'off', true);
  return (select pack_state from orders where id = o.id);
end $$;

-- մենեջեր՝ ✓ Ընդունել (խանութին՝ ծանուցում) / ↩ Հետ պահեստ (պատճառով)
create or replace function review_pack(p_order uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o orders := (select o from orders o where o.id = p_order); me employees := my_employee(); ch text;
begin
  if o.id is null or me.id is null or me.firm_id <> o.firm_id or not (o.manager_id = me.id or me.role = 'admin') then raise exception 'Միայն պատվերի մենեջերը'; end if;
  if o.pack_state is distinct from 'review' then raise exception 'Պատվերը ստուգման չի սպասում'; end if;
  ch := order_changes_text(o.id);
  perform set_config('app.pack', 'on', true);
  if p_accept then
    update orders set pack_state = 'packed' where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '✓ Մենեջերը ընդունեց պահեստի փոփոխությունը');
    perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id),
      '✏️ ' || (select name from firms where id = o.firm_id) || ' · № ' || o.order_no, 'Ձեր պատվերում փոփոխվել է. ' || coalesce(ch, ''), jsonb_build_object('orderId', o.id));
  else
    if coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
    update orders set pack_state = 'returned', pack_note = trim(p_note) where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '↩ Մենեջերը վերադարձրեց պահեստ. ' || trim(p_note));
    perform push_to_users(array(select user_id from employees where (id = o.assignee_id or id = any(o.recipients)) and user_id is not null),
      '↩ Մենեջերից · № ' || o.order_no, trim(p_note), jsonb_build_object('orderId', o.id));
  end if;
  perform set_config('app.pack', 'off', true);
end $$;
revoke execute on function pack_order(uuid), review_pack(uuid, boolean, text) from public, anon;
grant execute on function pack_order(uuid), review_pack(uuid, boolean, text) to authenticated;
