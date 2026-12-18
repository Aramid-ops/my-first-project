-- §213. Բիզնեսի աշխատողը/հաշվետարը կոդով միանալիս՝ անունը գրանցումից (ոչ P-կոդ)
do $m$ declare src text := pg_get_functiondef('public.accept_invite(text)'::regprocedure); begin
  src := replace(src, $o$(select name from driver_profiles where user_id = auth.uid()), (select code from user_codes where user_id = auth.uid()))$o$,
    $n$(select name from driver_profiles where user_id = auth.uid()),
                      (select nullif(trim(raw_user_meta_data->>'name'), '') from auth.users where id = auth.uid()),
                      (select code from user_codes where user_id = auth.uid()))$n$);
  if src not like '%raw_user_meta_data%' then raise exception 'accept_invite patch failed'; end if;
  execute src;
end $m$;

-- արդեն միացածները, որոնց անունը P-կոդ է
update business_staff bs set name = nullif(trim(u.raw_user_meta_data->>'name'), '')
  from auth.users u, user_codes c
  where u.id = bs.user_id and c.user_id = bs.user_id and bs.name = c.code and nullif(trim(u.raw_user_meta_data->>'name'), '') is not null;
