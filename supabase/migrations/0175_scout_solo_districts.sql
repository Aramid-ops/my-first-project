-- §221. Առանց տնօրենի մենեջեր. Հետախույզում՝ միայն իր թաղամասերի խանութները (առաջարկ ուղարկելու համար),
-- իսկ «ով է գնում և ինչ գնով»-ը (shop_demand)՝ նորից միայն տնօրեն ունեցող ֆիրմային (0174-ի ուղղում)
create or replace function public.shop_directory()
 returns table(id uuid, name text, district text, address text, phone text, contact_person text, distance_km numeric, is_client boolean, logo_url text)
 language sql stable security definer set search_path to 'public'
as $function$
  with me as (select e.firm_id, e.districts, firm_has_director(e.firm_id) as boss from employees e where e.user_id = (select auth.uid()) and e.active limit 1),
       f as (select firms.id, firms.base_lat, firms.base_lng, me.districts, me.boss from firms join me on me.firm_id = firms.id)
  select s.id, s.name, s.district, s.address, s.phone, s.contact_person,
    round(km_between(f.base_lat, f.base_lng, s.lat, s.lng)::numeric, 1),
    exists (select 1 from shop_firm_links l where l.shop_id = s.id and l.firm_id = f.id and l.status = 'active'),
    s.logo_url
  from shops s cross join f
  where s.listed
    and (f.boss or s.district = any(f.districts) or ('Ամբողջ Երևան' = any(f.districts) and coalesce(s.city, 'Երևան') = 'Երևան'))
  order by s.name
  limit 1000
$function$;

do $$
declare def text := pg_get_functiondef('public.shop_demand(text)'::regprocedure); patched text;
begin
  patched := replace(def, 'where e.user_id = (select auth.uid()) and e.active limit 1)',
                          'where e.user_id = (select auth.uid()) and e.active and firm_has_director(e.firm_id) limit 1)');
  if patched = def then raise exception 'patch failed: shop_demand'; end if;
  execute patched;
end $$;
