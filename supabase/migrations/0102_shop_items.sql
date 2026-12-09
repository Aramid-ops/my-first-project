-- §102. 📋 Խանութի «Իմ ապրանքները». ինքն ավելացրած անունները (պատվիրածները՝ պատվերներից) և «կարմիր՝ N օր չպատվիրելու դեպքում»
create table if not exists shop_items (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references shops (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  created_at timestamptz not null default now(),
  unique (shop_id, name)
);
alter table shop_items enable row level security;
-- միայն այդ խանութի մարդիկ
create policy shop_items_read on shop_items for select to authenticated using (is_shop_member(shop_id));
create policy shop_items_add on shop_items for insert to authenticated with check (is_shop_member(shop_id));
create policy shop_items_del on shop_items for delete to authenticated using (is_shop_member(shop_id));
grant select, insert, delete on shop_items to authenticated;

alter table shops add column if not exists stale_days smallint not null default 20 check (stale_days between 1 and 365);
grant update (stale_days) on shops to authenticated;
