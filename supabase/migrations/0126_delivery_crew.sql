-- §127. Առաքման խումբ. 💪 Բանվոր՝ «Բարձված է» → 🚚 Վարորդ/Առաքիչ՝ «Հաստատում եմ» կամ «↩ Սխալ է բարձված»
-- → «Մեկնեցի» → «✓ Իջեցված է» (= առաքված)։ Ով կա խմբում, նա էլ անում է բացակայողի քայլը։
-- «✓ Իմ մասը» (crew_mark_done) այլևս չկա։ orders.crew_done սյունը չի օգտագործվում (ջնջել՝ օգտատիրոջ թույլտվությամբ)։

alter table orders add column if not exists loaded_at timestamptz;
alter table orders add column if not exists loaded_by uuid references employees(id) on delete set null;
alter table orders add column if not exists load_note text;
alter table orders add column if not exists checked_at timestamptz;
alter table orders add column if not exists checked_by uuid references employees(id) on delete set null;
create index if not exists orders_loaded_by_idx on orders (loaded_by);
create index if not exists orders_checked_by_idx on orders (checked_by);

drop function if exists crew_mark_done(uuid, boolean);

create or replace function is_loader(e employees) returns boolean
language sql immutable as $$ select coalesce(e.role = 'driver' and e.department = 'Բանվոր', false) $$;

-- Մեկ ֆունկցիա խմբի բոլոր քայլերի համար.
-- loaded (բանվոր) · checked / both / wrong / depart (վարորդ, առաքիչ) · unloaded (խմբից ցանկացածը)
-- depart / unloaded՝ կրկնելիս սխալ չեն տալիս (առանց ինտերնետի հերթը չի խցանվում)
create or replace function crew_step(p_order uuid, p_step text, p_note text default null,
  p_at timestamptz default null, p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; me employees := my_employee(); at_ timestamptz := coalesce(p_at, now()); to_ uuid[]; note text := trim(coalesce(p_note, ''));
begin
  select * into o from orders where id = p_order for update;
  if o.id is null or me.id is null or not (me.id = any(o.crew) or me.id = o.driver_id) then raise exception 'Թույլատրված չէ'; end if;
  if p_step in ('checked', 'both', 'wrong', 'depart') and is_loader(me) then raise exception 'Սա վարորդի կամ առաքիչի քայլն է'; end if;
  if p_step = 'loaded' and not is_loader(me) then raise exception 'Սա բանվորի քայլն է'; end if;

  if p_step = 'depart' then
    if o.status <> 'preparing' then return; end if;
    update orders set status = 'on_the_way', driver_id = coalesce(driver_id, me.id) where id = o.id;
    insert into order_events (order_id, actor_name, text, at, lat, lng) values (o.id, '', 'Մեկնեց', at_, p_lat, p_lng);
    return;
  end if;
  if p_step = 'unloaded' then
    if o.status in ('delivered', 'returned') then return; end if;
    if o.status <> 'on_the_way' then raise exception 'Պատվերը դեռ ճանապարհին չէ'; end if;
    update orders set status = 'delivered' where id = o.id;
    insert into order_events (order_id, actor_name, text, at, lat, lng) values (o.id, '', 'Առաքեց', at_, p_lat, p_lng);
    return;
  end if;

  if o.status <> 'preparing' then raise exception 'Պատվերն արդեն ճանապարհին է կամ ավարտված'; end if;
  if p_step = 'loaded' then
    update orders set loaded_at = now(), loaded_by = me.id, load_note = null, checked_at = null, checked_by = null where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', case when o.load_note is null then '💪 Բարձված է' else '💪 Ուղղված և բարձված է' end);
    perform push_to_users(array(select user_id from employees e where e.id = any(o.crew) and not is_loader(e) and e.user_id is not null),
      '💪 Բարձված է · ստուգեք', (select name from shops where id = o.shop_id), jsonb_build_object('orderId', o.id));
  elsif p_step = 'checked' then
    if o.loaded_at is null then raise exception 'Դեռ բարձված չէ'; end if;
    update orders set checked_at = now(), checked_by = me.id where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '✓ Ստուգված է');
  elsif p_step = 'both' then
    update orders set loaded_at = now(), loaded_by = me.id, load_note = null, checked_at = now(), checked_by = me.id where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '✓ Բարձված և ստուգված');
  elsif p_step = 'wrong' then
    if note = '' then raise exception 'Գրեք՝ ինչն է սխալ'; end if;
    if o.loaded_at is not null and o.loaded_by is distinct from me.id then
      -- բանվորին. նա ուղղում և նորից սեղմում է «Բարձված է»
      update orders set loaded_at = null, load_note = note, checked_at = null, checked_by = null where id = o.id;
      to_ := array[o.loaded_by];
    elsif o.packed_at is not null and not o.packed_auto then
      -- պահեստին (ինչպես մենեջերի «↩ Հետ պահեստ»-ը)
      perform set_config('app.pack', 'on', true);
      update orders set packed_at = null, pack_state = 'returned', pack_note = note, loaded_at = null, checked_at = null, checked_by = null where id = o.id;
      perform set_config('app.pack', 'off', true);
      to_ := array[o.packed_by, o.assignee_id] || o.recipients;
    else
      raise exception 'Վերադարձնելու մարդ չկա. ուղղեք և սեղմեք «Բարձված և ստուգված»';
    end if;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '↩ Սխալ է բարձված. ' || note);
    perform push_to_users(array(select user_id from employees where id = any(to_) and id <> me.id and user_id is not null),
      '↩ Սխալ է բարձված · № ' || o.order_no, note, jsonb_build_object('orderId', o.id));
  else
    raise exception 'Անհայտ քայլ';
  end if;
  perform score_action('crew_done', o.id::text || ':' || p_step, o.firm_id);
