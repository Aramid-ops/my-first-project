-- §210. Գնորդը՝ առանց ֆիրմայի է մտնում (սովորական գլխավոր էջ), ֆիրման բացում է «1 քայլ»-ով։
-- «Ո՞վ է տնօրենը» հարցը հանված է. բացողը տնօրեն է, իսկ տնօրենին հրավիրում է «Իմ բիզնեսը»-ից (կոդով)։

drop function if exists public.open_buyer_firm(text, text, text, boolean);
create function public.open_buyer_firm(p_name text, p_kind text, p_district text)
returns void language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); sid uuid; b uuid; nm text := trim(coalesce(p_name, ''));
  m jsonb := (select coalesce(raw_user_meta_data, '{}') from auth.users where id = auth.uid());
begin
  if uid is null then raise exception 'Մուտք գործեք'; end if;
  if nm = '' then raise exception 'Գրեք անունը'; end if;
  if exists (select 1 from employees where user_id = uid and active) or exists (select 1 from shop_members where user_id = uid) then
    raise exception 'Դուք արդեն կցված եք ֆիրմայի';
  end if;
  insert into shops (name, kind, tax_id, city, district, email, contact_person)
    values (nm, nullif(p_kind, ''), '', 'Երևան', nullif(p_district, ''), (select email from auth.users where id = uid), nullif(m->>'name', ''))
    returning id into sid;
  insert into shop_members (shop_id, user_id) values (sid, uid);
  insert into businesses (owner, name) values (uid, nm) returning id into b;
  update shops set business_id = b where id = sid;
  -- §154. մենեջերի հրավերի հղումով գրանցվածը՝ միանալու հայտ
  if coalesce(m->>'mgr', '') ~ '^[0-9a-f-]{36}$' then
    insert into shop_firm_links (shop_id, firm_id, manager_id, status)
      select sid, e.firm_id, e.id, 'pending' from employees e join firms f on f.id = e.firm_id
      where e.id = (m->>'mgr')::uuid and e.active and e.role in ('admin', 'manager') and f.status in ('active', 'unclaimed')
      on conflict (shop_id, firm_id) do nothing;
  end if;
end $$;
revoke all on function public.open_buyer_firm(text, text, text) from public, anon;
grant execute on function public.open_buyer_firm(text, text, text) to authenticated;

-- Տնօրենի հրավերի կոդ (48 ժամ)՝ «Իմ բիզնեսը»-ից. կա՝ վերադարձնում է, չկա՝ ստեղծում
create or replace function public.director_code(p_business uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_business_owner(p_business) then raise exception 'Չեք կարող'; end if;
  select director_code into c from businesses where id = p_business and director_code_expires > now();
  if c is not null then return c; end if;
  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from employees where invite_code = c) and not exists (select 1 from business_staff where invite_code = c)
      and not exists (select 1 from businesses where director_code = c);
  end loop;
  update businesses set director_code = c, director_code_expires = now() + interval '48 hours' where id = p_business;
  return c;
end $$;
revoke all on function public.director_code(uuid) from public, anon;
grant execute on function public.director_code(uuid) to authenticated;
