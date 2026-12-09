-- SPEC §84. Հրավերներ.
--   1. join_by_code — կոդն ընդունելուց հետո ասում է՝ ուր միացավ (տեղը բացվում է)
--   3. code_invites — ուղղակի հրավեր մարդու P- կոդով («📨 Հրավերներ» քարտ + push)
--   5. «Հրավիրել» կրկին՝ նույն ակտիվ կոդը (invite_employee, business_invite)
--   8. my_sent_invites — հրավիրողը տեսնում է ⏳ / ✓ / ✕
--   2. my_places — ⇄ փոխարկիչի տեղերը

-- ───────────── 3. Ուղղակի հրավեր P- կոդով ─────────────
create table if not exists code_invites (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,      -- ում
  invite_code text not null,                                              -- 6 թիվ (employees / business_staff)
  title text not null,                                                    -- «Աթենք · պահեստի աշխատող · Ավան»
  created_by uuid not null default auth.uid() references auth.users(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now()
);
create index if not exists code_invites_user_idx on code_invites (user_id) where status = 'pending';
create index if not exists code_invites_creator_idx on code_invites (created_by);
alter table code_invites enable row level security;
drop policy if exists code_invites_read on code_invites;
create policy code_invites_read on code_invites for select to authenticated
  using (user_id = (select auth.uid()) or created_by = (select auth.uid()));
grant select on code_invites to authenticated;

-- Կոդի նկարագիրը (ով, որ դերով, որտեղ). null՝ եթե կոդը չկա կամ օգտագործված է
create or replace function _invite_info(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select jsonb_build_object('kind', 'business', 'name', b.name, 'role', bs.role, 'place_id', bs.place_id, 'place', s.name,
              'warehouse', coalesce(s.is_warehouse, false), 'expires_at', bs.invite_expires_at,
              'title', b.name || ' · ' || case bs.role when 'accountant' then 'հաշվետար' when 'storekeeper' then 'գլխավոր պահեստապետ'
                else case when s.is_warehouse then 'պահեստի աշխատող' else 'աշխատող' end end || coalesce(' · ' || s.name, ''))
       from business_staff bs join businesses b on b.id = bs.business_id left join shops s on s.id = bs.place_id
       where bs.invite_code = btrim(p_code) and bs.user_id is null),
    (select jsonb_build_object('kind', 'firm', 'name', f.name, 'role', e.role, 'expires_at', e.invite_expires_at,
              'title', f.name || ' · ' || case e.role when 'manager' then 'մենեջեր' when 'driver' then 'վարորդ' else coalesce(e.department, 'աշխատող') end)
       from employees e join firms f on f.id = e.firm_id
       where e.invite_code = btrim(p_code) and e.user_id is null and e.parked_user_id is null))
$$;
revoke execute on function _invite_info(text) from public, anon, authenticated;

