-- §69 ուղղում. «նշված է գոնե մեկը» ստուգումը՝ ըստ մենեջերի (ոչ ամբողջ ֆիրմայի)։
-- Այս մենեջերի համար (կամ «բոլոր մենեջերների» համար) ոչ ոք նշված չէ → բոլոր ներքին աշխատողները։
create or replace function order_recipients_for(p_firm uuid, p_manager uuid) returns uuid[]
language sql stable security definer set search_path = public as $$
  with marked as (
    select distinct r.employee_id from order_recipients r join employees e on e.id = r.employee_id
    where r.firm_id = p_firm and e.active and e.role = 'staff'
      and (r.manager_id is null or r.manager_id = p_manager))
  select case when exists (select 1 from marked) then array(select employee_id from marked)
    else array(select e.id from employees e where e.firm_id = p_firm and e.active and e.role = 'staff') end;
$$;
revoke all on function order_recipients_for(uuid, uuid) from public, anon, authenticated;
