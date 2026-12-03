-- SPEC §53. «Բոլոր խանութները» ցանկում լոգոն երևա նաև դեռ հաճախորդ չդարձած խանութների համար
-- (վերադարձվող սյուները փոխվում են, ուստի ֆունկցիան նորից ենք ստեղծում)
drop function if exists shop_directory();
create function shop_directory()
returns table (id uuid, name text, district text, address text, phone text, contact_person text, distance_km numeric, is_client boolean, logo_url text)
language sql stable security definer set search_path = public as $$
  with me as (select e.firm_id from employees e where e.user_id = (select auth.uid()) and e.active limit 1),
       f as (select firms.* from firms join me on me.firm_id = firms.id)
  select s.id, s.name, s.district, s.address, s.phone, s.contact_person,
    round(km_between(f.base_lat, f.base_lng, s.lat, s.lng)::numeric, 1),
    exists (select 1 from shop_firm_links l where l.shop_id = s.id and l.firm_id = f.id and l.status = 'active'),
    s.logo_url
  from shops s cross join f
  where s.listed
  order by s.name
  limit 1000
$$;
revoke execute on function shop_directory() from public, anon;
grant execute on function shop_directory() to authenticated;
