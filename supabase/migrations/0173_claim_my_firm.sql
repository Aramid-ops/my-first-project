-- §217. «🏢 Ստեղծել ֆիրմա (ես եմ տնօրենը)». ինքնուրույն մենեջերը ուղարկում է իր ֆիրմայի տվյալները (ՀՎՀՀ և այլն) →
-- հարթակի ադմինը հաստատում է → նույն մարդը դառնում է տնօրեն (իր տողը՝ admin, առանց երկրորդ տողի)
create or replace function public.claim_my_firm(p_data jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); d jsonb;
begin
  if me.id is null or me.role <> 'manager' or firm_has_admin(me.firm_id) or (select status from firms where id = me.firm_id) <> 'unclaimed' then
    raise exception 'Ֆիրմա ստեղծում է միայն ինքնուրույն մենեջերը';
  end if;
  d := jsonb_build_object(
    'firm_name', btrim(coalesce(p_data->>'firm_name', '')), 'legal_name', btrim(coalesce(p_data->>'firm_name', '')),
    'tax_id', regexp_replace(coalesce(p_data->>'tax_id', ''), '\D', '', 'g'), 'address', btrim(coalesce(p_data->>'address', '')),
    'firm_phone', btrim(coalesce(p_data->>'firm_phone', '')), 'name', me.name, 'phone', coalesce(me.phone, ''), 'via', 'self');
  if length(d->>'firm_name') < 2 then raise exception 'Գրեք ֆիրմայի անունը'; end if;
  if length(d->>'tax_id') <> 8 then raise exception 'ՀՎՀՀ-ն՝ 8 թիվ'; end if;
  if length(d->>'address') < 3 then raise exception 'Գրեք ֆիրմայի հասցեն'; end if;
  if length(regexp_replace(d->>'firm_phone', '\D', '', 'g')) < 8 then raise exception 'Գրեք ֆիրմային պատկանող հեռախոսը'; end if;
  delete from firm_claims where firm_id = me.firm_id and user_id = (select auth.uid()) and status = 'pending';
  insert into firm_claims (firm_id, user_id, data) values (me.firm_id, (select auth.uid()), d);
  return (select name from firms where id = me.firm_id);
end $$;
revoke execute on function public.claim_my_firm(jsonb) from public, anon;
grant execute on function public.claim_my_firm(jsonb) to authenticated;

-- հաստատելիս՝ եթե հայտատուն արդեն այդ ֆիրմայի (ակտիվ) աշխատող է՝ նրա տողը դառնում է admin
do $m$ declare src text := pg_get_functiondef('public.decide_firm_claim(uuid,boolean)'::regprocedure);
  a text := $o$    busy := exists (select 1 from employees where user_id = c.user_id);$o$;
  b text := $o$'admin', c.data->>'phone');$o$;
begin
  if position(a in src) = 0 or position(b in src) = 0 then raise exception 'decide_firm_claim patch failed'; end if;
  src := replace(src, a, $n$    if exists (select 1 from employees where firm_id = c.firm_id and user_id = c.user_id and active) then
      update employees set role = 'admin' where firm_id = c.firm_id and user_id = c.user_id and active;
    else
    busy := exists (select 1 from employees where user_id = c.user_id);$n$);
  src := replace(src, b, b || E'\n    end if;');
  execute src;
end $m$;
