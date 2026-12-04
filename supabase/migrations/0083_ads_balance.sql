-- §73. Վճարովի գովազդ (Wildberries-ի ձևով)
-- Ակտիվացումը՝ 30 000 ֏ (ադմինը փոխում է), ամբողջը (հարկը հանած) նստում է ֆիրմայի 📣 գովազդի բալանսին։
-- Բալանսը ծախսվում է միայն գովազդի վրա (7/14/30 օր)։ Լիցքավորում՝ բանկով → «Վճարել եմ» → ադմինը հաստատում է։
-- Գովազդվողը երևում է առաջինը (նշան չկա). 📣 → ✓ ստուգված → դիրք → մոտիկ → այբբենական։

-- 1. Կարգավորումներ
insert into platform_settings (key, value) values
  ('ads', '{"activation_fee":30000,"tax_pct":0,"days_7":5000,"days_14":9000,"days_30":15000}')
on conflict (key) do nothing;

create or replace function admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if p_key not in ('points', 'levels', 'shield', 'heart', 'ads') then raise exception 'Անհայտ կարգավորում'; end if;
  if p_key = 'levels' and jsonb_typeof(p_value) <> 'array' then raise exception 'Դիրքերը՝ թվերի ցանկ'; end if;
  if p_key <> 'levels' and jsonb_typeof(p_value) <> 'object' then raise exception 'Սխալ ձևաչափ'; end if;
  if p_key = 'ads' and coalesce((p_value ->> 'tax_pct')::numeric, 0) not between 0 and 100 then raise exception 'Հարկը՝ 0–100 %%'; end if;
  update platform_settings set value = p_value, updated_at = now() where key = p_key;
end $$;

-- 2. Բալանսի շարժեր (բալանսը = գումարը)։ Գրում են միայն ֆունկցիաները
create table if not exists ad_moves (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms(id) on delete cascade,
  delta numeric(12, 0) not null,
  reason text not null check (reason in ('activation', 'topup', 'ad')),
  days int,
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid()
);
create index if not exists ad_moves_firm on ad_moves (firm_id, created_at desc);
alter table ad_moves enable row level security;
drop policy if exists ad_moves_read on ad_moves;
create policy ad_moves_read on ad_moves for select to authenticated using (is_firm_admin(firm_id) or is_platform_admin());

