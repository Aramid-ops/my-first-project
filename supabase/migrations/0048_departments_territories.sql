-- Բաժիններ (ֆիրմայի ցանկ) և տարածքներ (թաղամաս → պատասխանատու մենեջեր). «Խմբեր»-ը այլևս չի օգտագործվում։

-- 1. Բաժիններ
create table if not exists departments (
  firm_id uuid not null references firms (id) on delete cascade,
  name text not null check (length(trim(name)) between 2 and 40),
  primary key (firm_id, name)
);
create unique index if not exists departments_lower_idx on departments (firm_id, lower(name));
alter table departments enable row level security;
create policy departments_read on departments for select to authenticated using (firm_id = (select (my_employee()).firm_id));
create policy departments_write on departments for all to authenticated
  using (has_perm('invite', firm_id)) with check (has_perm('invite', firm_id));
grant select, insert, update, delete on departments to authenticated;

-- Եղած բաժինները՝ միավորված («Պահեստ» = «պահեստ» = « Պահեստ »), ընտրում ենք ամենաշատ օգտագործված գրությունը
with d as (
  select firm_id, lower(trim(department)) k, trim(department) v, count(*) n,
    row_number() over (partition by firm_id, lower(trim(department)) order by count(*) desc, trim(department) <> initcap(trim(department)), trim(department)) rn
  from employees where nullif(trim(department), '') is not null group by firm_id, lower(trim(department)), trim(department)
)
insert into departments (firm_id, name)
  select firm_id, upper(left(v, 1)) || substr(v, 2) from d where rn = 1
on conflict do nothing;
update employees e set department = d.name from departments d
  where d.firm_id = e.firm_id and lower(d.name) = lower(trim(e.department)) and e.department is distinct from d.name;
update firm_perms p set target = 'dept:' || d.name from departments d
  where d.firm_id = p.firm_id and p.target like 'dept:%' and lower(d.name) = lower(trim(substr(p.target, 6))) and p.target <> 'dept:' || d.name
    and not exists (select 1 from firm_perms x where x.firm_id = p.firm_id and x.target = 'dept:' || d.name and x.perm = p.perm);
delete from firm_perms p where p.target like 'dept:%'
  and not exists (select 1 from departments d where d.firm_id = p.firm_id and 'dept:' || d.name = p.target);

-- Աշխատողի բաժինը միշտ ցանկից (մեծատառ/փոքրատառ անկախ); նոր անուն՝ ավելանում է ցանկին
create or replace function employees_department() returns trigger
language plpgsql security definer set search_path = public as $$
declare v text := nullif(trim(regexp_replace(coalesce(new.department, ''), '\s+', ' ', 'g')), '');
begin
  if v is null then new.department := null; return new; end if;
  select name into new.department from departments where firm_id = new.firm_id and lower(name) = lower(v);
  if new.department is null then
    new.department := upper(left(v, 1)) || substr(v, 2);
    insert into departments (firm_id, name) values (new.firm_id, new.department) on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function employees_department() from public, anon, authenticated;
drop trigger if exists employees_department on employees;
create trigger employees_department before insert or update of department on employees
  for each row execute function employees_department();

create or replace function rename_department(p_old text, p_new text) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); n text := trim(regexp_replace(p_new, '\s+', ' ', 'g'));
begin
  if me.id is null or not has_perm('invite', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if length(n) < 2 then raise exception 'Անունը շատ կարճ է'; end if;
  n := coalesce((select name from departments where firm_id = me.firm_id and lower(name) = lower(n)), upper(left(n, 1)) || substr(n, 2));
  insert into departments (firm_id, name) values (me.firm_id, n) on conflict do nothing;
  update employees set department = n where firm_id = me.firm_id and department = p_old;
  update firm_perms p set target = 'dept:' || n where firm_id = me.firm_id and target = 'dept:' || p_old
    and not exists (select 1 from firm_perms x where x.firm_id = p.firm_id and x.target = 'dept:' || n and x.perm = p.perm);
  delete from firm_perms where firm_id = me.firm_id and target = 'dept:' || p_old;
  if n <> p_old then delete from departments where firm_id = me.firm_id and name = p_old; end if;
end $$;

create or replace function delete_department(p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or not has_perm('invite', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  update employees set department = null where firm_id = me.firm_id and department = p_name;
  delete from firm_perms where firm_id = me.firm_id and target = 'dept:' || p_name;
  delete from departments where firm_id = me.firm_id and name = p_name;
end $$;

create or replace function set_employee_department(p_emp uuid, p_department text) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or not has_perm('invite', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  update employees set department = p_department where id = p_emp and firm_id = me.firm_id and role = 'staff';
end $$;

-- 2. Տարածքներ. թաղամասը՝ մեկ պատասխանատու մենեջեր (ղեկավարը նշանակում է)
create or replace function set_district_manager(p_district text, p_manager uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or not is_firm_admin(me.firm_id) then raise exception 'Միայն ղեկավարը'; end if;
  if p_manager is not null and not exists (select 1 from employees where id = p_manager and firm_id = me.firm_id and role = 'manager' and active) then
    raise exception 'Մենեջերը չի գտնվել';
  end if;
  update employees set districts = array_remove(districts, p_district) where firm_id = me.firm_id and p_district = any(districts);
  if p_manager is not null then
    update employees set districts = array_append(districts, p_district) where id = p_manager;
  end if;
end $$;

revoke execute on function rename_department(text, text), delete_department(text), set_employee_department(uuid, text), set_district_manager(text, uuid) from public, anon;
grant execute on function rename_department(text, text), delete_department(text), set_employee_department(uuid, text), set_district_manager(text, uuid) to authenticated;
