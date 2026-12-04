-- §70. Պատվերի հոսքը թիմում. 📦 Հավաքված → 🧾 Ֆակտուրա → 🚚 առաքման խումբ (վարորդ / առաքիչ / բանվոր)
-- Ոչինչ չի կանգնում. չնշված 📦-ը ինքն է անցնում (գծի վերջնաժամին, առաքման նախորդ օրը) կամ վարորդի «Մեկնեցի»-ով։
-- Ավարտը՝ առաջին «Առաքված»-ով (վարորդ, մենեջեր) կամ խանութի «📥 Ստացա»-ով։
-- Առաքման խմբի պաշտոնը՝ employees.department (role = 'driver'). null/«Վարորդ», «Առաքիչ», «Բանվոր»։

alter table orders add column if not exists packed_at timestamptz;
alter table orders add column if not exists packed_by uuid references employees(id) on delete set null;
alter table orders add column if not exists packed_auto boolean not null default false;
alter table orders add column if not exists invoiced_at timestamptz;
alter table orders add column if not exists crew uuid[] not null default '{}';
alter table orders add column if not exists crew_done uuid[] not null default '{}';
create index if not exists orders_crew on orders using gin (crew);

-- Գծի առաքման խումբը (գլխավոր վարորդը՝ lines.driver_id)
create table if not exists line_crew (
  line_id uuid not null references lines(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  primary key (line_id, employee_id)
);
create index if not exists line_crew_employee on line_crew (employee_id);
alter table line_crew enable row level security;
create policy line_crew_read on line_crew for select to authenticated
  using (exists (select 1 from lines l where l.id = line_id and l.firm_id = (select (my_employee()).firm_id)));
revoke insert, update, delete on line_crew from authenticated, anon;
grant select on line_crew to authenticated;

-- Խմբի անդամները տեսնում են իրենց պատվերները
drop policy if exists orders_read on orders;
create policy orders_read on orders for select to authenticated using (
  is_shop_member(shop_id)
  or (firm_id = (my_employee()).firm_id and (
        (my_employee()).role in ('admin', 'staff')
        or manager_id = (my_employee()).id
        or driver_id = (my_employee()).id
        or (my_employee()).id = any(crew)))
);

create or replace function set_line_crew(p_line uuid, p_employee uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare l lines;
begin
  select * into l from lines where id = p_line;
  if l.id is null or l.firm_id is distinct from (my_employee()).firm_id
     or not (is_firm_admin(l.firm_id) or has_perm('lines', l.firm_id)) then
    raise exception 'Թույլատրված չէ';
  end if;
  if not exists (select 1 from employees where id = p_employee and firm_id = l.firm_id and role = 'driver') then
    raise exception 'Առաքման խմբի անդամը չի գտնվել';
  end if;
  if p_on then insert into line_crew values (p_line, p_employee) on conflict do nothing;
  else delete from line_crew where line_id = p_line and employee_id = p_employee;
  end if;
end;
$$;
revoke all on function set_line_crew(uuid, uuid, boolean) from public, anon;
grant execute on function set_line_crew(uuid, uuid, boolean) to authenticated;

-- «Ընդունել». ներքին աշխատողներին (§69) + գծի առաքման խմբին
create or replace function orders_route_accepted() returns trigger
language plpgsql security definer set search_path = public as $$
declare r uuid[]; ln lines; c uuid[];
begin
  if new.status = 'accepted' and old.status = 'sent' then
    r := order_recipients_for(new.firm_id, new.manager_id);
    if cardinality(r) > 0 then
      new.status := 'preparing';
      new.recipients := r;
    end if;
    select l.* into ln from shop_firm_links k join lines l on l.id = k.line_id
      where k.shop_id = new.shop_id and k.firm_id = new.firm_id;
    if ln.id is not null then
      c := array(select x from (select ln.driver_id x union select employee_id from line_crew where line_id = ln.id) t
                 join employees e on e.id = t.x and e.active where x is not null);
      if cardinality(c) > 0 then
        new.status := 'preparing';
        new.crew := c;
        if new.driver_id is null and ln.driver_id = any(c) then new.driver_id := ln.driver_id; end if;
      end if;
    end if;
  end if;
  -- «Մեկնեցի» առանց 📦-ի → 📦 ինքնաբերաբար
  if new.status = 'on_the_way' and old.status is distinct from 'on_the_way' and new.packed_at is null then
    new.packed_at := now();
    new.packed_auto := true;
  end if;
  return new;
end;
$$;

-- Ֆակտուրայի ժամը
create or replace function orders_invoiced_at() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.invoice_number is not null and new.invoice_number <> '' and old.invoice_number is distinct from new.invoice_number then
    new.invoiced_at := now();
  elsif coalesce(new.invoice_number, '') = '' then
    new.invoiced_at := null;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_invoiced_at on orders;
create trigger orders_invoiced_at before update of invoice_number on orders
  for each row execute function orders_invoiced_at();

-- Push. ստացողներին (§69), խմբին, հաշվապահությանը՝ 📦-ից հետո
create or replace function orders_recipients_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  payload jsonb := jsonb_build_object('orderId', new.id);
  shop_name text := (select name from shops where id = new.shop_id);
begin
  if cardinality(new.recipients) > 0 and new.recipients is distinct from old.recipients then
    perform push_to_users(array(select user_id from employees where id = any(new.recipients) and user_id is not null),
      '📥 Նոր պատվեր', shop_name, payload);
  end if;
  if cardinality(new.crew) > 0 and new.crew is distinct from old.crew then
    perform push_to_users(array(select user_id from employees where id = any(new.crew) and id is distinct from new.driver_id and user_id is not null),
      '🚚 Նոր պատվեր գծում', shop_name, payload);
  end if;
  if old.status = 'sent' and new.status = 'preparing' then
    perform push_to_users(array(select user_id from shop_members where shop_id = new.shop_id),
      (select name from firms where id = new.firm_id), 'Մենեջերը ընդունեց պատվերը', payload);
  end if;
  if new.packed_at is not null and old.packed_at is null and new.status in ('accepted', 'preparing') then
    perform push_to_users(array(select user_id from employees where firm_id = new.firm_id and role = 'staff' and active
                                  and department = 'Հաշվապահություն' and user_id is not null),
      '🧾 Կարելի է դուրս գրել ֆակտուրան', shop_name || ' · 📦 հավաքված է', payload);
  end if;
  return new;
end;
$$;

-- 📦 Հավաքված է (քանակները ուղղվում են առկա «✏️ Փոխել»-ով)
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
end;
$$;
revoke all on function mark_packed(uuid, boolean) from public, anon;
grant execute on function mark_packed(uuid, boolean) to authenticated;

-- ✓ Իմ մասը կատարված է (խմբի ամեն անդամ՝ իր համար)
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
end;
$$;
revoke all on function crew_mark_done(uuid, boolean) from public, anon;
grant execute on function crew_mark_done(uuid, boolean) to authenticated;

-- 📥 Ստացա (խանութ). պատվերը բոլորի մոտ ավարտվում է
create or replace function shop_mark_received(p_order uuid) returns void
language plpgsql security definer set search_path = public as $$
declare o orders;
begin
  select * into o from orders where id = p_order;
  if o.id is null or not is_shop_member(o.shop_id) then raise exception 'Թույլատրված չէ'; end if;
  if o.status not in ('accepted', 'preparing', 'on_the_way') then raise exception 'Պատվերը դեռ ընդունված չէ կամ արդեն ավարտված է'; end if;
  update orders set status = 'delivered' where id = p_order;
  insert into order_events (order_id, actor_name, text) values (p_order, '', '📥 Ստացա');
end;
$$;
revoke all on function shop_mark_received(uuid) from public, anon;
grant execute on function shop_mark_received(uuid) to authenticated;

-- ⏱ Չնշված 📦 → ինքնաբերաբար՝ գծի վերջնաժամին (չկա՝ 18:00) առաքման նախորդ օրը (cron)
create or replace function orders_auto_pack() returns void
language plpgsql security definer set search_path = public as $$
declare now_am timestamp := now() at time zone 'Asia/Yerevan'; o record;
begin
  for o in
    select x.id from orders x
      left join shop_firm_links k on k.shop_id = x.shop_id and k.firm_id = x.firm_id
      left join lines l on l.id = k.line_id
    where x.packed_at is null and x.status in ('accepted', 'preparing')
      and now_am >= (x.delivery_date - 1) + coalesce(l.order_cutoff, time '18:00')
  loop
    update orders set packed_at = now(), packed_auto = true where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '⏱', '📦 Հավաքված է · ⏱ ինքնաբերաբար');
  end loop;
end;
$$;
revoke all on function orders_auto_pack() from public, anon, authenticated;
