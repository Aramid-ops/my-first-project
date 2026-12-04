-- §69 📥 Ով է ստանում ընդունված պատվերը
-- Լռելյայն՝ թիմի բոլոր ակտիվ ներքին աշխատողները (staff)։
-- Եթե ֆիրմայում գոնե մեկին նշված է «📥 Ստանում է», պատվերը գնում է միայն նշվածներին
-- (manager_id = null՝ բոլոր մենեջերների պատվերները, այլապես՝ միայն այդ մենեջերինը)։
-- Ստացողներ չկան → պատվերը մնում է մենեջերի մոտ (ինչպես առաջ)։

create table if not exists order_recipients (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms(id) on delete cascade,
  employee_id uuid not null references employees(id) on delete cascade,
  manager_id uuid references employees(id) on delete cascade,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists order_recipients_uq
  on order_recipients (employee_id, coalesce(manager_id, '00000000-0000-0000-0000-000000000000'::uuid));
create index if not exists order_recipients_firm on order_recipients (firm_id);
create index if not exists order_recipients_manager on order_recipients (manager_id);

alter table order_recipients enable row level security;
create policy order_recipients_read on order_recipients for select to authenticated
  using (firm_id = (select (my_employee()).firm_id));
revoke insert, update, delete on order_recipients from authenticated, anon;
grant select on order_recipients to authenticated;

alter table orders add column if not exists recipients uuid[] not null default '{}';

-- Ում է գնում այս մենեջերի ընդունված պատվերը
create or replace function order_recipients_for(p_firm uuid, p_manager uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from order_recipients r join employees e on e.id = r.employee_id
                 where r.firm_id = p_firm and e.active and e.role = 'staff')
    then array(select distinct r.employee_id from order_recipients r join employees e on e.id = r.employee_id
               where r.firm_id = p_firm and e.active and e.role = 'staff'
                 and (r.manager_id is null or r.manager_id = p_manager))
    else array(select e.id from employees e where e.firm_id = p_firm and e.active and e.role = 'staff')
  end;
$$;
revoke all on function order_recipients_for(uuid, uuid) from public, anon, authenticated;

-- Միացնել / անջատել. ղեկավարը՝ ցանկացած մենեջերի (կամ բոլորի՝ null), մենեջերը՝ միայն իր պատվերների համար
create or replace function set_order_recipient(p_employee uuid, p_manager uuid, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  t employees;
begin
  select * into t from employees where id = p_employee;
  if me.id is null or t.id is null or t.firm_id <> me.firm_id or t.role <> 'staff' then
    raise exception 'Աշխատողը չի գտնվել';
  end if;
  if not (is_firm_admin(me.firm_id) or (me.role = 'manager' and p_manager is not distinct from me.id)) then
    raise exception 'Թույլատրված չէ';
  end if;
  if p_manager is not null and not exists (select 1 from employees where id = p_manager and firm_id = me.firm_id and role in ('manager', 'admin')) then
    raise exception 'Մենեջերը չի գտնվել';
  end if;
  if p_on then
    insert into order_recipients (firm_id, employee_id, manager_id) values (me.firm_id, p_employee, p_manager)
    on conflict do nothing;
  else
    delete from order_recipients where employee_id = p_employee and manager_id is not distinct from p_manager;
  end if;
end;
$$;
revoke all on function set_order_recipient(uuid, uuid, boolean) from public, anon;
grant execute on function set_order_recipient(uuid, uuid, boolean) to authenticated;

-- «Ընդունել»-ի պահին պատվերը ինքն է գնում ստացողներին
create or replace function orders_route_accepted() returns trigger
language plpgsql security definer set search_path = public as $$
declare r uuid[];
begin
  if new.status = 'accepted' and old.status = 'sent' then
    r := order_recipients_for(new.firm_id, new.manager_id);
    if cardinality(r) > 0 then
      new.status := 'preparing';
      new.recipients := r;
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_route_accepted on orders;
create trigger orders_route_accepted before update of status on orders
  for each row execute function orders_route_accepted();

create or replace function orders_recipients_push() returns trigger
language plpgsql security definer set search_path = public as $$
declare payload jsonb := jsonb_build_object('orderId', new.id);
begin
  if cardinality(new.recipients) > 0 and new.recipients is distinct from old.recipients then
    perform push_to_users(array(select user_id from employees where id = any(new.recipients) and user_id is not null),
      '📥 Նոր պատվեր', (select name from shops where id = new.shop_id), payload);
    -- խանութը՝ «ընդունված» (orders_notify-ը չի ուղարկում, քանի որ կարգավիճակը միանգամից «preparing» է)
    if old.status = 'sent' then
      perform push_to_users(array(select user_id from shop_members where shop_id = new.shop_id),
        (select name from firms where id = new.firm_id), 'Մենեջերը ընդունեց պատվերը', payload);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists orders_recipients_push on orders;
create trigger orders_recipients_push after update on orders
  for each row execute function orders_recipients_push();
