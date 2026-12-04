-- SPEC §62. Մենեջերի ճյուղեր. ամեն ճյուղը խանութների համար առանձին մատակարար է (իր անունով, ապրանքներով, գներով, պատվերներով),
-- իսկ մենեջերը մեկ հաշվով անցնում է ճյուղից ճյուղ («⇄»), առանց դուրս գալու։
--
-- Ինչպես է աշխատում. մարդը միաժամանակ «նստած» է միայն մեկ ճյուղում (employees.user_id = ինքը, ինչպես միշտ),
-- մյուս ճյուղերի իր տողերը «կայանված» են՝ user_id = null, parked_user_id = ինքը։ Այդպես ամբողջ հավելվածը
-- (RLS, my_employee և այլն) առանց փոփոխության տեսնում է միայն ընթացիկ ճյուղը։
-- Ճյուղ ստեղծում է միայն մենեջերը, որի ֆիրմայում ստուգված ղեկավար չկա (իր սեփական գործն է)։

alter table employees add column if not exists parked_user_id uuid references auth.users(id) on delete cascade;
create index if not exists employees_parked_user_idx on employees (parked_user_id) where parked_user_id is not null;

-- Իմ ճյուղերը (ընթացիկը՝ current) և ամեն մեկում նոր (դեռ չընդունված) պատվերների թիվը
create or replace function my_branches()
returns table (employee_id uuid, firm_id uuid, name text, category text, logo_url text, current boolean, new_orders int, can_create boolean)
language sql stable security definer set search_path = public as $$
  with me as (select (select auth.uid()) as uid),
  cur as (select e.* from employees e, me where e.user_id = me.uid and e.active limit 1)
  select e.id, f.id, f.name, f.category, f.logo_url, e.user_id is not null,
    (select count(*)::int from orders o where o.firm_id = f.id and o.status = 'sent' and (o.manager_id = e.id or o.manager_id is null)),
    exists (select 1 from cur where cur.role = 'manager' and not firm_has_admin(cur.firm_id))
  from employees e join firms f on f.id = e.firm_id, me
  where (e.user_id = me.uid or e.parked_user_id = me.uid) and e.active
  order by e.created_at
$$;
revoke execute on function my_branches() from public, anon;
grant execute on function my_branches() to authenticated;

-- ➕ Նոր ճյուղ. նոր մատակարար (ֆիրմա) նույն մենեջերով, նրա թաղամասերով։ Վերադարձնում է նոր տողի id-ն (անցնելու համար)։
create or replace function create_branch(p_name text, p_category text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := (select auth.uid());
  e employees;
  fid uuid;
  eid uuid;
  n text := btrim(coalesce(p_name, ''));
begin
  select * into e from employees where user_id = uid and active limit 1;
  if e.id is null or e.role <> 'manager' or firm_has_admin(e.firm_id) then
    raise exception 'Ճյուղ կարող է բացել միայն ինքնուրույն մենեջերը';
  end if;
  if length(n) < 2 or length(n) > 80 then raise exception 'Գրեք ճյուղի անունը (2–80 նիշ)'; end if;
  if (select count(*) from employees where (user_id = uid or parked_user_id = uid) and active) >= 10 then
    raise exception 'Առավելագույնը 10 ճյուղ';
  end if;
  insert into firms (name, category, status, phone, categories)
    values (n, nullif(btrim(coalesce(p_category, '')), ''), 'unclaimed', (select phone from firms where id = e.firm_id),
            case when nullif(btrim(coalesce(p_category, '')), '') is null then '{}' else array[btrim(p_category)] end)
    returning id into fid;
  insert into employees (firm_id, name, role, phone, districts, active, parked_user_id)
    values (fid, e.name, 'manager', e.phone, e.districts, true, uid)
    returning id into eid;
  return eid;
end $$;
revoke execute on function create_branch(text, text) from public, anon;
grant execute on function create_branch(text, text) to authenticated;

-- ⇄ Անցնել ճյուղի. ընթացիկը «կայանվում» է, ընտրվածը դառնում է ընթացիկ
create or replace function switch_branch(p_employee uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null or not exists (select 1 from employees where id = p_employee and parked_user_id = uid and active) then
    raise exception 'Ճյուղը չի գտնվել';
  end if;
  update employees set parked_user_id = uid, user_id = null where user_id = uid and active;
  update employees set user_id = uid, parked_user_id = null where id = p_employee;
end $$;
revoke execute on function switch_branch(uuid) from public, anon;
grant execute on function switch_branch(uuid) to authenticated;

-- Նոր պատվերի ծանուցումը հասնում է մենեջերին, նույնիսկ եթե նա հիմա ուրիշ ճյուղում է
do $$
declare d text := pg_get_functiondef('orders_notify()'::regprocedure);
begin
  d := replace(d, 'select user_id from employees where id = new.manager_id and user_id is not null',
                  'select coalesce(user_id, parked_user_id) from employees where id = new.manager_id and coalesce(user_id, parked_user_id) is not null');
  execute d;
end $$;
