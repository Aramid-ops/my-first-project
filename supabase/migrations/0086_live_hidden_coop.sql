-- §74.4. 🟢 Live շուկա՝ «🙈 Թաքցնել անունս» և չաթում «🤝 Համագործակցել»
-- Թաքնված հայտարարություն. անունը, լոգոն, հեռախոսը չեն երևում (միայն թաղամաս / ոլորտ)։ Չաթում էլ անունը թաքնված է,
-- մինչև մեկը առաջարկի «🤝 Համագործակցել», մյուսը ընդունի → անունները բացվում են և խանութից գնում է միանալու հայտ (ինչպես սովորական)։

alter table supply_requests add column if not exists hidden boolean not null default false;
alter table supplier_deals add column if not exists hidden boolean not null default false;

-- հում աղյուսակից թաքնվածը տեսնում է միայն տերը (այլապես shop_id / firm_id-ով կբացահայտվեր)
drop policy if exists supply_requests_read on supply_requests;
create policy supply_requests_read on supply_requests for select to authenticated using (
  is_shop_member(shop_id) or (not hidden and (select (my_employee()).id) is not null and (status = 'open' or created_at > now() - interval '30 days')));
drop policy if exists supplier_deals_read on supplier_deals;
create policy supplier_deals_read on supplier_deals for select to authenticated using (
  firm_id = (select (my_employee()).firm_id)
  or (not hidden and (audience = 'all'
      or exists (select 1 from shop_firm_links l where l.firm_id = supplier_deals.firm_id and l.status = 'active' and is_shop_member(l.shop_id)))));

-- Չաթի թաքնված անունները. իրականները պահվում են առանձին (ոչ ոք չի կարդում), բացվում են համագործակցելիս
alter table conversations add column if not exists hidden boolean not null default false;
create table if not exists conversation_real_names (
  conversation_id uuid primary key references conversations(id) on delete cascade,
  a_name text, b_name text
);
alter table conversation_real_names enable row level security;
revoke all on conversation_real_names from anon, authenticated;

-- Նոր չաթ Live-ից. եթե p_to_anon տրված է (թաքնված հայտարարություն)՝ ստացողի անունը թաքցնում ենք
create or replace function chat_post_live(from_user uuid, to_user uuid, from_name text, to_name text, to_anon text, body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  x uuid := least(from_user, to_user);
  y uuid := greatest(from_user, to_user);
  fresh boolean;
  cid uuid;
begin
  fresh := not exists (select 1 from conversations where a = x and b = y);
  cid := chat_post(from_user, to_user, from_name, coalesce(to_anon, to_name), body);
  if fresh and to_anon is not null and cid is not null then
    update conversations set hidden = true where id = cid;
    insert into conversation_real_names values (cid, case when x = from_user then from_name else to_name end, case when y = from_user then from_name else to_name end)
      on conflict (conversation_id) do nothing;
  end if;
  return cid;
end $$;
revoke execute on function chat_post_live(uuid, uuid, text, text, text, text) from public, anon, authenticated;

drop function if exists live_requests();
create function live_requests()
returns table (id uuid, text text, category text, price_hint numeric, created_at timestamptz,
               shop_name text, district text, phone text, mine boolean, my_offer text, offers int, qty numeric, unit text, blocked boolean,
               photo_url text, shop_logo text, hidden boolean)
language sql stable security definer set search_path = public as $$
  with me as (select (select e.firm_id from employees e where e.user_id = (select auth.uid()) and e.active limit 1) as firm_id,
                     (select m.shop_id from shop_members m where m.user_id = (select auth.uid()) limit 1) as shop_id)
  select r.id, r.text, r.category, r.price_hint, r.created_at,
    case when r.shop_id = me.shop_id or (me.firm_id is not null and not r.hidden) then s.name end,
    s.district,
    case when me.firm_id is not null and s.listed and not r.hidden then s.phone end,
    r.shop_id = me.shop_id,
    (select o.text from supply_offers o where o.request_id = r.id and o.firm_id = me.firm_id),
    (select count(*)::int from supply_offers o where o.request_id = r.id),
    r.qty, r.unit,
    exists (select 1 from shop_firm_links l where l.shop_id = r.shop_id and l.firm_id = me.firm_id and l.blocked),
    r.photo_url,
    case when r.shop_id = me.shop_id or (me.firm_id is not null and not r.hidden) then s.logo_url end,
    r.hidden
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
               photo_url text, hidden boolean)
