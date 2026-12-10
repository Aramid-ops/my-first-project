-- SPEC §115. «📦 Հավաքված է»-ը մեկն է. հավաքվածը՝ packed_at, pack_state-ը՝ միայն 'review' / 'returned'։ mark_packed-ը՝ ջնջված։
select set_config('app.pack', 'on', true);
update orders set pack_state = null where pack_state = 'packed';
alter table orders drop constraint if exists orders_pack_state_check;
alter table orders add constraint orders_pack_state_check check (pack_state in ('review', 'returned'));
drop function if exists mark_packed(uuid, boolean);

create or replace function pack_order(p_order uuid) returns text
language plpgsql security definer set search_path = public as $$
declare o orders := (select o from orders o where o.id = p_order); me employees := my_employee(); ch text;
begin
  if o.id is null or me.id is null or me.firm_id <> o.firm_id then raise exception 'Թույլտվություն չունեք'; end if;
  if o.status not in ('accepted', 'preparing') then raise exception 'Պատվերն արդեն ճանապարհին է կամ ավարտված'; end if;
  if not (o.assignee_id = me.id or me.id = any(o.recipients) or o.manager_id = me.id or me.role = 'admin' or me.department = 'Պահեստ') then raise exception 'Պատվերը ձեզ փոխանցված չէ'; end if;
  if o.packed_at is not null or o.pack_state = 'review' then return coalesce(o.pack_state, 'packed'); end if;
  ch := order_changes_text(o.id);
  perform set_config('app.pack', 'on', true);
  if ch is not null and me.role = 'staff' then
    update orders set pack_state = 'review', pack_note = null, packed_by = me.id where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '📦 Հավաքված է, փոփոխված. ' || ch || ' · սպասում է մենեջերին');
    perform push_to_users(array(select user_id from employees where id = o.manager_id and user_id is not null),
      '🔵 Պահեստում փոփոխվել է · № ' || o.order_no, ch, jsonb_build_object('orderId', o.id));
  else
    update orders set pack_state = null, pack_note = null, packed_at = now(), packed_by = me.id, packed_auto = false where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '📦 Հավաքված է');
  end if;
  perform score_action('packed', o.id::text, o.firm_id);
  perform set_config('app.pack', 'off', true);
  return coalesce((select pack_state from orders where id = o.id), 'packed');
end $$;

create or replace function review_pack(p_order uuid, p_accept boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare o orders := (select o from orders o where o.id = p_order); me employees := my_employee(); ch text;
begin
  if o.id is null or me.id is null or me.firm_id <> o.firm_id or not (o.manager_id = me.id or me.role = 'admin') then raise exception 'Միայն պատվերի մենեջերը'; end if;
  if o.pack_state is distinct from 'review' then raise exception 'Պատվերը ստուգման չի սպասում'; end if;
  ch := order_changes_text(o.id);
  perform set_config('app.pack', 'on', true);
  if p_accept then
    update orders set pack_state = null, packed_at = now(), packed_auto = false where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '✓ Մենեջերը ընդունեց պահեստի փոփոխությունը');
    perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id),
      '✏️ ' || (select name from firms where id = o.firm_id) || ' · № ' || o.order_no, 'Ձեր պատվերում փոփոխվել է. ' || coalesce(ch, ''), jsonb_build_object('orderId', o.id));
  else
    if coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
    update orders set pack_state = 'returned', pack_note = trim(p_note) where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '↩ Մենեջերը վերադարձրեց պահեստ. ' || trim(p_note));
    perform push_to_users(array(select user_id from employees where (id = o.assignee_id or id = any(o.recipients) or id = o.packed_by) and user_id is not null),
      '↩ Մենեջերից · № ' || o.order_no, trim(p_note), jsonb_build_object('orderId', o.id));
  end if;
  perform set_config('app.pack', 'off', true);
end $$;
