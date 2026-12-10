-- SPEC §114. Մենեջերը կարող է աշխատանքի հրավիրել ցանկացած դեր (ոչ միայն վարորդ)։
-- Ղեկավարի «փակել մենեջերի համար» անջատիչը՝ հետո (ղեկավարի էջ)։
do $$ declare d text; begin
  d := pg_get_functiondef('invite_user(uuid, employee_role, text)'::regprocedure);
  if position('Մենեջերը կարող է հրավիրել միայն վարորդ' in d) = 0 then raise exception 'invite_user: patch target not found'; end if;
  d := replace(d, $q$  if me.role = 'manager' and p_role <> 'driver' then raise exception 'Մենեջերը կարող է հրավիրել միայն վարորդ'; end if;
$q$, '');
  if position('Մենեջերը կարող է հրավիրել միայն վարորդ' in d) > 0 then raise exception 'invite_user: patch failed'; end if;
  execute d;
end $$;
