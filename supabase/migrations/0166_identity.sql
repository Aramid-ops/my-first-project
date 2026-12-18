-- §209. Նույնականացում երկու փուլով. անձնական (գրանցվելիս) և ֆիրմայի (ներսում)։
-- Գնորդի ֆիրման ստեղծվում է ներսից (`open_buyer_firm`). «Ես եմ տնօրենը» կամ «Հրավիրել տնօրենին կոդով»։
-- Կոդով եկողը դառնում է տնօրեն, ֆիրմա բացողը՝ աշխատող։ Գնորդի «Ստուգված»՝ ՀՎՀՀ, իրավ. անվանում, հասցե, ֆիրմայի հեռախոս և փոստ։

-- 1. Տնօրենի հրավերի կոդ (48 ժամ)
alter table businesses add column if not exists director_code text unique;
alter table businesses add column if not exists director_code_expires timestamptz;

-- 2. Գնորդի «Ստուգված» կետերը (լոգոն և քարտեզը՝ ոչ պարտադիր)
update platform_settings set value = jsonb_set(value, '{shop}', '["tax_id", "legal_name", "address", "phone", "email"]') where key = 'shield';
do $$
declare
  src text := pg_get_functiondef('public.shield_items(text,uuid)'::regprocedure);
  old text := $o$when 'address' then exists (select 1 from firms where id = p_id and coalesce(base_address, address, '') <> '')$o$;
  new text := $n$when 'address' then case p_kind
      when 'shop' then exists (select 1 from shops where id = p_id and coalesce(address, '') <> '')
      else exists (select 1 from firms where id = p_id and coalesce(base_address, address, '') <> '') end
    when 'email' then exists (select 1 from shops where id = p_id and coalesce(email, '') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')$n$;
begin
  if position(old in src) = 0 then raise exception 'shield_items: չգտնվեց տեղը'; end if;
  execute replace(src, old, new);
end $$;

-- 3. Գրանցում հրավերի կոդով. բիզնեսի աշխատողի/տնօրենի կոդն էլ է ընդունվում (միանում է մուտքից հետո՝ accept_invite)
create or replace function public.check_invite_code(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees where invite_code = trim(p_code) and user_id is null and (invite_expires_at is null or invite_expires_at > now()))
    or exists (select 1 from business_staff where invite_code = trim(p_code) and user_id is null and invite_expires_at > now())
    or exists (select 1 from businesses where director_code = trim(p_code) and director_code_expires > now())
$$;

do $$
declare
  src text := pg_get_functiondef('public.handle_new_user'::regproc);
  old text := $o$if not found then raise exception 'Հրավերի կոդը սխալ է կամ ժամկետն անցել է (48 ժամ)'; end if;$o$;
  new text := $n$if not found and not check_invite_code(m->>'code') then raise exception 'Հրավերի կոդը սխալ է կամ ժամկետն անցել է (48 ժամ)'; end if;$n$;
begin
  if position(old in src) = 0 then raise exception 'handle_new_user: չգտնվեց տեղը'; end if;
  execute replace(src, old, new);
end $$;

-- Գրանցվելիս գնորդի խանութ այլևս չի ստեղծվում (ֆիրման՝ ներսից, open_buyer_firm)
do $$
declare
  src text := pg_get_functiondef('public.handle_new_user'::regproc);
  a int := position($o$if k = 'shop' and$o$ in src);
  b int := position($o$elsif k = 'manager'$o$ in src);
begin
  if a = 0 or b = 0 then raise exception 'handle_new_user: shop ճյուղը չգտնվեց'; end if;
  execute substr(src, 1, a - 1) || $s$if k = 'manager'$s$ || substr(src, b + length($s$elsif k = 'manager'$s$));
end $$;

-- 4. Տնօրենի կոդը accept_invite-ում. նորը՝ տնօրեն (բոլոր կետերի անդամ), ֆիրմա բացողը՝ աշխատող առաջին կետում
do $$
declare
  src text := pg_get_functiondef('public.accept_invite(text)'::regprocedure);
  old text := $o$  select * into bs from business_staff where invite_code = trim(p_code) and user_id is null;$o$;
  new text := $n$  select * into biz from businesses where director_code = trim(p_code) and director_code_expires > now();
  if biz.id is not null then
    if biz.owner = auth.uid() then raise exception 'Սա ձեր իսկ կոդն է. տվեք այն տնօրենին'; end if;
    update businesses set owner = auth.uid(), director_code = null, director_code_expires = null where id = biz.id;
    insert into shop_members (shop_id, user_id) select id, auth.uid() from shops where business_id = biz.id on conflict do nothing;
    delete from shop_members m using shops s where s.id = m.shop_id and s.business_id = biz.id and m.user_id = biz.owner;
    insert into business_staff (business_id, user_id, role, name, place_id)
      select biz.id, biz.owner, 'worker', _star_name('user', biz.owner), s.id from shops s
      where s.business_id = biz.id and not s.is_warehouse and s.archived_at is null order by s.created_at limit 1
      returning * into bs;
    if bs.id is not null then perform _worker_membership(bs, true); end if;
    perform push_to_users(array[biz.owner], '👑 Տնօրենը միացավ', biz.name, '{}'::jsonb);
    return biz.name;
  end if;
  select * into bs from business_staff where invite_code = trim(p_code) and user_id is null;$n$;
begin
  if position(old in src) = 0 then raise exception 'accept_invite: չգտնվեց տեղը'; end if;
  src := replace(src, old, new);
  src := replace(src, E'declare\n', E'declare\n  biz businesses;\n');
  execute src;
end $$;

-- 5. Գնորդի ֆիրմայի բացում (ներսից)։ p_director=false → վերադարձնում է տնօրենի հրավերի կոդը
create or replace function public.open_buyer_firm(p_name text, p_kind text, p_district text, p_director boolean)
returns text language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid(); sid uuid; b uuid; c text; nm text := trim(coalesce(p_name, ''));
  m jsonb := (select coalesce(raw_user_meta_data, '{}') from auth.users where id = auth.uid());
begin
  if uid is null then raise exception 'Մուտք գործեք'; end if;
  if nm = '' then raise exception 'Գրեք անունը'; end if;
  if exists (select 1 from employees where user_id = uid and active) or exists (select 1 from shop_members where user_id = uid) then
    raise exception 'Դուք արդեն կցված եք ֆիրմայի';
  end if;
  insert into shops (name, kind, tax_id, city, district, email, contact_person)
    values (nm, nullif(p_kind, ''), '', 'Երևան', nullif(p_district, ''), (select email from auth.users where id = uid), nullif(m->>'name', ''))
    returning id into sid;
  insert into shop_members (shop_id, user_id) values (sid, uid);
  insert into businesses (owner, name) values (uid, nm) returning id into b;
  update shops set business_id = b where id = sid;
  -- §154. մենեջերի հրավերի հղումով գրանցվածը՝ միանալու հայտ
  if coalesce(m->>'mgr', '') ~ '^[0-9a-f-]{36}$' then
    insert into shop_firm_links (shop_id, firm_id, manager_id, status)
      select sid, e.firm_id, e.id, 'pending' from employees e join firms f on f.id = e.firm_id
      where e.id = (m->>'mgr')::uuid and e.active and e.role in ('admin', 'manager') and f.status in ('active', 'unclaimed')
      on conflict (shop_id, firm_id) do nothing;
  end if;
  if p_director then return null; end if;
  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from employees where invite_code = c) and not exists (select 1 from business_staff where invite_code = c)
      and not exists (select 1 from businesses where director_code = c);
  end loop;
  update businesses set director_code = c, director_code_expires = now() + interval '48 hours' where id = b;
  return c;
