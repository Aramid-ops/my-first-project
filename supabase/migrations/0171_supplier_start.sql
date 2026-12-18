-- §214. Մատակարարի գրանցում՝ միայն անձը (kind = 'supplier'). աշխատանքը՝ ներսում.
-- «Աշխատանքային նույնականացում»՝ ինչ է վաճառում և որտեղ → ինքնուրույն մենեջեր (ֆիրման՝ անձի անունով, unclaimed)
create or replace function public.start_supplier(p_category text, p_districts text[]) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); m jsonb; fid uuid; nm text;
begin
  if uid is null then raise exception 'Մուտք գործեք'; end if;
  if coalesce(trim(p_category), '') = '' then raise exception 'Ընտրեք, թե ինչ եք վաճառում'; end if;
  if coalesce(array_length(p_districts, 1), 0) = 0 then raise exception 'Ընտրեք, որտեղ եք աշխատում'; end if;
  if exists (select 1 from employees where user_id = uid and (active or pending)) or exists (select 1 from shop_members where user_id = uid) then
    raise exception 'Դուք արդեն կցված եք ֆիրմայի կամ գնորդի';
  end if;
  select raw_user_meta_data into m from auth.users where id = uid;
  nm := coalesce((select name from employees where former_user_id = uid order by left_at desc nulls last limit 1), nullif(trim(m->>'name'), ''), 'Մենեջեր');
  insert into firms (name, category, status) values (nm, trim(p_category), 'unclaimed') returning id into fid;
  insert into employees (firm_id, user_id, name, role, phone, districts) values (fid, uid, nm, 'manager', m->>'phone', p_districts);
end $$;
revoke execute on function public.start_supplier(text, text[]) from public, anon;
grant execute on function public.start_supplier(text, text[]) to authenticated;

drop function if exists public.start_my_place(text, text);
