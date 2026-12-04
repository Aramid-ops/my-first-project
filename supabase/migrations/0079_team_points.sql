-- §71. Դիրք թիմում. ամեն իրական գործողություն → անողի անձնական դիրքը + ֆիրմայի ընդհանուր դիրքը։
-- ⏱ ինքնաբերաբար նշումները միավոր չեն տալիս (auth.uid() չկա)։ Մեկ գործողություն՝ մեկ անգամ (ref)։
-- Ֆիրմայի դիրքը = վաստակած (մնում է ընդմիշտ) + ներկայիս աշխատողների բերածը (գնում է նրանց հետ, 1 տարուց հետո ամրագրվում է)։
-- Ներքին աշխատողը (staff) նույնպես ունի անձնական դիրք։

-- 1. Նոր թվեր (ադմինը փոխում է ⚙️ Միավորներ-ում), staff-ի վահանի ցանկ
update platform_settings set value = '{"accept_order":2,"packed":3,"invoice":2,"payment_confirm":2,"stock_count":10,"driver_delivered":5,"crew_done":3,"return_received":3,"shop_received":2}'::jsonb || value
  where key = 'points';
update platform_settings set value = '{"staff":["phone"]}'::jsonb || value where key = 'shield';

create or replace function admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if p_key not in ('points', 'levels', 'shield', 'heart') then raise exception 'Անհայտ կարգավորում'; end if;
  if p_key = 'levels' and jsonb_typeof(p_value) <> 'array' then raise exception 'Դիրքերը՝ թվերի ցանկ'; end if;
  if p_key <> 'levels' and jsonb_typeof(p_value) <> 'object' then raise exception 'Սխալ ձևաչափ'; end if;
  update platform_settings set value = p_value, updated_at = now() where key = p_key;
end $$;