end $$;
revoke all on function public.open_buyer_firm(text, text, text, boolean) from public, anon;
grant execute on function public.open_buyer_firm(text, text, text, boolean) to authenticated;

-- Տնօրենի կոդը նորից (կամ թարմացնել)՝ ֆիրմա բացողը, քանի դեռ տնօրեն չի եկել
create or replace function public.director_code(p_business uuid) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not is_business_owner(p_business) then raise exception 'Չեք կարող'; end if;
  select director_code into c from businesses where id = p_business and director_code_expires > now();
  return c;
end $$;
revoke all on function public.director_code(uuid) from public, anon;
grant execute on function public.director_code(uuid) to authenticated;

-- 6. start_my_place-ը այժմ՝ միայն մատակարարի ֆիրմայի համար (գնորդինը՝ open_buyer_firm)
create or replace function public.start_my_place(p_kind text, p_name text)
returns void language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); fid uuid; nm text := trim(p_name);
  person text := coalesce((select name from employees where former_user_id = uid order by left_at desc nulls last limit 1), nm);
begin
  if uid is null or coalesce(nm, '') = '' then raise exception 'Գրեք անունը'; end if;
  if p_kind <> 'firm' then raise exception 'Ընտրեք ֆիրմա'; end if;
  if exists (select 1 from employees where user_id = uid and active) or exists (select 1 from shop_members where user_id = uid) then
    raise exception 'Դուք արդեն կցված եք ֆիրմայի կամ գնորդի';
  end if;
  insert into firms (name, status) values (nm, 'unclaimed') returning id into fid;
  insert into employees (firm_id, user_id, name, role) values (fid, uid, person, 'manager');
end $$;

-- 7. Live շուկա. մատակարարը տեսնում է՝ գնորդը նույնականացված է, թե ոչ («⏳»)
drop function if exists public.live_requests();
create function public.live_requests()
returns table(id uuid, text text, category text, price_hint numeric, created_at timestamptz, shop_name text, district text, phone text, mine boolean,
  my_offer text, offers integer, qty numeric, unit text, blocked boolean, photo_url text, shop_logo text, hidden boolean, verified boolean)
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
    r.hidden,
    is_verified('shop', r.shop_id)
  from supply_requests r join shops s on s.id = r.shop_id cross join me
  where r.status = 'open' and (select auth.uid()) is not null
  order by r.created_at desc
  limit 200
$$;
revoke all on function public.live_requests() from public, anon;
grant execute on function public.live_requests() to authenticated;

-- 8. Հասկանալի պատճառ, երբ հայտ/պատվեր չի թողնում
create or replace function public._need_verified(p_kind text, p_id uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if p_id is not null and not is_verified(p_kind, p_id) then
    if p_kind = 'shop' then
      raise exception 'Նախ նույնականացրեք ֆիրման («👤 Ես» → Ֆիրմայի նույնականացում). մատակարարը ֆակտուրայի համար պետք է ձեր ՀՎՀՀ-ն';
    end if;
    raise exception 'Նախ անցեք նույնականացումը («👤 Ես» էջ)';
  end if;
end $$;
