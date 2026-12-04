-- SPEC §61. Live շուկա՝ մեծ դիտում. նկար, լոգո, «💬 Գրել» անմիջապես գրառումից։

-- 1. Նկար (ըստ ցանկության)՝ միայն մեր «media» պահոցից
alter table supply_requests add column if not exists photo_url text
  check (photo_url ~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/media/');
alter table supplier_deals add column if not exists photo_url text
  check (photo_url ~ '^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/media/');

-- 2. Ժապավենները՝ նկարով և խանութի լոգոյով (անունի պես՝ միայն մատակարարին և խանութին ինքն իրեն)
drop function if exists live_requests();
create function live_requests()
returns table (id uuid, text text, category text, price_hint numeric, created_at timestamptz,
               shop_name text, district text, phone text, mine boolean, my_offer text, offers int, qty numeric, unit text, blocked boolean,
               photo_url text, shop_logo text)
language sql stable security definer set search_path = public as $$
  with me as (select (select e.firm_id from employees e where e.user_id = (select auth.uid()) and e.active limit 1) as firm_id,
                     (select m.shop_id from shop_members m where m.user_id = (select auth.uid()) limit 1) as shop_id)
  select r.id, r.text, r.category, r.price_hint, r.created_at,
    case when me.firm_id is not null or r.shop_id = me.shop_id then s.name end,
    s.district,
    case when me.firm_id is not null and s.listed then s.phone end,
    r.shop_id = me.shop_id,
    (select o.text from supply_offers o where o.request_id = r.id and o.firm_id = me.firm_id),
    (select count(*)::int from supply_offers o where o.request_id = r.id),
    r.qty, r.unit,
    exists (select 1 from shop_firm_links l where l.shop_id = r.shop_id and l.firm_id = me.firm_id and l.blocked),
    r.photo_url,
    case when me.firm_id is not null or r.shop_id = me.shop_id then s.logo_url end
  from supply_requests r join shops s on s.id = r.shop_id cross join me
  where r.status = 'open' and r.created_at > now() - interval '30 days' and (select auth.uid()) is not null
  order by r.created_at desc
  limit 200
$$;
revoke execute on function live_requests() from public, anon;
grant execute on function live_requests() to authenticated;

drop function if exists live_deals();
create function live_deals()
returns table (id uuid, firm_id uuid, firm_name text, firm_logo text, text text, category text, price numeric,
               created_at timestamptz, employee_name text, phone text, mine boolean, interested boolean, interests int, qty numeric, unit text, audience text,
               photo_url text)
language sql stable security definer set search_path = public as $$
  with me as (select (select e.firm_id from employees e where e.user_id = (select auth.uid()) and e.active limit 1) as firm_id,
                     (select m.shop_id from shop_members m where m.user_id = (select auth.uid()) limit 1) as shop_id)
  select d.id, d.firm_id, f.name, f.logo_url, d.text, d.category, d.price, d.created_at,
    e.name, coalesce(e.phone, f.phone),
    d.firm_id = me.firm_id,
    exists (select 1 from deal_interests i where i.deal_id = d.id and i.shop_id = me.shop_id),
    case when d.firm_id = me.firm_id then (select count(*)::int from deal_interests i where i.deal_id = d.id) end,
    d.qty, d.unit, d.audience, d.photo_url
  from supplier_deals d join firms f on f.id = d.firm_id left join employees e on e.id = d.employee_id cross join me
  where d.status = 'open' and d.created_at > now() - interval '30 days' and (select auth.uid()) is not null
    and (d.audience = 'all' or d.firm_id = me.firm_id
         or exists (select 1 from shop_firm_links l where l.firm_id = d.firm_id and l.shop_id = me.shop_id and l.status = 'active'))
  order by d.created_at desc
  limit 200
$$;
revoke execute on function live_deals() from public, anon;
grant execute on function live_deals() to authenticated;

-- 3. «💬 Գրել» գրառումից. բացում է անձնական չաթ առաջին հաղորդագրությամբ (կողմերը կարող են իրար չճանաչել)
--   p_kind = 'request'՝ մատակարարի աշխատողը գրում է խանութին (եթե խանութը նրան սև ցուցակում չի դրել)
--   p_kind = 'deal'   ՝ խանութը գրում է առաջարկը դրած աշխատողին (եթե առաջարկը իրեն տեսանելի է)
create or replace function live_chat(p_kind text, p_id uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := (select auth.uid());
  e employees;
  r supply_requests;
  d supplier_deals;
  sid uuid;
  target uuid;
begin
  if uid is null then raise exception 'Մուտք գործեք'; end if;
  if p_kind = 'request' then
    select * into e from employees where user_id = uid and active and role <> 'driver' limit 1;
    if e.id is null then raise exception 'Միայն մատակարարի աշխատողը'; end if;
    select * into r from supply_requests where id = p_id and status = 'open';
    if r.id is null then raise exception 'Հարցումը փակված է'; end if;
    if exists (select 1 from shop_firm_links l where l.shop_id = r.shop_id and l.firm_id = e.firm_id and l.blocked) then
      raise exception 'Խանութը հասանելի չէ';
    end if;
    select m.user_id into target from shop_members m where m.shop_id = r.shop_id order by m.user_id limit 1;
    return chat_post(uid, target, e.name || ' · ' || (select name from firms where id = e.firm_id), (select name from shops where id = r.shop_id),
      '👋 Գրում եմ ձեր «' || r.text || '» հարցման մասին (🟢 Live շուկա)');
  elsif p_kind = 'deal' then
    select shop_id into sid from shop_members where user_id = uid limit 1;
    if sid is null then raise exception 'Միայն խանութը'; end if;
    select * into d from supplier_deals where id = p_id and status = 'open';
    if d.id is null then raise exception 'Առաջարկը փակված է'; end if;
    if d.audience = 'clients' and not exists (select 1 from shop_firm_links l where l.firm_id = d.firm_id and l.shop_id = sid and l.status = 'active') then
      raise exception 'Առաջարկը հասանելի չէ';
    end if;
    target := coalesce((select user_id from employees where id = d.employee_id and active),
                       (select user_id from employees where firm_id = d.firm_id and role = 'admin' and active and user_id is not null order by created_at limit 1));
    return chat_post(uid, target, (select name from shops where id = sid), (select name from firms where id = d.firm_id),
      '👋 Գրում եմ ձեր «' || d.text || '» առաջարկի մասին (🟢 Live շուկա)');
  end if;
  raise exception 'Սխալ հարցում';
end $$;
revoke execute on function live_chat(text, uuid) from public, anon;
grant execute on function live_chat(text, uuid) to authenticated;
