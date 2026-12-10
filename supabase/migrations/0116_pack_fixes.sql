-- SPEC §115 ուղղումներ (code-review). պահեստի փոփոխությունը չի շրջանցում մենեջերին; հաշվապահը՝ առանց «📦 Հավաքված է»-ի
-- 1) staff՝ հավաքելուց հետո (կամ մենեջերին սպասելիս) քանակ / գին չի փոխում
create or replace function order_items_pack_lock() returns trigger
language plpgsql security definer set search_path = public as $$
declare o orders := (select o from orders o where o.id = new.order_id);
begin
  if (select (my_employee()).role) = 'staff' and (o.packed_at is not null or o.pack_state = 'review')
     and (new.sent_qty is distinct from old.sent_qty or new.final_price is distinct from old.final_price) then
    raise exception 'Պատվերն արդեն հավաքված է. փոփոխությունը՝ մենեջերի միջոցով';
  end if;
  return new;
end $$;
drop trigger if exists order_items_pack_lock on order_items;
create trigger order_items_pack_lock before update on order_items for each row execute function order_items_pack_lock();

-- 2) staff՝ փոփոխված, չհավաքված պատվերը չի փոխանցում (նախ «✓ Հավաքված է» → մենեջեր)
create or replace function orders_forward_pack_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.assignee_id is distinct from old.assignee_id and (select (my_employee()).role) = 'staff'
     and new.packed_at is null and order_changes_text(new.id) is not null then
    raise exception 'Քանակը փոխված է. նախ սեղմեք «✓ Հավաքված է», որ մենեջերը հաստատի';
  end if;
  return new;
end $$;
drop trigger if exists orders_forward_pack_check on orders;
create trigger orders_forward_pack_check before update of assignee_id on orders for each row execute function orders_forward_pack_check();

-- 3) հաշվապահը չի նշում «📦 Հավաքված է»
do $$ declare d text; begin
  d := pg_get_functiondef('pack_order(uuid)'::regprocedure);
  if position('then raise exception ''Պատվերը ձեզ փոխանցված չէ''; end if;' in d) = 0 then raise exception 'pack_order: patch target not found'; end if;
  d := replace(d, 'then raise exception ''Պատվերը ձեզ փոխանցված չէ''; end if;',
    'then raise exception ''Պատվերը ձեզ փոխանցված չէ''; end if;
  if me.role = ''staff'' and coalesce(me.department, '''') ~* ''հաշվ|ֆինանս'' then raise exception ''Հավաքում է պահեստը''; end if;');
  execute d;
end $$;
revoke execute on function order_items_pack_lock(), orders_forward_pack_check() from public, anon, authenticated;
