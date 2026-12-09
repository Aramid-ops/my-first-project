-- §94 (SPEC §84) Հրավերներ. կոդն ընդունելուց հետո՝ բացել այդ տեղը; «Հրավիրել» կրկին՝ նույն ակտիվ կոդը
create or replace function business_invite(p_business uuid, p_role text, p_place uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not (is_business_owner(p_business) or (business_role(p_business) = 'storekeeper' and p_role = 'worker'
          and exists (select 1 from shops where id = p_place and is_warehouse))) then raise exception 'Միայն տնօրենը'; end if;
  if p_role not in ('accountant', 'storekeeper', 'worker') then raise exception 'Սխալ դեր'; end if;
  if p_role = 'worker' and not exists (select 1 from shops where id = p_place and business_id = p_business and archived_at is null) then raise exception 'Ընտրեք ճյուղը'; end if;
  if p_role <> 'worker' then p_place := null; end if;
  -- §84.5. «Հրավիրել» կրկին՝ նույն ակտիվ կոդը
  select invite_code into c from business_staff where business_id = p_business and role = p_role and user_id is null
    and place_id is not distinct from p_place and invite_expires_at > now() and archived_at is null limit 1;
  if c is not null then return c; end if;
  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from employees where invite_code = c) and not exists (select 1 from business_staff where invite_code = c);
  end loop;
  delete from business_staff where business_id = p_business and role = p_role and user_id is null and place_id is not distinct from p_place;
  insert into business_staff (business_id, role, place_id, invite_code, invite_expires_at) values (p_business, p_role, p_place, c, now() + interval '48 hours');
  return c;
end $$;

-- ընդունում է կոդը և վերադարձնում {name, place}՝ որ հավելվածը միանգամից բացի այդ ճյուղը/պահեստը
create or replace function accept_invite_open(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  pl uuid := (select place_id from business_staff where invite_code = trim(p_code) and user_id is null limit 1);
begin
  return jsonb_build_object('name', accept_invite(p_code), 'place', pl);
end $$;
revoke execute on function accept_invite_open(text) from public, anon;
grant execute on function accept_invite_open(text) to authenticated;
