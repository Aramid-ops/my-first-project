-- §82 review-ի ուղղումներ. պահեստապետի անդամությունը՝ նշված (հեռացնելիս ջնջվում է միայն այն),
-- մեկ ծանուցում, տեղափոխումը՝ միայն ↺ (ստուգելով, որ ստացող պահեստում դեռ կա), ապրանքը՝ մնացորդից

alter table shop_members add column if not exists by_chief boolean not null default false;

create or replace function _chief_sync() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_table_name = 'shops' then
    if new.is_warehouse and new.business_id is not null and new.archived_at is null then
      insert into shop_members (shop_id, user_id, by_chief)
        select new.id, user_id, true from business_staff where business_id = new.business_id and role = 'storekeeper' and user_id is not null and archived_at is null
        on conflict do nothing;
    end if;
    return null;
  end if;
  if tg_op in ('UPDATE', 'DELETE') and old.role = 'storekeeper' and old.user_id is not null then
    delete from shop_members m using shops s
      where s.id = m.shop_id and s.business_id = old.business_id and m.user_id = old.user_id and m.by_chief;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.role = 'storekeeper' and new.user_id is not null and new.archived_at is null then
    insert into shop_members (shop_id, user_id, by_chief)
      select id, new.user_id, true from shops where business_id = new.business_id and is_warehouse and archived_at is null
      on conflict do nothing;
  end if;
  return null;
end $$;
revoke execute on function _chief_sync() from public, anon, authenticated;
-- 0095-ում ավելացվածները (աշխատող կամ տեր չեն)
update shop_members m set by_chief = true from shops s, business_staff b
  where s.id = m.shop_id and s.is_warehouse and b.business_id = s.business_id and b.role = 'storekeeper' and b.user_id = m.user_id and b.archived_at is null
    and m.user_id <> (select owner from businesses where id = s.business_id)
    and not exists (select 1 from business_staff w where w.business_id = s.business_id and w.role = 'worker' and w.place_id = s.id and w.user_id = m.user_id and w.archived_at is null);

-- պահեստապետը՝ միայն p_chief-ով (մեկ անգամ), ոչ թե որպես անդամ
create or replace function _notify_warehouse(p_business uuid, p_wh uuid, p_title text, p_body text, p_chief boolean) returns void
language sql security definer set search_path = public as $$
  select push_to_users(array(select user_id from shop_members where shop_id = p_wh and not by_chief
      union select user_id from business_staff where p_chief and business_id = p_business and role = 'storekeeper' and user_id is not null and archived_at is null),
    p_title, p_body, jsonb_build_object('shopId', p_wh))
$$;
revoke execute on function _notify_warehouse(uuid, uuid, text, text, boolean) from public, anon, authenticated;

-- ✎՝ տեղափոխումը չի ուղղվում (միայն ↺ և նորից)
create or replace function edit_place_move(p_id bigint, p_qty numeric, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare m place_moves := _move_editable(p_id);
begin
  if m.kind = 'transfer_out' then raise exception 'Տեղափոխումը ուղղելու համար՝ ↺ չեղարկեք և տեղափոխեք նորից'; end if;
  if coalesce(p_qty, 0) <= 0 then raise exception 'Քանակը պետք է լինի 0-ից մեծ'; end if;
  if m.kind <> 'manual_in' and coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  update place_moves set qty = case when m.kind = 'manual_in' then p_qty else -p_qty end,
    note = nullif(trim(p_note), '') where id = p_id;
end $$;

create or replace function undo_place_move(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare m place_moves; t place_moves;
begin
  select * into m from place_moves where id = p_id;
  if m.kind = 'return_out' then
    if not can_use_place(m.place_id) then raise exception 'Չեք կարող'; end if;
    delete from place_moves where id = m.ref and kind = 'return_in' and status = 'pending';
    if not found then raise exception 'Պահեստն արդեն ընդունել է վերադարձը'; end if;
    delete from place_moves where id = p_id;
  else
    m := _move_editable(p_id);
    if m.kind = 'transfer_out' then
      select * into t from place_moves where id = m.ref and kind = 'transfer_in';
      if t.qty > coalesce((select qty from place_balance(t.place_id) x where x.key = item_key(t.product_id, t.name)), 0) then
        raise exception 'Ստացող պահեստն արդեն տվել է այս ապրանքից. չեղարկել չի կարելի';
      end if;
      delete from place_moves where id = t.id;
    end if;
    delete from place_moves where id = p_id;
  end if;
end $$;

-- ապրանքը (անուն, միավոր)՝ աղբյուր պահեստի մնացորդից, ոչ թե հավելվածից
create or replace function transfer_stock(p_from uuid, p_to uuid, p_items jsonb, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare b uuid; e jsonb; tin bigint; x record;
begin
  select business_id into b from shops where id = p_from and is_warehouse and archived_at is null;
  if b is null or not is_wh_chief(b) or p_from = p_to
     or not exists (select 1 from shops where id = p_to and business_id = b and is_warehouse and archived_at is null) then raise exception 'Չեք կարող'; end if;
  if not exists (select 1 from jsonb_array_elements(coalesce(p_items, '[]')) i where (i->>'qty')::numeric > 0) then raise exception 'Ընտրեք ապրանքներ'; end if;
  for e in select * from jsonb_array_elements(p_items) where (value->>'qty')::numeric > 0 loop
    select * into x from place_balance(p_from) pb where pb.key = e->>'key';
    if x.key is null or (e->>'qty')::numeric > x.qty then raise exception '«%»՝ պահեստում այդքան չկա', coalesce(x.name, e->>'name'); end if;
    insert into place_moves (place_id, product_id, name, unit, qty, kind, note, price)
      values (p_to, x.product_id, x.name, x.unit, (e->>'qty')::numeric, 'transfer_in', coalesce(nullif(trim(p_note), ''), (select name from shops where id = p_from)), x.price)
      returning id into tin;
    insert into place_moves (place_id, product_id, name, unit, qty, kind, note, ref, price)
      values (p_from, x.product_id, x.name, x.unit, -(e->>'qty')::numeric, 'transfer_out', coalesce(nullif(trim(p_note), ''), (select name from shops where id = p_to)), tin, x.price);
  end loop;
end $$;

create or replace function move_internal_order(p_id uuid, p_warehouse uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o internal_orders;
begin
  select * into o from internal_orders where id = p_id and status = 'sent';
  if o.id is null or not is_wh_chief(o.business_id) or p_warehouse = o.warehouse_id
     or not exists (select 1 from shops where id = p_warehouse and business_id = o.business_id and is_warehouse and archived_at is null) then raise exception 'Չեք կարող'; end if;
  update internal_orders set warehouse_id = p_warehouse where id = p_id;
  perform _notify_warehouse(o.business_id, p_warehouse, '↪️ ' || (select name from shops where id = o.shop_id), 'Պատվերը փոխանցվեց ձեզ', false);
  perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id), '↪️ Պատվերը կտա «' || (select name from shops where id = p_warehouse) || '»', '',
    jsonb_build_object('shopId', o.shop_id));
end $$;