-- ───────────── 1. Կոդով միանալ ─────────────
create or replace function join_by_code(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  c text := btrim(coalesce(p_code, ''));
  info jsonb;
begin
  if (select auth.uid()) is null then raise exception 'Մուտք գործեք'; end if;
  if c !~ '^\d{6}$' then raise exception 'Հրավերի կոդը 6 թիվ է'; end if;
  info := _invite_info(c);
  if info is null then raise exception 'Կոդը սխալ է կամ արդեն օգտագործված'; end if;
  if (info->>'expires_at')::timestamptz < now() then raise exception 'Հրավերի ժամկետը (48 ժամ) անցել է. խնդրեք նորը'; end if;
  perform accept_invite(c);
  update code_invites set status = 'accepted' where user_id = (select auth.uid()) and invite_code = c and status = 'pending';
  return info - 'expires_at';
end $$;
grant execute on function join_by_code(text) to authenticated;

-- Ուղարկել հրավերը մարդուն իր P- կոդով (կոդը պետք է լինի իմ ֆիրմայի/բիզնեսի)
create or replace function send_code_invite(p_person text, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := (select auth.uid());
  target uuid;
  info jsonb;
  ok boolean;
begin
  if uid is null then raise exception 'Մուտք գործեք'; end if;
  select user_id into target from user_codes where upper(code) = upper(btrim(p_person));
  if target is null then raise exception 'Այդ կոդով մարդ չկա (կոդը նման է P-12345)'; end if;
  if target = uid then raise exception 'Սա ձեր սեփական կոդն է'; end if;
  ok := exists (select 1 from employees e where e.invite_code = btrim(p_code) and e.user_id is null and has_perm('invite', e.firm_id))
     or exists (select 1 from business_staff bs where bs.invite_code = btrim(p_code) and bs.user_id is null
                and (is_business_owner(bs.business_id) or (business_role(bs.business_id) = 'storekeeper' and bs.role = 'worker')));
  if not ok then raise exception 'Հրավերի կոդը չի գտնվել կամ ձերը չէ'; end if;
  info := _invite_info(p_code);
  if (info->>'expires_at')::timestamptz < now() then raise exception 'Կոդի ժամկետն անցել է. ստացեք նորը'; end if;
  delete from code_invites where user_id = target and invite_code = btrim(p_code) and status = 'pending';
  insert into code_invites (user_id, invite_code, title) values (target, btrim(p_code), info->>'title');
  perform push_to_users(array[target], '📨 Հրավեր', info->>'title', jsonb_build_object('invite', true));
  return coalesce((select name from employees where user_id = target and active limit 1),
                  (select name from freelancers where user_id = target), (select name from driver_profiles where user_id = target), btrim(p_person));
end $$;
grant execute on function send_code_invite(text, text) to authenticated;

create or replace function answer_code_invite(p_id uuid, p_accept boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare ci code_invites;
begin
  select * into ci from code_invites where id = p_id and user_id = (select auth.uid()) and status = 'pending';
  if ci.id is null then raise exception 'Հրավերը չի գտնվել'; end if;
  if p_accept then return join_by_code(ci.invite_code); end if;
  update code_invites set status = 'declined' where id = ci.id;
  perform push_to_users(array[ci.created_by], '✕ Հրավերը մերժվեց', ci.title, '{}'::jsonb);
  return null;
end $$;
grant execute on function answer_code_invite(uuid, boolean) to authenticated;

-- ───────────── 5. Նույն ակտիվ կոդը ─────────────
create or replace function invite_employee(p_name text, p_role employee_role, p_department text default null, p_phone text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me employees := (select e from employees e where e.user_id = auth.uid() and e.active limit 1);
  code text;
begin
  if me.id is null or not has_perm('invite', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if p_role = 'admin' then raise exception 'Ղեկավար ավելացնել հնարավոր չէ այստեղից'; end if;
  -- նույն մարդուն (անուն + պաշտոն) կրկին՝ նույն ակտիվ կոդը
  select invite_code into code from employees
    where firm_id = me.firm_id and user_id is null and parked_user_id is null and invite_code is not null
      and role = p_role and lower(btrim(name)) = lower(btrim(p_name)) and department is not distinct from nullif(p_department, '')
      and (invite_expires_at is null or invite_expires_at > now())
    order by created_at desc limit 1;
  if code is not null then return code; end if;
  loop
    code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from employees where invite_code = code) and not exists (select 1 from business_staff where invite_code = code);
  end loop;
  insert into employees (firm_id, name, role, department, phone, invite_code, invite_expires_at)
    values (me.firm_id, p_name, p_role, nullif(p_department, ''), nullif(p_phone, ''), code, now() + interval '48 hours');
  return code;
end $$;

create or replace function business_invite(p_business uuid, p_role text, p_place uuid default null) returns text
language plpgsql security definer set search_path = public as $$
declare c text;
begin
  if not (is_business_owner(p_business) or (business_role(p_business) = 'storekeeper' and p_role = 'worker'
          and exists (select 1 from shops where id = p_place and is_warehouse))) then raise exception 'Միայն տնօրենը'; end if;
  if p_role not in ('accountant', 'storekeeper', 'worker') then raise exception 'Սխալ դեր'; end if;
  if p_role = 'worker' and not exists (select 1 from shops where id = p_place and business_id = p_business and archived_at is null) then raise exception 'Ընտրեք ճյուղը'; end if;
  if p_role <> 'worker' then p_place := null; end if;
  -- կրկին «Հրավիրել»՝ նույն ակտիվ կոդը
  select invite_code into c from business_staff
    where business_id = p_business and role = p_role and user_id is null and place_id is not distinct from p_place
      and invite_code is not null and invite_expires_at > now();
  if c is not null then return c; end if;
  loop
    c := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from employees where invite_code = c) and not exists (select 1 from business_staff where invite_code = c);
  end loop;
  delete from business_staff where business_id = p_business and role = p_role and user_id is null and place_id is not distinct from p_place;
  insert into business_staff (business_id, role, place_id, invite_code, invite_expires_at) values (p_business, p_role, p_place, c, now() + interval '48 hours');
  return c;
end $$;

-- ───────────── 8. Ուղարկված հրավերների կարգավիճակը ─────────────
-- status. pending ⏳ / accepted ✓ / expired ✕ / declined ✕ (վերջին 14 օրը)
create or replace function my_sent_invites()
returns table (title text, who text, code text, status text, expires_at timestamptz, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  with mine as (
    select e.firm_id from employees e where e.user_id = (select auth.uid()) and e.active and has_perm('invite', e.firm_id)
  ), inv as (
    -- ֆիրմայի կոդեր
    select f.name || ' · ' || case e.role when 'manager' then 'մենեջեր' when 'driver' then 'վարորդ' else coalesce(e.department, 'աշխատող') end as title,
      e.name as who, e.invite_code as code,
      case when e.user_id is not null then 'accepted' when e.invite_expires_at < now() then 'expired' else 'pending' end as status,
      e.invite_expires_at as expires_at, e.created_at
    from employees e join firms f on f.id = e.firm_id
    where e.firm_id in (select firm_id from mine) and e.role <> 'admin' and e.user_id is distinct from (select auth.uid())
      and e.created_at > now() - interval '14 days' and (e.invite_code is not null or e.user_id is not null) and e.parked_user_id is null
    union all
    -- բիզնեսի կոդեր
    select b.name || ' · ' || case bs.role when 'accountant' then 'հաշվետար' when 'storekeeper' then 'գլխավոր պահեստապետ' else 'աշխատող' end
             || coalesce(' · ' || s.name, ''),
      bs.name, bs.invite_code,
      case when bs.user_id is not null then 'accepted' when bs.invite_expires_at < now() then 'expired' else 'pending' end,
      bs.invite_expires_at, bs.created_at
    from business_staff bs join businesses b on b.id = bs.business_id left join shops s on s.id = bs.place_id
    where bs.created_at > now() - interval '14 days' and bs.archived_at is null
      and (is_business_owner(bs.business_id) or (business_role(bs.business_id) = 'storekeeper' and bs.role = 'worker'))
    union all
    -- չաթից/վարորդներից ուղարկված առաջարկներ
    select f.name || ' · ' || case j.role when 'manager' then 'մենեջեր' when 'driver' then 'վարորդ' else coalesce(j.department, 'աշխատող') end,
      coalesce((select name from driver_profiles where user_id = j.user_id), (select name from freelancers where user_id = j.user_id),
               (select name from employees where user_id = j.user_id limit 1)),
      null, j.status, null, j.created_at
    from job_invites j join firms f on f.id = j.firm_id
    where j.firm_id in (select firm_id from mine) and j.created_at > now() - interval '14 days'
  )
  select inv.title,
    -- P- կոդով ուղարկվածին՝ նրա անունը; մերժել է՝ ✕
    coalesce(inv.who, (select coalesce((select name from freelancers where user_id = ci.user_id), (select name from driver_profiles where user_id = ci.user_id),
                                       (select code from user_codes where user_id = ci.user_id))
                       from code_invites ci where ci.invite_code = inv.code order by ci.created_at desc limit 1)),
    case when inv.status = 'pending' then inv.code end,
    case when inv.status = 'pending' and exists (select 1 from code_invites ci where ci.invite_code = inv.code and ci.status = 'declined'
                                                   and not exists (select 1 from code_invites x where x.invite_code = inv.code and x.status = 'pending'))
         then 'declined' else inv.status end,
    inv.expires_at, inv.created_at
  from inv order by inv.created_at desc limit 50
$$;
grant execute on function my_sent_invites() to authenticated;

-- ───────────── 2. Իմ տեղերը (⇄) ─────────────
-- kind. shop / warehouse (id = shops.id), firm (ֆիրմայի աշխատող), biz (հաշվետար / գլխավոր պահեստապետ)
create or replace function my_places() returns table (kind text, id text, name text, sub text)
language sql stable security definer set search_path = public as $$
  select case when s.is_warehouse then 'warehouse' else 'shop' end, s.id::text, s.name, (select name from businesses where id = s.business_id)
    from shop_members m join shops s on s.id = m.shop_id
    where m.user_id = (select auth.uid()) and s.archived_at is null
  union all
  (select 'firm', 'firm', f.name, case e.role when 'admin' then 'ղեկավար' when 'manager' then 'մենեջեր' when 'driver' then 'վարորդ' else coalesce(e.department, 'աշխատող') end
    from employees e join firms f on f.id = e.firm_id where e.user_id = (select auth.uid()) and e.active limit 1)
  union all
  (select 'biz', 'biz', b.name, case bs.role when 'accountant' then 'հաշվետար' else 'գլխավոր պահեստապետ' end
    from business_staff bs join businesses b on b.id = bs.business_id
    where bs.user_id = (select auth.uid()) and bs.role in ('accountant', 'storekeeper') and bs.archived_at is null limit 1)
$$;
grant execute on function my_places() to authenticated;
