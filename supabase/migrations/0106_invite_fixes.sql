-- SPEC §84. Հրավերների ուղղումներ (code-review).
-- 1. check_business_code-ը (anon) ջնջված է. 6 թվանշանը առանց մուտքի ստուգել չի կարելի (կոդերի ընտրությունից պաշտպանություն)։
--    Բիզնեսի կոդով գրանցվողը գրանցվում է առանց դերի, մուտքից հետո միանում է join_by_code-ով։
-- 2. 📨-ում՝ միայն դեռ գործող կոդերով հրավերներ (my_code_invites)։
-- 3. send_code_invite. պահեստապետը՝ միայն պահեստի կոդ, «parked» կոդ չի ընդունվում, պարզ սխալ։
-- 4. my_sent_invites. կոդի նախորդ սերնդի հրավերները չեն խառնվում։
-- 5. invite_employee. նույն կոդը՝ միայն նույն անուն + պաշտոն + հեռախոս։
drop function if exists check_business_code(text);

create or replace function my_code_invites() returns table (id uuid, title text)
language sql stable security definer set search_path = public as $$
  select ci.id, ci.title from code_invites ci
  where ci.user_id = (select auth.uid()) and ci.status = 'pending'
    and _invite_info(ci.invite_code) is not null
    and coalesce((_invite_info(ci.invite_code)->>'expires_at')::timestamptz, 'infinity') > now()
  order by ci.created_at desc
$$;
revoke execute on function my_code_invites() from public, anon;
grant execute on function my_code_invites() to authenticated;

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
  ok := exists (select 1 from employees e where e.invite_code = btrim(p_code) and e.user_id is null and e.parked_user_id is null and has_perm('invite', e.firm_id))
     or exists (select 1 from business_staff bs where bs.invite_code = btrim(p_code) and bs.user_id is null
                and (is_business_owner(bs.business_id)
                     -- պահեստապետը՝ միայն պահեստի աշխատողի կոդ (ինչպես business_invite-ում)
                     or (business_role(bs.business_id) = 'storekeeper' and bs.role = 'worker'
                         and exists (select 1 from shops s where s.id = bs.place_id and s.is_warehouse))));
  if not ok then raise exception 'Հրավերի կոդը չի գտնվել կամ ձերը չէ'; end if;
  info := _invite_info(p_code);
  if info is null then raise exception 'Հրավերի կոդը չի գտնվել կամ ձերը չէ'; end if;
  if (info->>'expires_at')::timestamptz < now() then raise exception 'Կոդի ժամկետն անցել է. ստացեք նորը'; end if;
  delete from code_invites where user_id = target and invite_code = btrim(p_code) and status = 'pending';
  insert into code_invites (user_id, invite_code, title) values (target, btrim(p_code), info->>'title');
  perform push_to_users(array[target], '📨 Հրավեր', info->>'title', jsonb_build_object('invite', true));
  return coalesce((select name from employees where user_id = target and active limit 1),
                  (select name from freelancers where user_id = target), (select name from driver_profiles where user_id = target),
                  nullif(btrim((select raw_user_meta_data->>'name' from auth.users where id = target)), ''), btrim(p_person));
end $$;
grant execute on function send_code_invite(text, text) to authenticated;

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
      and (is_business_owner(bs.business_id) or (business_role(bs.business_id) = 'storekeeper' and bs.role = 'worker'
           and exists (select 1 from shops w where w.id = bs.place_id and w.is_warehouse)))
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
                                       nullif(btrim((select raw_user_meta_data->>'name' from auth.users where id = ci.user_id)), ''),
                                       (select code from user_codes where user_id = ci.user_id))
                       -- միայն այս կոդի ներկա սերնդի հրավերները (կոդը կարող է նորից տրվել այլ ֆիրմայի)
                       from code_invites ci where ci.invite_code = inv.code and ci.created_at >= inv.created_at order by ci.created_at desc limit 1)),
    case when inv.status = 'pending' then inv.code end,
    case when inv.status = 'pending' and exists (select 1 from code_invites ci where ci.invite_code = inv.code and ci.created_at >= inv.created_at and ci.status = 'declined'
                                                   and not exists (select 1 from code_invites x where x.invite_code = inv.code and x.created_at >= inv.created_at and x.status = 'pending'))
         then 'declined' else inv.status end,
    inv.expires_at, inv.created_at
  from inv order by inv.created_at desc limit 50
$$;
grant execute on function my_sent_invites() to authenticated;

create or replace function invite_employee(p_name text, p_role employee_role, p_department text default null, p_phone text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me employees := (select e from employees e where e.user_id = auth.uid() and e.active limit 1);
  code text;
begin
  if me.id is null or not has_perm('invite', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if p_role = 'admin' then raise exception 'Ղեկավար ավելացնել հնարավոր չէ այստեղից'; end if;
  -- նույն մարդուն (անուն + պաշտոն + հեռախոս) կրկին՝ նույն ակտիվ կոդը
  select invite_code into code from employees
    where firm_id = me.firm_id and user_id is null and parked_user_id is null and invite_code is not null
      and role = p_role and lower(btrim(name)) = lower(btrim(p_name)) and department is not distinct from nullif(p_department, '')
      and phone is not distinct from nullif(p_phone, '')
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
