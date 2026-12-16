-- SPEC §176. «🔒 Մենեջերները հրավիրում են» (firms.closed)՝ կրկնություն էր «👥 Աշխատողների հրավեր» թույլտվության հետ.
-- թողնում ենք միայն թույլտվությունը; պահեստի 3 կանոնները (firms.closed)՝ «Թույլտվություններ» էջում
update firms set closed = array_remove(closed, 'manager_invite') where 'manager_invite' = any(closed);
do $$
declare c text; d text; d0 text;
begin
  for c in select conname from pg_constraint where conrelid = 'firms'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%manager_invite%' loop
    execute format('alter table firms drop constraint %I', c);
  end loop;
  alter table firms add constraint firms_closed_check check (closed <@ array['warehouse_new_product', 'warehouse_undo', 'warehouse_count']);

  d := pg_get_functiondef('invite_user(uuid, employee_role, text)'::regprocedure); d0 := d;
  d := replace(d, $x$  if me.role = 'manager' and firm_closed(me.firm_id, 'manager_invite') then raise exception 'Ղեկավարը փակել է մենեջերի հրավերները'; end if;$x$,
    $x$  if me.role = 'manager' and not has_perm('invite', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;$x$);
  if d = d0 then raise exception 'invite_user: patch failed'; end if;
  execute d;

  d := pg_get_functiondef('invite_employee(text, employee_role, text, text)'::regprocedure); d0 := d;
  d := replace(d, $x$  if me.role = 'manager' and firm_closed(me.firm_id, 'manager_invite') then raise exception 'Ղեկավարը փակել է մենեջերի հրավերները'; end if;
$x$, '');
  if d = d0 then raise exception 'invite_employee: patch failed'; end if;
  execute d;
end $$;