end $$;
revoke all on function crew_step(uuid, text, text, timestamptz, double precision, double precision) from public, anon;
grant execute on function crew_step(uuid, text, text, timestamptz, double precision, double precision) to authenticated;

-- Գլխավոր վարորդը՝ գծի վարորդը, այլապես խմբի առաջին ոչ բանվորը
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
        if new.driver_id is null then
          new.driver_id := case when ln.driver_id = any(c) then ln.driver_id
            else (select e.id from employees e where e.id = any(c) and not is_loader(e) order by array_position(c, e.id) limit 1) end;
        end if;
      end if;
    end if;
  end if;
  if new.status = 'on_the_way' and old.status is distinct from 'on_the_way' and new.packed_at is null then
    new.packed_at := now();
    new.packed_auto := true;
  end if;
  return new;
end;
$$;

-- Գծին կցելիս՝ նաև գծի բաց պատվերներին (որ կցված չեղած պատվերները չմնան առանց առաքման)
create or replace function set_line_crew(p_line uuid, p_employee uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare l lines; e employees;
begin
  select * into l from lines where id = p_line;
  if l.id is null or l.firm_id is distinct from (my_employee()).firm_id
     or not (is_firm_admin(l.firm_id) or has_perm('lines', l.firm_id)) then
    raise exception 'Թույլատրված չէ';
  end if;
  select * into e from employees where id = p_employee and firm_id = l.firm_id and role = 'driver';
  if e.id is null then raise exception 'Առաքման խմբի անդամը չի գտնվել'; end if;
  if p_on then
    insert into line_crew values (p_line, p_employee) on conflict do nothing;
    update orders o set crew = array_append(o.crew, p_employee),
        driver_id = coalesce(o.driver_id, case when not is_loader(e) then p_employee end),
        status = case when o.status = 'accepted' then 'preparing' else o.status end
      from shop_firm_links k
      where k.line_id = p_line and k.shop_id = o.shop_id and k.firm_id = o.firm_id
        and o.status in ('accepted', 'preparing') and not p_employee = any(o.crew);
  else
    delete from line_crew where line_id = p_line and employee_id = p_employee;
  end if;
end;
$$;

-- Միավոր «առաքվածի» համար՝ խմբի ցանկացած անդամին, որ սեղմել է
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
     and exists (select 1 from employees where user_id = auth.uid() and (id = new.driver_id or id = any(new.crew))) then
    perform score_action('driver_delivered', new.id::text, new.firm_id);
  end if;
  return null;
end $$;
