-- SPEC §106. 🚩 Բողոքի մատյան. բողոքում է միայն գնորդը (խանութ/ռեստորան…) և միայն իրեն առաքված ապրանքից;
-- նկարն ու պատճառը՝ պարտադիր; անանուն (մատակարարը չի տեսնում); տեսնում են գնորդի անդամները և հարթակի ադմինը։
alter table health_complaints add column if not exists shop_id uuid references shops(id) on delete cascade;

drop policy if exists health_complaints_read on health_complaints;
create policy health_complaints_read on health_complaints for select to authenticated
  using (user_id = (select auth.uid()) or is_platform_admin()
         or shop_id in (select shop_id from shop_members where user_id = (select auth.uid())));

drop function if exists submit_health_complaint(text, text, text);

-- գնորդի ստացած ապրանքները (բողոքի համար ընտրելու)
create or replace function my_received_products()
returns table (product_id uuid, name text, sku text, unit text, firm_name text, last_at date)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.sku, p.unit, f.name, max(o.delivery_date)
  from orders o join order_items i on i.order_id = o.id join products p on p.id = i.product_id join firms f on f.id = p.firm_id
  where o.status = 'delivered' and o.shop_id in (select shop_id from shop_members where user_id = auth.uid())
  group by p.id, p.name, p.sku, p.unit, f.name
  order by max(o.delivery_date) desc, p.name
$$;
revoke execute on function my_received_products() from public, anon;
grant execute on function my_received_products() to authenticated;

create or replace function submit_complaint(p_product uuid, p_reason text, p_photo text) returns text
language plpgsql security definer set search_path = public as $$
declare sid uuid; pname text;
begin
  select m.shop_id into sid from shop_members m
    where m.user_id = auth.uid()
      and exists (select 1 from orders o join order_items i on i.order_id = o.id
                  where o.shop_id = m.shop_id and o.status = 'delivered' and i.product_id = p_product)
    limit 1;
  if sid is null then raise exception 'Բողոքել կարող է միայն գնորդը և միայն իրեն առաքված ապրանքից'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  if coalesce(trim(p_photo), '') = '' then raise exception 'Կցեք նկար'; end if;
  if exists (select 1 from health_complaints where shop_id = sid and product_id = p_product and status = 'open') then
    raise exception 'Այս ապրանքից արդեն բաց բողոք ունեք';
  end if;
  if (select count(*) from health_complaints where shop_id = sid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Օրական առավելագույնը 5 բողոք';
  end if;
  insert into health_complaints (product_id, shop_id, reason, photo_url) values (p_product, sid, trim(p_reason), trim(p_photo));
  select name into pname from products where id = p_product;
  perform push_to_users(array(select user_id from platform_admins), '🚩 Բողոք որակից', pname, '{}'::jsonb);
  return pname;
end $$;
revoke execute on function submit_complaint(uuid, text, text) from public, anon;
grant execute on function submit_complaint(uuid, text, text) to authenticated;

-- ադմինի ցանկում՝ ով է բողոքել (գնորդը)
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('admin_health_queue()'::regprocedure); d0 := d;
  d := replace(d, '''reason'', h.reason,', '''reason'', h.reason, ''shop'', (select name from shops where id = h.shop_id),');
  if d = d0 then raise exception 'admin_health_queue: patch failed'; end if;
  execute d;
end $$;
