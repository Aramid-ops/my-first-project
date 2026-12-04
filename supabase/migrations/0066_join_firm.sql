-- SPEC §64. 🤝 Մենեջերը միանում է ֆիրմային (տնօրենի տված «մենեջերի» հրավերի կոդով)՝
--   • նոր ճյուղով. նրա մյուս ճյուղերին ոչինչ չի պատահում, նոր էջում նա ֆիրմայի մենեջեր է;
--   • եղած (ինքնուրույն) ճյուղով. գծերը և խանութները (պայմաններով, զեղչերով) անցնում են ֆիրմային՝ նույն մենեջերի վրա,
--     ապրանքները արխիվ են գնում, հին ճյուղը արխիվ է (խանութները այլևս չեն տեսնում), իսկ պատվերները չեն փոխվում՝
--     մնում են մենեջերի անունով, և տնօրենը տեսնում է դրանք մենեջերի վրա սեղմելով։
-- Թիմը ավտոմատ չի անցնում. տնօրենը ամեն մեկին կոդ է տալիս ըստ պաշտոնի (արխիվացված ճյուղից կոդ ընդունողը ավտոմատ դուրս է գալիս)։

alter table firms add column if not exists archived_at timestamptz;
alter table employees add column if not exists merged_into uuid references employees(id) on delete set null;
create index if not exists employees_merged_into_idx on employees (merged_into) where merged_into is not null;