-- 3. Լիցքավորման հայտեր
create table if not exists ad_topups (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms(id) on delete cascade,
  amount numeric(12, 0) not null check (amount > 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  created_by uuid default auth.uid(),
  decided_at timestamptz
);
create unique index if not exists ad_topups_one_pending on ad_topups (firm_id) where status = 'pending';
alter table ad_topups enable row level security;
drop policy if exists ad_topups_read on ad_topups;
create policy ad_topups_read on ad_topups for select to authenticated using (is_firm_admin(firm_id) or is_platform_admin());
revoke all on ad_moves, ad_topups from anon, authenticated;
grant select on ad_moves, ad_topups to authenticated;

create or replace function ad_balance(p_firm uuid) returns numeric
language sql stable security definer set search_path = public as $$
  select case when is_firm_admin(p_firm) or is_platform_admin()
    then coalesce((select sum(delta) from ad_moves where firm_id = p_firm), 0) end
$$;
revoke execute on function ad_balance(uuid) from public, anon;
grant execute on function ad_balance(uuid) to authenticated;

-- ներքին. մուտք բալանսին՝ հարկը հանած
create or replace function ad_credit(p_firm uuid, p_gross numeric, p_reason text) returns numeric
language plpgsql security definer set search_path = public as $$
declare net numeric := round(p_gross * (100 - coalesce((select (value ->> 'tax_pct')::numeric from platform_settings where key = 'ads'), 0)) / 100);
begin
  if net > 0 then insert into ad_moves (firm_id, delta, reason) values (p_firm, net, p_reason); end if;
  return net;
end $$;
revoke execute on function ad_credit(uuid, numeric, text) from public, anon, authenticated;

-- 4. Ակտիվացում → ամբողջ վճարը՝ բալանսին (մեկ անգամ)
create or replace function firms_activation_credit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.verified and not coalesce(old.verified, false)
     and not exists (select 1 from ad_moves where firm_id = new.id and reason = 'activation') then
    perform ad_credit(new.id, setting_int('ads', 'activation_fee'), 'activation');
  end if;
  return new;
end $$;
drop trigger if exists firms_activation_credit on firms;
create trigger firms_activation_credit after update of verified on firms for each row execute function firms_activation_credit();

-- 5. Լիցքավորում. ղեկավարը նշում է գումարը («Վճարել եմ»), ադմինը հաստատում է
create or replace function request_ad_topup(p_amount numeric) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or not is_firm_admin(me.firm_id) then raise exception 'Միայն ֆիրմայի ղեկավարը'; end if;
  if p_amount is null or p_amount < 1000 or p_amount > 10000000 then raise exception 'Գումարը՝ 1 000 – 10 000 000 ֏'; end if;
  if exists (select 1 from ad_topups where firm_id = me.firm_id and status = 'pending') then raise exception 'Նախորդ լիցքավորումը դեռ ստուգվում է'; end if;
  insert into ad_topups (firm_id, amount) values (me.firm_id, round(p_amount));
  perform push_to_users(array(select user_id from platform_admins), '🏦 Ստուգեք փոխանցումը', '📣 Գովազդի լիցքավորում', '{}'::jsonb);
end $$;
revoke execute on function request_ad_topup(numeric) from public, anon;
grant execute on function request_ad_topup(numeric) to authenticated;

create or replace function pending_ad_topups()
returns table (id uuid, firm_id uuid, firm_name text, firm_code text, tax_id text, amount numeric, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.id, t.firm_id, f.name, f.code, f.tax_id, t.amount, t.created_at
  from ad_topups t join firms f on f.id = t.firm_id
  where t.status = 'pending' and is_platform_admin()
  order by t.created_at
$$;
revoke execute on function pending_ad_topups() from public, anon;
grant execute on function pending_ad_topups() to authenticated;

create or replace function decide_ad_topup(p_id uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare t ad_topups; net numeric;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  update ad_topups set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now()
    where id = p_id and status = 'pending' returning * into t;
  if t.id is null then raise exception 'Հայտը չի գտնվել'; end if;
  if p_approve then
    net := ad_credit(t.firm_id, t.amount, 'topup');
    perform push_to_users(array(select user_id from employees where firm_id = t.firm_id and role = 'admin' and active and user_id is not null),
      '📣 Բալանսը լիցքավորված է', '+' || net || ' ֏', '{}'::jsonb);
  else
    perform push_to_users(array(select user_id from employees where firm_id = t.firm_id and role = 'admin' and active and user_id is not null),
      '📣 Փոխանցումը չգտանք', 'Ստուգեք կոդը և գումարը', '{}'::jsonb);
  end if;
end $$;
revoke execute on function decide_ad_topup(uuid, boolean) from public, anon;
grant execute on function decide_ad_topup(uuid, boolean) to authenticated;

-- 6. Գովազդի միացում բալանսից (7/14/30 օր). եթե արդեն միացված է՝ երկարացնում է
create or replace function buy_ad(p_days int) returns date
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  price int;
  bal numeric;
  till date;
begin
  if me.id is null or not is_firm_admin(me.firm_id) then raise exception 'Միայն ֆիրմայի ղեկավարը'; end if;
  if p_days not in (7, 14, 30) then raise exception 'Ընտրեք 7, 14 կամ 30 օր'; end if;
  price := setting_int('ads', 'days_' || p_days);
  if price <= 0 then raise exception 'Գինը դեռ նշված չէ'; end if;
  perform 1 from firms where id = me.firm_id for update;
  bal := coalesce((select sum(delta) from ad_moves where firm_id = me.firm_id), 0);
  if bal < price then raise exception 'Բալանսը բավարար չէ (% ֏)', bal; end if;
  insert into ad_moves (firm_id, delta, reason, days) values (me.firm_id, -price, 'ad', p_days);
  update firms set featured_until = greatest(coalesce(featured_until, current_date - 1), current_date - 1) + p_days
    where id = me.firm_id returning featured_until into till;
  return till;
end $$;
revoke execute on function buy_ad(int) from public, anon;
grant execute on function buy_ad(int) to authenticated;

-- 7. Որոնում. «Լավագույն»-ում՝ 📣 → ✓ ստուգված → դիրք → մոտիկ (ուժեղ համընկնումների մեջ)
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
      coalesce(f.featured_until >= current_date, false) as ad,
      (f.status = 'active' and f.verified) as checked,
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
    select h.id, h.firm_id, h.fname, h.logo_url, h.sku, h.name, h.unit::text, h.pack_note, h.in_stock, h.score, h.ad, h.checked,
      case when l.status = 'active' then price_for(me.id, h.id) else h.price end as price,
      coalesce((select sum(oi.qty) from order_items oi join orders o on o.id = oi.order_id
                where oi.product_id = h.id and o.created_at > now() - interval '90 days' and o.status <> 'returned'), 0) as sold,
      l.status as link_status,
      coalesce(l.manager_id, district_manager(h.firm_id, me.district)) as mgr,
      exists (select 1 from employees e where e.firm_id = h.firm_id and e.role = 'manager' and e.active and me.district = any(e.districts))
        or exists (select 1 from shop_firm_links l2 join shops s2 on s2.id = l2.shop_id
                   where l2.firm_id = h.firm_id and l2.status = 'active' and s2.district = me.district)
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
    case when p_sort = 'best' then (r.score >= 25)::int end desc,
    case when p_sort = 'best' then r.ad::int end desc,
    case when p_sort = 'best' then r.checked::int end desc,
    case when p_sort = 'best' then r.lvl end desc,
    case when p_sort = 'best' then r.serves::int end desc,
    r.score desc, r.price asc
  limit greatest(1, least(max_rows, 100))
$$;
revoke execute on function market_search(text, text, int) from public, anon;
grant execute on function market_search(text, text, int) to authenticated;