language sql stable security definer set search_path = public as $$
  with me as (select (select e.firm_id from employees e where e.user_id = (select auth.uid()) and e.active limit 1) as firm_id,
                     (select m.shop_id from shop_members m where m.user_id = (select auth.uid()) limit 1) as shop_id)
  select d.id, case when vis then d.firm_id end, case when vis then f.name else '🙈 Մատակարար' || coalesce(' · ' || d.category, '') end, case when vis then f.logo_url end, d.text, d.category, d.price, d.created_at,
    case when vis then e.name end, case when vis then coalesce(e.phone, f.phone) end,
    d.firm_id = me.firm_id,
    exists (select 1 from deal_interests i where i.deal_id = d.id and i.shop_id = me.shop_id),
    case when d.firm_id = me.firm_id then (select count(*)::int from deal_interests i where i.deal_id = d.id) end,
    d.qty, d.unit, d.audience, d.photo_url, d.hidden
  from supplier_deals d join firms f on f.id = d.firm_id left join employees e on e.id = d.employee_id cross join me
  cross join lateral (select (not d.hidden or d.firm_id = me.firm_id) as vis) v
  where d.status = 'open' and d.created_at > now() - interval '30 days' and (select auth.uid()) is not null
    and (d.audience = 'all' or d.firm_id = me.firm_id
         or exists (select 1 from shop_firm_links l where l.firm_id = d.firm_id and l.shop_id = me.shop_id and l.status = 'active'))
  order by d.created_at desc
  limit 200