create or replace function join_firm(p_code text, p_branch uuid default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := (select auth.uid());
  inv employees;
  o employees;
  base employees;
  moved uuid[];
begin
  if uid is null then raise exception 'Մուտք գործեք'; end if;
  select * into inv from employees
    where invite_code = btrim(p_code) and user_id is null and parked_user_id is null and role = 'manager'
      and (invite_expires_at is null or invite_expires_at > now());
  if inv.id is null then raise exception 'Կոդը սխալ է, ժամկետն անցել է կամ մենեջերի կոդ չէ'; end if;
  if exists (select 1 from employees where firm_id = inv.firm_id and (user_id = uid or parked_user_id = uid) and active) then
    raise exception 'Դուք արդեն այս ֆիրմայում եք';
  end if;
  select * into base from employees where (user_id = uid or parked_user_id = uid) and active and role = 'manager' order by user_id is null, created_at limit 1;
  if base.id is null then raise exception 'Միայն մենեջերը'; end if;

  if p_branch is not null then
    select * into o from employees where id = p_branch and (user_id = uid or parked_user_id = uid) and active;
    if o.id is null then raise exception 'Ճյուղը չի գտնվել'; end if;
    if o.role <> 'manager' or firm_has_admin(o.firm_id) or (select archived_at from firms where id = o.firm_id) is not null then
      raise exception 'Միանալ կարելի է միայն ձեր ինքնուրույն ճյուղով';
    end if;
  elsif (select count(*) from employees where (user_id = uid or parked_user_id = uid) and active) >= 10 then
    raise exception 'Առավելագույնը 10 ճյուղ';
  end if;

  -- Հրավերի տողը դառնում է իմ նոր էջը (կայանված. կանցնի ⇄-ով)
  update employees set invite_code = null, invite_expires_at = null, parked_user_id = uid,
    name = coalesce(o.name, base.name), phone = coalesce(phone, o.phone, base.phone), districts = coalesce(o.districts, base.districts)
    where id = inv.id;

  if o.id is not null then
    perform set_config('app.partnership', 'on', true);
    -- Գծերը՝ ֆիրմային (վարորդն ու թիմը՝ ֆիրմայինը, տնօրենը կնշանակի)
    update lines set firm_id = inv.firm_id, driver_id = null, team_id = null where firm_id = o.firm_id;
    -- Խանութները՝ ֆիրմային, նույն պայմաններով. եթե խանութն արդեն ֆիրմայի հետ է, մնում է եղածը
    select array_agg(shop_id) into moved from shop_firm_links l
      where l.firm_id = o.firm_id and l.archived_at is null and l.status <> 'pending'
        and not exists (select 1 from shop_firm_links x where x.shop_id = l.shop_id and x.firm_id = inv.firm_id);
    insert into shop_firm_links (shop_id, firm_id, manager_id, status, delivery_days, line_id, discount_pct, credit_limit, blocked, initiated_by, payment_days, return_days)
      select shop_id, inv.firm_id, inv.id, status, delivery_days, line_id, discount_pct, credit_limit, blocked, initiated_by, payment_days, return_days
      from shop_firm_links where firm_id = o.firm_id and shop_id = any (coalesce(moved, '{}'));
    update shop_firm_links set archived_at = now(), status = 'paused' where firm_id = o.firm_id and archived_at is null;
    -- Ապրանքները՝ արխիվ, հին ճյուղը՝ արխիվ (պատվերներն ու պատմությունը մնում են)
    update products set archived_at = now() where firm_id = o.firm_id and archived_at is null;
    update firms set archived_at = now() where id = o.firm_id;
    delete from director_codes where firm_id = o.firm_id;
    update employees set merged_into = inv.id where id = o.id;
    perform push_to_users(array(select user_id from shop_members where shop_id = any (coalesce(moved, '{}'))),
      (select name from firms where id = inv.firm_id),
      'Ձեր մատակարար «' || (select name from firms where id = o.firm_id) || '»-ը հիմա «' || (select name from firms where id = inv.firm_id) || '» է. մենեջերը նույնն է',
      jsonb_build_object('firmId', inv.firm_id));
  end if;

  perform push_to_users(array(select coalesce(user_id, parked_user_id) from employees where firm_id = inv.firm_id and role = 'admin' and active
                                and coalesce(user_id, parked_user_id) is not null),
    '🤝 Մենեջերը միացավ', coalesce(o.name, base.name) || case when o.id is not null then ' · ' || coalesce(array_length(moved, 1), 0) || ' խանութով' else '' end,
    '{}'::jsonb);
  return inv.id;
end $$;
revoke execute on function join_firm(text, uuid) from public, anon;
grant execute on function join_firm(text, uuid) to authenticated;

-- Տնօրենը՝ մենեջերի աշխատանքը միանալուց առաջ (նրա նախկին ճյուղի պատվերները)
create or replace function merged_orders(p_employee uuid)
returns table (id uuid, created_at timestamptz, delivery_date date, status text, shop_name text, firm_name text, total numeric)
language sql stable security definer set search_path = public as $$
  select o.id, o.created_at, o.delivery_date, o.status::text, s.name, f.name,
    (select coalesce(sum(coalesce(i.actual_qty, i.sent_qty, i.qty) * coalesce(i.final_price, i.price, 0)), 0) from order_items i where i.order_id = o.id)
  from employees old join orders o on o.manager_id = old.id join shops s on s.id = o.shop_id join firms f on f.id = o.firm_id
  where old.merged_into = p_employee
    and (select (my_employee()).firm_id) = (select firm_id from employees where id = p_employee)
    and (is_firm_admin((select firm_id from employees where id = p_employee))
         or exists (select 1 from employees e where e.id = p_employee and coalesce(e.user_id, e.parked_user_id) = (select auth.uid())))
  order by o.created_at desc
  limit 500
$$;
revoke execute on function merged_orders(uuid) from public, anon;
grant execute on function merged_orders(uuid) to authenticated;

-- Իմ ճյուղերը՝ նաև արխիվացվածի նշումով
drop function if exists my_branches();
create function my_branches()
returns table (employee_id uuid, firm_id uuid, name text, category text, logo_url text, current boolean, new_orders int, can_create boolean, role text, archived boolean)
language sql stable security definer set search_path = public as $$
  with me as (select (select auth.uid()) as uid),
  cur as (select e.* from employees e, me where e.user_id = me.uid and e.active limit 1)
  select e.id, f.id, f.name, f.category, f.logo_url, e.user_id is not null,
    (select count(*)::int from orders o where o.firm_id = f.id and o.status = 'sent' and (o.manager_id = e.id or o.manager_id is null)),
    exists (select 1 from cur where cur.role = 'manager' and not firm_has_admin(cur.firm_id)),
    e.role::text, f.archived_at is not null
  from employees e join firms f on f.id = e.firm_id, me
  where (e.user_id = me.uid or e.parked_user_id = me.uid) and e.active
  order by f.archived_at nulls first, e.created_at
$$;
revoke execute on function my_branches() from public, anon;
grant execute on function my_branches() to authenticated;

-- Արխիվացված ճյուղում ճյուղ չեն բացում և տնօրենի կոդ չեն տալիս
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('create_branch(text, text)'::regprocedure); d0 := d;
  d := replace(d, 'or firm_has_admin(e.firm_id) then', 'or firm_has_admin(e.firm_id) or (select archived_at from firms where id = e.firm_id) is not null then');
  if d = d0 then raise exception 'create_branch: patch failed'; end if;
  execute d;
  d := pg_get_functiondef('director_code()'::regprocedure); d0 := d;
  d := replace(d, 'or firm_has_admin(me.firm_id) then', 'or firm_has_admin(me.firm_id) or (select archived_at from firms where id = me.firm_id) is not null then');
  if d = d0 then raise exception 'director_code: patch failed'; end if;
  execute d;
  -- Արխիվացված ճյուղի աշխատողը նոր կոդ ընդունելիս ավտոմատ դուրս է գալիս այնտեղից
  d := pg_get_functiondef('accept_invite(text)'::regprocedure); d0 := d;
  d := replace(d, $x$  if exists (select 1 from employees where user_id = auth.uid() and active) then
    raise exception$x$, $x$  if exists (select 1 from employees x join firms y on y.id = x.firm_id where x.user_id = auth.uid() and x.active and y.archived_at is not null) then
    perform _leave_firm(auth.uid());
  end if;
  if exists (select 1 from employees where user_id = auth.uid() and active) then
    raise exception$x$);
  if d = d0 then raise exception 'accept_invite: patch failed'; end if;
  execute d;
end $$;
