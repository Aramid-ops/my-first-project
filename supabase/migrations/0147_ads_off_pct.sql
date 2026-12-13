-- §154. 📣 Գովազդում (և Live-ի «Առաջարկ»-ում) ապրանքի 🏷 զեղչը՝ «−N%» նկարի վրա
-- ads_for-ը ստանում է off_pct (միայն ապրանքի գովազդի և գործող զեղչի դեպքում)

drop function if exists ads_for(text, text, integer);

create function ads_for(p_place text, p_q text default null, p_limit integer default 3)
returns table (id uuid, firm_id uuid, firm_name text, firm_logo text, target text, title text, image_url text, product_id uuid, category text, off_pct integer)
language sql stable security definer set search_path = public
as $$
  with me as (
    select s.id, s.kind from shops s join shop_members m on m.shop_id = s.id where m.user_id = (select auth.uid()) limit 1
  ), k as (select search_skeleton(coalesce(p_q, '')) as key), c as (
    select a.*, f.name as fname, f.logo_url, ad_cats(a) as cats
    from ad_campaigns a join firms f on f.id = a.firm_id
    where a.kind = 'show' and a.status = 'active' and a.spent + a.price <= a.budget
      and f.status = 'active' and (p_place <> 'trusted' or f.verified)
      and (p_place <> 'suppliers' or not exists (select 1 from shop_firm_links l, me where l.shop_id = me.id and l.firm_id = a.firm_id))
      and (a.daily_cap is null or (select count(*) from ad_views v where v.campaign_id = a.id and v.day = am_today() and v.place <> 'click') * a.price + a.price <= a.daily_cap)
  )
  select c.id, c.firm_id, c.fname, c.logo_url, c.target,
    case c.target when 'product' then p.name when 'category' then c.category else c.fname end,
    coalesce(c.image_url, p.image_url, c.logo_url), c.product_id, c.category,
    case when c.target = 'product' and p.sale_price is not null and p.sale_until > now() and p.price > 0 and p.sale_price < p.price
      then round(100 * (p.price - p.sale_price) / p.price)::int end
  from c cross join k left join products p on p.id = c.product_id
  order by
    (case when length(k.key) >= 2 and exists (select 1 from products x where x.firm_id = c.firm_id and x.deleted_at is null
        and (c.target <> 'product' or x.id = c.product_id) and (c.target <> 'category' or x.category = c.category)
        and x.search_key like '%' || k.key || '%') then 100 else 0 end
     + 50 * coalesce((select max(i.w) from shop_interests i join me on me.id = i.shop_id where i.category = any(c.cats)), 0)
     + 20 * coalesce((select max(ki.w) from kind_interests ki join me on me.kind = ki.kind where ki.category = any(c.cats)), 0)
     - case when exists (select 1 from ad_views v where v.campaign_id = c.id and v.user_id = (select auth.uid()) and v.place = p_place and v.day = am_today()) then 30 else 0 end
    ) desc,
    random()
  limit greatest(1, least(p_limit, 10))
$$;

revoke execute on function ads_for(text, text, integer) from public, anon;
grant execute on function ads_for(text, text, integer) to authenticated;
