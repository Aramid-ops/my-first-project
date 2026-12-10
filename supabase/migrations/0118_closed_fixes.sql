-- SPEC §120 ուղղումներ (code-review). «🔒 մենեջերների հրավերները»՝ նաև կոդով հրավեր; ⏸ փակ ֆիրման՝ նաև տեքստով պատվեր
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('invite_employee(text, employee_role, text, text)'::regprocedure); d0 := d;
  d := replace(d, $x$  if p_role = 'admin' then raise exception$x$,
    $x$  if me.role = 'manager' and firm_closed(me.firm_id, 'manager_invite') then raise exception 'Ղեկավարը փակել է մենեջերի հրավերները'; end if;
  if p_role = 'admin' then raise exception$x$);
  if d = d0 then raise exception 'invite_employee: patch failed'; end if;
  execute d;
  d := pg_get_functiondef('send_text_order(uuid, text)'::regprocedure); d0 := d;
  d := replace(d, $x$  if l.shop_id is null then raise exception 'Դուք միացած չեք այս մատակարարին'; end if;$x$,
    $x$  if l.shop_id is null then raise exception 'Դուք միացած չեք այս մատակարարին'; end if;
  if (select suspended_until from firms where id = p_firm) > now() then raise exception 'Մատակարարը ժամանակավոր փակ է'; end if;$x$);
  if d = d0 then raise exception 'send_text_order: patch failed'; end if;
  execute d;
end $$;
