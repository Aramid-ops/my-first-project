-- §72. Որոնում ըստ դիրքի. ապրանքների որոնման «Լավագույն»-ում բարձր դիրքի մատակարարը՝ առաջինը
-- (մատակարարների և խանութների ցանկերը դասավորվում են հավելվածում)
create or replace function market_search(q text, p_sort text default 'best', max_rows int default 40)
returns table (
  product_id uuid, firm_id uuid, firm_name text, firm_logo text, sku text, name text, unit text, pack_note text,
  price numeric, in_stock boolean, sold numeric, link_status text,
  manager_name text, manager_phone text, serves_district boolean, distance_km numeric)
language sql stable security definer set search_path = public as $$
  with me as (
    select s.* from shops s join shop_members m on m.shop_id = s.id where m.user_id = (select auth.uid()) limit 1
  ), k as (
    select search_skeleton(q) as key, upper(regexp_replace(q, '\s', '', 'g')) as code
  ), hits as (
    select p.*, f.name as fname, f.logo_url, f.base_lat, f.base_lng,
      (case
         when p.sku = k.code then 100
         when p.sku like k.code || '%' and length(k.code) >= 2 then 50
         when p.search_key like k.key || '%' then 30
         when p.search_key like '% ' || k.key || '%' then 25
         when p.search_key like '%' || k.key || '%' then 15
         else 0
       end + 10 * word_similarity(k.key, p.search_key))::real as score
    from products p join firms f on f.id = p.firm_id cross join k
    where length(k.key) >= 1 and exists (select 1 from me) and (
        p.sku = k.code
        or (length(k.code) >= 2 and p.sku like k.code || '%')
        or p.search_key like k.key || '%'
        or p.search_key like '% ' || k.key || '%'
        or (length(k.key) >= 3 and p.search_key like '%' || k.key || '%')
        or (length(k.key) >= 3 and k.key <% p.search_key))
    order by score desc
    limit 300
  ), rows as (
    select h.id, h.firm_id, h.fname, h.logo_url, h.sku, h.name, h.unit::text, h.pack_note, h.in_stock, h.score,
      -- միացած խանութը տեսնում է իր գինը, մնացածը՝ ֆիրմայի ընդհանուր գինը
      case when l.status = 'active' then price_for(me.id, h.id) else h.price end as price,
      coalesce((select sum(oi.qty) from order_items oi join orders o on o.id = oi.order_id
                where oi.product_id = h.id and o.created_at > now() - interval '90 days' and o.status <> 'returned'), 0) as sold,
      l.status as link_status,
      coalesce(l.manager_id, district_manager(h.firm_id, me.district)) as mgr,
      exists (select 1 from employees e where e.firm_id = h.firm_id and e.role = 'manager' and e.active and me.district = any(e.districts))
        or exists (select 1 from shop_firm_links l2 join shops s2 on s2.id = l2.shop_id
                   where l2.firm_id = h.firm_id and l2.status = 'active' and s2.district = me.district)
        -- ֆիրմայի նշած առաքման տարածքը (թաղամաս կամ «Ամբողջ Երևան»)
        or exists (select 1 from firms ff where ff.id = h.firm_id
                   and (me.district = any(ff.service_areas) or ('Ամբողջ Երևան' = any(ff.service_areas) and coalesce(me.city, 'Երևան') = 'Երևան'))) as serves,
      km_between(me.lat, me.lng, h.base_lat, h.base_lng) as km,
      level_of(coalesce((select sc.points from scores sc where sc.kind = 'firm' and sc.id = h.firm_id), setting_int('points', 'start')) + firm_brought(h.firm_id)) as lvl
    from hits h cross join me
    left join shop_firm_links l on l.firm_id = h.firm_id and l.shop_id = me.id
  )
  select r.id, r.firm_id, r.fname, r.logo_url, r.sku, r.name, r.unit, r.pack_note, r.price, r.in_stock, r.sold, r.link_status,
    e.name, e.phone, r.serves, round(r.km::numeric, 1)
  from rows r left join employees e on e.id = r.mgr
  order by
    r.in_stock desc,
    case when p_sort = 'cheap' then r.price end asc,
    case when p_sort = 'expensive' then r.price end desc,
    case when p_sort = 'near' then (not r.serves)::int end asc,
    case when p_sort = 'near' then r.km end asc nulls last,
    case when p_sort = 'popular' then r.sold end desc,
    -- §72. «Լավագույն»՝ ուժեղ համընկնումների մեջ բարձր դիրքի մատակարարը՝ առաջինը
    case when p_sort = 'best' then (r.score >= 25)::int end desc,
    case when p_sort = 'best' then r.lvl end desc,
    r.score desc, r.price asc
  limit greatest(1, least(max_rows, 100))
$$;
revoke execute on function market_search(text, text, int) from public, anon;
grant execute on function market_search(text, text, int) to authenticated;
