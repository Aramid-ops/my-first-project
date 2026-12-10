-- SPEC §117. Պահեստը ամենուր նույնն է. մատակարարի պահեստին՝ «📋 Իմ ապրանքները» (N օր մուտք չի եղել → կարմիր) և շարժի «↺ Չեղարկել» 48 ժամում
create table if not exists firm_items (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (firm_id, name)
);
alter table firm_items enable row level security;
-- ֆիրմայի աշխատողները տեսնում են, «📦 Պահեստ» իրավունքով՝ ավելացնում / հանում
create policy firm_items_read on firm_items for select to authenticated using (firm_id = (select (my_employee()).firm_id));
create policy firm_items_add on firm_items for insert to authenticated with check (firm_id = (select (my_employee()).firm_id) and (select has_perm('stock', firm_id)));
create policy firm_items_del on firm_items for delete to authenticated using (firm_id = (select (my_employee()).firm_id) and (select has_perm('stock', firm_id)));
grant select, insert, delete on firm_items to authenticated;

alter table firms add column if not exists stale_days smallint not null default 20 check (stale_days between 1 and 365);

create or replace function set_firm_stale_days(p_days int) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or not has_perm('stock', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  update firms set stale_days = p_days where id = me.firm_id;
end $$;

-- ձեռքով մուտք / դուրսգրում՝ ↺ 48 ժամում (հակառակ շարժով, ինչպես խանութի պահեստում)
create or replace function undo_stock_move(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); m stock_moves := (select m from stock_moves m where m.id = p_id);
begin
  if m.id is null or me.id is null or m.firm_id <> me.firm_id or not has_perm('stock', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if m.kind not in ('in', 'writeoff') or m.undone_at is not null then raise exception 'Այս շարժը չեղարկել չի կարելի'; end if;
  if m.created_at < now() - interval '48 hours' then raise exception '48 ժամն անցել է. ուղղեք «📝 Փաստացի մնացորդ»-ով'; end if;
  insert into stock_moves (firm_id, product_id, qty, kind, note, employee_id) values (m.firm_id, m.product_id, -m.qty, 'adjust', '↺ Չեղարկում', me.id);
  update stock_moves set undone_at = now() where id = p_id;
end $$;
revoke execute on function set_firm_stale_days(int), undo_stock_move(uuid) from public, anon;
grant execute on function set_firm_stale_days(int), undo_stock_move(uuid) to authenticated;
