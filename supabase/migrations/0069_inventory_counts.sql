-- SPEC §66 (քայլ 5բ). 📋 Գույքագրում ըստ պահանջի և 📊 պահեստի շարժ։
-- Ղեկավարը (առանց ղեկավարի՝ մենեջերը) պահանջում է → «📦 Պահեստ» իրավունքով աշխատողները ստանում են push և առաջադրանք →
-- լրացնում են, երբ հարմար է (տեսնում են միայն ապրանքը և իրական քանակը) → «📤 Ուղարկել».
-- այդ պահին պահվում է հաշվով մնացորդը, մնացորդը ուղղվում է իրականին (adjust), պահանջողը, ղեկավարը և հաշվապահը տեսնում են տարբերությունը։

create table if not exists inventory_counts (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms (id) on delete cascade,
  requested_by uuid references employees (id) on delete set null,
  note text check (length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'sent', 'cancelled')),
  sent_by uuid references employees (id) on delete set null,
  sent_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists inventory_counts_firm_idx on inventory_counts (firm_id, created_at desc);
create index if not exists inventory_counts_requested_by_idx on inventory_counts (requested_by);
create index if not exists inventory_counts_sent_by_idx on inventory_counts (sent_by);
-- Մեկ ֆիրմայում՝ միայն մեկ բաց գույքագրում
create unique index if not exists inventory_counts_one_open on inventory_counts (firm_id) where status = 'open';

create table if not exists inventory_items (
  count_id uuid not null references inventory_counts (id) on delete cascade,
  product_id uuid not null references products (id) on delete cascade,
  actual numeric(12, 3) not null check (actual >= 0),
  expected numeric(12, 3),          -- հաշվով մնացորդը՝ ուղարկելու պահին (մինչ այդ՝ null, որ լրացնողը չտեսնի)
  primary key (count_id, product_id)
);
create index if not exists inventory_items_product_idx on inventory_items (product_id);

-- Պահանջել կարող է ղեկավարը, իսկ ղեկավար չունեցող ֆիրմայում՝ մենեջերը
create or replace function can_request_count(e employees) returns boolean
language sql stable security definer set search_path = public as $$
  select e.id is not null and (e.role = 'admin' or (e.role = 'manager' and not firm_has_admin(e.firm_id)))
$$;
revoke execute on function can_request_count(employees) from public, anon;
grant execute on function can_request_count(employees) to authenticated;

alter table inventory_counts enable row level security;
alter table inventory_items enable row level security;
drop policy if exists inventory_counts_read on inventory_counts;
create policy inventory_counts_read on inventory_counts for select to authenticated using (firm_id = (select (my_employee()).firm_id));
drop policy if exists inventory_items_read on inventory_items;
create policy inventory_items_read on inventory_items for select to authenticated
  using (exists (select 1 from inventory_counts c where c.id = count_id and c.firm_id = (select (my_employee()).firm_id)
    -- արդյունքը (հաշվով մնացորդը) տեսնում են պահանջողը, ղեկավարը և հաշվապահը; բացը՝ լրացնողները
    and (c.status = 'open' or c.requested_by = (select (my_employee()).id) or (select can_request_count(my_employee()))
         or (select has_perm('payments_confirm', c.firm_id)))));
grant select on inventory_counts, inventory_items to authenticated;   -- գրում՝ միայն ֆունկցիաներով

create or replace function request_stock_count(p_note text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); cid uuid;
begin
  if not can_request_count(me) then raise exception 'Պահանջել կարող է միայն ղեկավարը'; end if;
  if exists (select 1 from inventory_counts where firm_id = me.firm_id and status = 'open') then
    raise exception 'Արդեն կա չավարտված գույքագրում';
  end if;
  insert into inventory_counts (firm_id, requested_by, note) values (me.firm_id, me.id, nullif(btrim(p_note), '')) returning id into cid;
  perform push_to_users(
    array(select e.user_id from employees e where e.firm_id = me.firm_id and e.active and e.user_id is not null
            and e.id <> me.id and emp_has_perm(e.id, 'stock')),
    '📋 Գույքագրում', 'Ղեկավարը խնդրում է հաշվել պահեստը, երբ հարմար լինի' || coalesce(' · ' || nullif(btrim(p_note), ''), ''),
    jsonb_build_object('url', '/firm/count'));
  return cid;
end $$;