-- 2. Գործողության միավոր. անողը՝ ընթացիկ օգտատերը, պետք է լինի այդ ֆիրմայի ակտիվ աշխատող
create or replace function score_action(p_reason text, p_ref text, p_firm uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid();
begin
  if u is null or p_firm is null then return; end if;
  if not exists (select 1 from employees where user_id = u and firm_id = p_firm and active) then return; end if;
  perform add_points('user', u, p_reason, p_ref, setting_int('points', p_reason), p_firm);
end $$;
revoke all on function score_action(text, text, uuid) from public, anon, authenticated;

-- «Ընդունել», 🧾 ֆակտուրա, վարորդի «Առաքված»
create or replace function orders_actions_score() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'sent' and new.status in ('accepted', 'preparing') then
    perform score_action('accept_order', new.id::text, new.firm_id);
  end if;
  if coalesce(new.invoice_number, '') <> '' and new.invoice_number is distinct from old.invoice_number then
    perform score_action('invoice', new.id::text, new.firm_id);
  end if;
  if new.status = 'delivered' and old.status is distinct from 'delivered'
     and exists (select 1 from employees where id = new.driver_id and user_id = auth.uid()) then
    perform score_action('driver_delivered', new.id::text, new.firm_id);
  end if;
  return null;
end $$;
revoke all on function orders_actions_score() from public, anon, authenticated;
drop trigger if exists orders_actions_score on orders;
create trigger orders_actions_score after update on orders for each row execute function orders_actions_score();

-- 💳 վճարման հաստատում
create or replace function payments_action_score() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.confirmed_at is not null and old.confirmed_at is null then
    perform score_action('payment_confirm', new.id::text, new.firm_id);
  end if;
  return null;
end $$;
revoke all on function payments_action_score() from public, anon, authenticated;
drop trigger if exists payments_action_score on payments;
create trigger payments_action_score after update of confirmed_at on payments for each row execute function payments_action_score();

-- 📋 գույքագրում
create or replace function inventory_action_score() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'sent' and old.status is distinct from 'sent' then
    perform score_action('stock_count', new.id::text, new.firm_id);
  end if;
  return null;
end $$;
revoke all on function inventory_action_score() from public, anon, authenticated;
drop trigger if exists inventory_action_score on inventory_counts;
create trigger inventory_action_score after update of status on inventory_counts for each row execute function inventory_action_score();

-- ↩️ վերադարձի ընդունում պահեստում
create or replace function returns_action_score() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.wh_status = 'done' and old.wh_status is distinct from 'done' then
    perform score_action('return_received', new.id::text, (select firm_id from orders where id = new.order_id));
  end if;
  return null;
end $$;
revoke all on function returns_action_score() from public, anon, authenticated;
drop trigger if exists returns_action_score on order_issues;
create trigger returns_action_score after update of wh_status on order_issues for each row execute function returns_action_score();

-- 📦, ✓ Իմ մասը, 📥 Ստացա (խանութ)
create or replace function mark_packed(p_order uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; me employees := my_employee();
begin
  select * into o from orders where id = p_order;
  if o.id is null or me.id is null or o.firm_id <> me.firm_id or me.role not in ('admin', 'manager', 'staff') then
    raise exception 'Թույլատրված չէ';
  end if;
  if o.status not in ('accepted', 'preparing') then raise exception 'Պատվերն արդեն ճանապարհին է կամ ավարտված'; end if;
  update orders set packed_at = case when p_on then now() end, packed_by = case when p_on then me.id end, packed_auto = false
    where id = p_order;
  insert into order_events (order_id, actor_name, text) values (p_order, '', case when p_on then '📦 Հավաքված է' else '📦 Հավաքվածը հանվեց' end);
  if p_on then perform score_action('packed', p_order::text, o.firm_id); end if;
end;
$$;

create or replace function crew_mark_done(p_order uuid, p_on boolean default true) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; me employees := my_employee();
begin
  select * into o from orders where id = p_order;
  if o.id is null or me.id is null or not (me.id = any(o.crew) or me.id = o.driver_id) then
    raise exception 'Թույլատրված չէ';
  end if;
  update orders set crew_done = case when p_on then array(select distinct x from unnest(crew_done || me.id) x)
                                     else array_remove(crew_done, me.id) end
    where id = p_order;
  if p_on then perform score_action('crew_done', p_order::text, o.firm_id); end if;
end;
$$;

create or replace function shop_mark_received(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order;
  if o.id is null or not is_shop_member(o.shop_id) then raise exception 'Թույլատրված չէ'; end if;
  if o.status not in ('accepted', 'preparing', 'on_the_way') then raise exception 'Պատվերը դեռ ընդունված չէ կամ արդեն ավարտված է'; end if;
  update orders set status = 'delivered' where id = p_order;
  insert into order_events (order_id, actor_name, text) values (p_order, '', '📥 Ստացա');
  perform add_points('shop', o.shop_id, 'shop_received', p_order::text, setting_int('points', 'shop_received'));
end;
$$;

-- 3. Բերած դիրք. աշխատանքի ընդունվելիս՝ անձնական դիրքի աճը (սկզբնականից վեր)
alter table employees add column if not exists brought_points int not null default 0;
alter table employees add column if not exists brought_at timestamptz;
alter table employees add column if not exists brought_fixed boolean not null default false;

create or replace function employees_brought() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and (tg_op = 'INSERT' or old.user_id is distinct from new.user_id) then
    new.brought_points := greatest(0, coalesce((select points from scores where kind = 'user' and id = new.user_id), setting_int('points', 'start')) - setting_int('points', 'start'));
    new.brought_at := now();
    new.brought_fixed := false;
  end if;
  return new;
end $$;
revoke all on function employees_brought() from public, anon, authenticated;
drop trigger if exists employees_brought on employees;
create trigger employees_brought before insert or update of user_id on employees for each row execute function employees_brought();

-- Ներկայիս աշխատողների դեռ չամրագրված բերածը
create or replace function firm_brought(p_firm uuid) returns int
language sql stable security definer set search_path = public as $$
  select coalesce(sum(brought_points), 0)::int from employees
  where firm_id = p_firm and active and user_id is not null and not brought_fixed
$$;
revoke all on function firm_brought(uuid) from public, anon, authenticated;

-- 1 տարի աշխատելուց հետո բերածը ամրագրվում է ֆիրմային (cron, օրը մեկ)
create or replace function fix_brought_points() returns void
language plpgsql security definer set search_path = public as $$
declare e record;
begin
  for e in select id, firm_id, brought_points from employees
           where active and not brought_fixed and brought_points > 0 and brought_at <= now() - interval '1 year' loop
    perform add_points('firm', e.firm_id, 'brought', e.id::text, e.brought_points);
    update employees set brought_fixed = true where id = e.id;
  end loop;
end $$;
revoke all on function fix_brought_points() from public, anon, authenticated;

-- 4. Ներքին աշխատողը նույնպես ունի դիրք
create or replace function user_score_role(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from employees where user_id = u and active and not pending and role = 'manager') then 'manager'
    when exists (select 1 from employees where user_id = u and active and role = 'driver') or exists (select 1 from driver_profiles where user_id = u) then 'driver'
    when exists (select 1 from freelancers where user_id = u) then 'accountant'
    when exists (select 1 from employees where user_id = u and active and not pending and role = 'staff') then 'staff'
  end
$$;

-- 5. Ֆիրմայի քարտը և նշանները՝ բերածով
create or replace function score_card(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it record; s scores; nxt int; br int := 0; total int;
begin
  if not can_see_score(p_kind, p_id) then raise exception 'Հասանելի չէ'; end if;
  if p_kind = 'user' and user_score_role(p_id) is null then return null; end if;
  for it in select * from shield_items(p_kind, p_id) where done loop
    perform add_points(p_kind, p_id, 'shield', it.item, setting_int('points', 'shield_item'));
  end loop;
  insert into scores (kind, id, points) values (p_kind, p_id, setting_int('points', 'start')) on conflict do nothing;
  select * into s from scores where kind = p_kind and id = p_id;
  if p_kind = 'firm' then br := firm_brought(p_id); end if;
  total := s.points + br;
  select min(t::int) into nxt from platform_settings x, jsonb_array_elements_text(x.value) t where x.key = 'levels' and t::int > total;
  return jsonb_build_object(
    'points', total, 'brought', br, 'level', level_of(total), 'next', nxt, 'up', s.up, 'down', s.down,
    'shield', has_shield(p_kind, p_id), 'override', s.shield_override,
    'role', case when p_kind = 'user' then user_score_role(p_id) else p_kind end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('item', item, 'done', done)) from shield_items(p_kind, p_id)), '[]'));
end $$;

create or replace function public_badges(p_kind text, p_ids uuid[])
returns table (id uuid, level int, up int, down int, shield boolean, heart boolean)
language sql stable security definer set search_path = public as $$
  select x.id, level_of(coalesce(s.points, setting_int('points', 'start')) + case when p_kind = 'firm' then firm_brought(x.id) else 0 end),
    coalesce(s.up, 0), coalesce(s.down, 0),
    has_shield(p_kind, x.id),
    p_kind = 'firm' and exists (select 1 from health_certs c where c.firm_id = x.id and c.status = 'approved' and c.valid_until >= current_date)
  from unnest(p_ids[1:200]) as x(id)
  left join scores s on s.kind = p_kind and s.id = x.id
  where p_kind in ('shop', 'firm', 'user') and (p_kind <> 'user' or user_score_role(x.id) is not null)
$$;