$$;
revoke execute on function live_deals() from public, anon;
grant execute on function live_deals() to authenticated;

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
    return chat_post_live(uid, target, e.name || ' · ' || (select name from firms where id = e.firm_id), (select name from shops where id = r.shop_id),
      case when r.hidden then '🙈 Խանութ · ' || coalesce((select district from shops where id = r.shop_id), '') end,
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
    return chat_post_live(uid, target, (select name from shops where id = sid), (select name from firms where id = d.firm_id),
      case when d.hidden then '🙈 Մատակարար' || coalesce(' · ' || d.category, '') end,
      '👋 Գրում եմ ձեր «' || d.text || '» առաջարկի մասին (🟢 Live շուկա)');
  end if;
  raise exception 'Սխալ հարցում';
end $$;
revoke execute on function live_chat(text, uuid) from public, anon;
grant execute on function live_chat(text, uuid) to authenticated;

-- Առաջարկ / «Հետաքրքրված եմ» թաքնված հայտարարության վրա՝ նույնպես թաքնված չաթ
create or replace function supply_offers_chat() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  r supply_requests := (select r from supply_requests r where r.id = new.request_id);
  e employees := (select e from employees e where e.id = new.employee_id);
begin
  perform chat_post_live(e.user_id, (select user_id from shop_members where shop_id = r.shop_id limit 1),
    e.name || ' · ' || (select name from firms where id = new.firm_id), (select name from shops where id = r.shop_id),
    case when r.hidden then '🙈 Խանութ · ' || coalesce((select district from shops where id = r.shop_id), '') end,
    '💼 Առաջարկ ձեր «' || r.text || '» հարցմանը. ' || new.text || coalesce(' · ' || trim_scale(new.price)::text || ' ֏', ''));
  return new;
end $$;

create or replace function deal_interests_chat() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  d supplier_deals := (select d from supplier_deals d where d.id = new.deal_id);
  e employees := (select e from employees e where e.id = d.employee_id);
begin
  perform chat_post_live((select user_id from shop_members where shop_id = new.shop_id limit 1), e.user_id,
    (select name from shops where id = new.shop_id), e.name || ' · ' || (select name from firms where id = d.firm_id),
    case when d.hidden then '🙈 Մատակարար' || coalesce(' · ' || d.category, '') end,
    '🙋 Հետաքրքրված եմ ձեր առաջարկով. «' || d.text || '»');
  return new;
end $$;

-- «Ով է հետաքրքրված» թաքնված առաջարկի տիրոջը՝ ինչպես առաջ (նա ինքն է տերը)

-- 🤝 Համագործակցություն չաթում (խանութ ↔ մատակարար)
create table if not exists coop_requests (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  from_user uuid not null references auth.users(id) on delete cascade,
  to_user uuid not null references auth.users(id) on delete cascade,
  shop_id uuid not null references shops(id) on delete cascade,
  firm_id uuid not null references firms(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index if not exists coop_requests_one_pending on coop_requests (conversation_id) where status = 'pending';
alter table coop_requests enable row level security;
revoke all on coop_requests from anon, authenticated;   -- միայն ֆունկցիաներով

-- ով է խանութը և ով՝ մատակարարը այս չաթում
create or replace function _coop_sides(p_conv uuid, out me uuid, out other uuid, out shop uuid, out firm uuid)
language plpgsql stable security definer set search_path = public as $$
declare c conversations; ms uuid; mf uuid; os uuid; ofi uuid;
begin
  select * into c from conversations where id = p_conv and (a = auth.uid() or b = auth.uid());
  if c.id is null then return; end if;
  me := auth.uid();
  other := case when c.a = me then c.b else c.a end;
  ms := (select shop_id from shop_members where user_id = me limit 1);
  mf := (select firm_id from employees where user_id = me and active and role <> 'driver' limit 1);
  os := (select shop_id from shop_members where user_id = other limit 1);
  ofi := (select firm_id from employees where user_id = other and active and role <> 'driver' limit 1);
  if ms is not null and ofi is not null then shop := ms; firm := ofi;
  elsif mf is not null and os is not null then shop := os; firm := mf;
  end if;
end $$;
revoke execute on function _coop_sides(uuid) from public, anon, authenticated;

create or replace function chat_coop_state(p_conv uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare s record; r coop_requests;
begin
  select * into s from _coop_sides(p_conv);
  if s.me is null or s.shop is null then return jsonb_build_object('can', false); end if;
  select * into r from coop_requests where conversation_id = p_conv order by created_at desc limit 1;
  return jsonb_build_object(
    'can', not exists (select 1 from shop_firm_links where shop_id = s.shop and firm_id = s.firm and status in ('active', 'pending') and archived_at is null)
           and coalesce(r.status, '') <> 'pending',
    'linked', exists (select 1 from shop_firm_links where shop_id = s.shop and firm_id = s.firm and status = 'active' and archived_at is null),
    'last', case when r.id is null then null else jsonb_build_object('id', r.id, 'status', r.status, 'mine', r.from_user = s.me) end);
end $$;
revoke execute on function chat_coop_state(uuid) from public, anon;
grant execute on function chat_coop_state(uuid) to authenticated;

create or replace function coop_propose(p_conv uuid) returns void
language plpgsql security definer set search_path = public as $$
declare s record;
begin
  select * into s from _coop_sides(p_conv);
  if s.me is null then raise exception 'Չաթը չի գտնվել'; end if;
  if s.shop is null then raise exception 'Համագործակցել կարող են խանութը և մատակարարը'; end if;
  if exists (select 1 from shop_firm_links where shop_id = s.shop and firm_id = s.firm and status in ('active', 'pending') and archived_at is null) then
    raise exception 'Արդեն համագործակցում եք (կամ հայտը սպասում է)';
  end if;
  begin
    insert into coop_requests (conversation_id, from_user, to_user, shop_id, firm_id) values (p_conv, s.me, s.other, s.shop, s.firm);
  exception when unique_violation then raise exception 'Առաջարկն արդեն ուղարկված է';
  end;
  insert into messages (conversation_id, sender, body) values (p_conv, s.me, '🤝 Առաջարկում եմ համագործակցել');
end $$;
revoke execute on function coop_propose(uuid) from public, anon;
grant execute on function coop_propose(uuid) to authenticated;

create or replace function coop_answer(p_id uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare r coop_requests; n conversation_real_names; mgr uuid;
begin
  update coop_requests set status = case when p_accept then 'accepted' else 'declined' end, decided_at = now()
    where id = p_id and status = 'pending' and to_user = auth.uid() returning * into r;
  if r.id is null then raise exception 'Առաջարկը չի գտնվել'; end if;
  if not p_accept then
    insert into messages (conversation_id, sender, body) values (r.conversation_id, auth.uid(), '✕ Համագործակցությունը մերժված է');
    return;
  end if;
  -- անունները բացվում են
  select * into n from conversation_real_names where conversation_id = r.conversation_id;
  if n.conversation_id is not null then
    update conversations set a_name = n.a_name, b_name = n.b_name, hidden = false where id = r.conversation_id;
    delete from conversation_real_names where conversation_id = r.conversation_id;
  end if;
  -- միանալու հայտ՝ ինչպես սովորական (մատակարարը ընդունում է)
  mgr := district_manager(r.firm_id, (select district from shops where id = r.shop_id));
  perform set_config('app.partnership', 'on', true);
  insert into shop_firm_links (shop_id, firm_id, manager_id, status)
    values (r.shop_id, r.firm_id, mgr, 'pending')
    on conflict (shop_id, firm_id) do update set status = 'pending', archived_at = null, manager_id = coalesce(shop_firm_links.manager_id, excluded.manager_id)
      where shop_firm_links.status <> 'active' or shop_firm_links.archived_at is not null;
  perform set_config('app.partnership', 'off', true);
  insert into messages (conversation_id, sender, body) values (r.conversation_id, auth.uid(), '✓ Համագործակցում ենք. միանալու հայտը ուղարկված է մատակարարին');
  perform push_to_users(
    array(select user_id from employees where firm_id = r.firm_id and active and user_id is not null and (role = 'admin' or id = mgr)),
    '🆕 Միանալու հայտ', (select name from shops where id = r.shop_id), jsonb_build_object('shopId', r.shop_id));
end $$;
revoke execute on function coop_answer(uuid, boolean) from public, anon;
grant execute on function coop_answer(uuid, boolean) to authenticated;