-- Լրացնել մեկ ապրանք (p_actual = null՝ ջնջել)
create or replace function save_count_item(p_count uuid, p_product uuid, p_actual numeric) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or not has_perm('stock', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if not exists (select 1 from inventory_counts where id = p_count and firm_id = me.firm_id and status = 'open') then raise exception 'Գույքագրումը փակ է'; end if;
  if not exists (select 1 from products where id = p_product and firm_id = me.firm_id) then raise exception 'Ապրանքը չի գտնվել'; end if;
  if p_actual is null then
    delete from inventory_items where count_id = p_count and product_id = p_product;
  elsif p_actual < 0 then
    raise exception 'Քանակը չի կարող լինել բացասական';
  else
    insert into inventory_items (count_id, product_id, actual) values (p_count, p_product, p_actual)
      on conflict (count_id, product_id) do update set actual = excluded.actual;
  end if;
end $$;

-- Ուղարկել. պահում է հաշվով մնացորդը, ուղղում է պահեստը, ծանուցում է
create or replace function send_stock_count(p_count uuid) returns int
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); c inventory_counts; r record; diffs int := 0;
begin
  if me.id is null or not has_perm('stock', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  select * into c from inventory_counts where id = p_count and firm_id = me.firm_id and status = 'open' for update;
  if c.id is null then raise exception 'Գույքագրումը փակ է'; end if;
  if not exists (select 1 from inventory_items where count_id = p_count) then raise exception 'Լրացրեք գոնե մեկ ապրանք'; end if;
  for r in select i.product_id, i.actual, coalesce((select sum(m.qty) from stock_moves m where m.product_id = i.product_id), 0) as cur
           from inventory_items i where i.count_id = p_count loop
    update inventory_items set expected = r.cur where count_id = p_count and product_id = r.product_id;
    if r.actual <> r.cur then
      diffs := diffs + 1;
      insert into stock_moves (firm_id, product_id, qty, kind, note, employee_id)
        values (me.firm_id, r.product_id, r.actual - r.cur, 'adjust', 'Գույքագրում', me.id);
    end if;
  end loop;
  update inventory_counts set status = 'sent', sent_by = me.id, sent_at = now() where id = p_count;
  perform push_to_users(
    array(select distinct e.user_id from employees e where e.firm_id = me.firm_id and e.active and e.user_id is not null and e.id <> me.id
            and (e.id = c.requested_by or e.role = 'admin' or emp_has_perm(e.id, 'payments_confirm'))),
    '📋 Գույքագրումը պատրաստ է', me.name || ' · ' || case when diffs = 0 then 'տարբերություն չկա' else diffs || ' ապրանքում տարբերություն կա' end,
    jsonb_build_object('url', '/firm/count'));
  return diffs;
end $$;

create or replace function cancel_stock_count(p_count uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if not can_request_count(me) then raise exception 'Չեղարկել կարող է միայն ղեկավարը'; end if;
  update inventory_counts set status = 'cancelled' where id = p_count and firm_id = me.firm_id and status = 'open';
  if not found then raise exception 'Գույքագրումը չի գտնվել'; end if;
end $$;

-- 📊 Պահեստի շարժը ժամանակահատվածում. սկիզբ, մուտք, առաքում, դուրսգրում, գույքագրում, վերջ
create or replace function stock_movement(p_from date, p_to date)
returns table (product_id uuid, name text, unit text, start_qty numeric, in_qty numeric, out_qty numeric, writeoff_qty numeric, adjust_qty numeric, end_qty numeric)
language plpgsql stable security definer set search_path = public as $$
declare me employees := my_employee();
  t0 timestamptz := (p_from::timestamp at time zone 'Asia/Yerevan');
  t1 timestamptz := ((p_to + 1)::timestamp at time zone 'Asia/Yerevan');
begin
  if me.id is null or not (has_perm('stock', me.firm_id) or has_perm('payments_view', me.firm_id) or can_request_count(me)) then
    raise exception 'Թույլտվություն չունեք';
  end if;
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Ժամանակահատվածը՝ մինչև 400 օր'; end if;
  return query
  select p.id, p.name, p.unit::text,
    coalesce(sum(m.qty) filter (where m.created_at < t0), 0),
    coalesce(sum(m.qty) filter (where m.created_at >= t0 and m.created_at < t1 and m.kind = 'in'), 0),
    coalesce(-sum(m.qty) filter (where m.created_at >= t0 and m.created_at < t1 and m.kind = 'out'), 0),
    coalesce(-sum(m.qty) filter (where m.created_at >= t0 and m.created_at < t1 and m.kind = 'writeoff'), 0),
    coalesce(sum(m.qty) filter (where m.created_at >= t0 and m.created_at < t1 and m.kind = 'adjust'), 0),
    coalesce(sum(m.qty) filter (where m.created_at < t1), 0)
  from products p join stock_moves m on m.product_id = p.id
  where p.firm_id = me.firm_id
  group by p.id, p.name, p.unit
  order by p.name;
end $$;

revoke execute on function request_stock_count(text), save_count_item(uuid, uuid, numeric), send_stock_count(uuid),
  cancel_stock_count(uuid), stock_movement(date, date) from public, anon;
grant execute on function request_stock_count(text), save_count_item(uuid, uuid, numeric), send_stock_count(uuid),
  cancel_stock_count(uuid), stock_movement(date, date) to authenticated;
