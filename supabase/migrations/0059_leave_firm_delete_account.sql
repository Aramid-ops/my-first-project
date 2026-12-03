-- SPEC §55 (մաս 1). Դուրս գալ ֆիրմայից և ջնջել հաշիվը (6 ամիս վերականգնելու հնարավորությամբ)։
-- Ֆիրմայի պատմությունը չի ջնջվում. դուրս եկածը մնում է որպես «նախկին աշխատող»։

-- ───────────── 1. Նախկին աշխատող ─────────────
alter table employees add column if not exists left_at timestamptz;
alter table employees add column if not exists former_user_id uuid;   -- առանց FK. հաշիվը ջնջվելուց հետո էլ պատմությունը մնում է
create index if not exists employees_former_user_idx on employees (former_user_id) where former_user_id is not null;

-- Հաստատում՝ մարդու սեփական կոդով (P-…)
create or replace function check_my_code(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_codes where user_id = (select auth.uid()) and upper(code) = upper(trim(p_code)))
$$;
revoke execute on function check_my_code(text) from public, anon;
grant execute on function check_my_code(text) to authenticated;

-- Ներքին. ազատում է աշխատողին ֆիրմայից (դիրքը, լևելները, գնահատականները մնում են մարդու մոտ՝ user_id-ով)
create or replace function _leave_firm(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
declare e employees;
begin
  select * into e from employees where user_id = p_user and active;
  if e.id is null then return; end if;
  if e.role = 'admin' and not exists (select 1 from employees where firm_id = e.firm_id and role = 'admin' and active and id <> e.id) then
    raise exception 'Դուք ֆիրմայի միակ ղեկավարն եք. նախ նշանակեք ուրիշ ղեկավար';
  end if;
  update employees set active = false, left_at = now(), former_user_id = user_id, user_id = null where id = e.id;
  update employees set default_forward_to = null where default_forward_to = e.id;
  update shop_firm_links set manager_id = null where manager_id = e.id;   -- խանութները՝ ղեկավարը կնշանակի նոր մենեջեր
  perform push_to_users(array(select user_id from employees where firm_id = e.firm_id and role = 'admin' and active and user_id is not null),
    '🚪 Աշխատողը դուրս եկավ', e.name, '{}'::jsonb);
end $$;
revoke execute on function _leave_firm(uuid) from public, anon, authenticated;

create or replace function leave_firm(p_code text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not check_my_code(p_code) then raise exception 'Կոդը սխալ է'; end if;
  if not exists (select 1 from employees where user_id = auth.uid() and active) then raise exception 'Դուք ֆիրմայի աշխատող չեք'; end if;
  perform _leave_firm(auth.uid());
end $$;
revoke execute on function leave_firm(text) from public, anon;
grant execute on function leave_firm(text) to authenticated;

-- Նույն ֆիրմա վերադառնալիս՝ հին գրառումը (accept_invite-ի նոր տարբերակ)
create or replace function accept_invite(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  e employees;
  bs business_staff;
  fname text;
begin
  if auth.uid() is null then raise exception 'Մուտք գործեք'; end if;
  select * into bs from business_staff where invite_code = trim(p_code) and user_id is null;
  if bs.id is not null then
    if bs.invite_expires_at < now() then raise exception 'Հրավերի ժամկետը (48 ժամ) անցել է. խնդրեք նորը'; end if;
    if exists (select 1 from business_staff where business_id = bs.business_id and role = bs.role and user_id = auth.uid()) then
      raise exception 'Դուք արդեն այս բիզնեսում եք';
    end if;
    update business_staff set user_id = auth.uid(), invite_code = null, invite_expires_at = null,
      name = coalesce((select name from freelancers where user_id = auth.uid()), (select name from employees where user_id = auth.uid() limit 1),
                      (select name from driver_profiles where user_id = auth.uid()), (select code from user_codes where user_id = auth.uid()))
      where id = bs.id;
    perform push_to_users(array(select owner from businesses where id = bs.business_id),
      '🏢 ' || case bs.role when 'accountant' then 'Հաշվետարը' else 'Պահեստապետը' end || ' միացավ', coalesce((select name from business_staff where id = bs.id), ''), '{}'::jsonb);
    return (select name from businesses where id = bs.business_id);
  end if;
  if exists (select 1 from employees where user_id = auth.uid() and active) then
    raise exception 'Դուք արդեն ֆիրմայի աշխատող եք';
  end if;
  select * into e from employees where invite_code = trim(p_code) and user_id is null;
  if e.id is null then raise exception 'Կոդը սխալ է կամ արդեն օգտագործված'; end if;
  if e.invite_expires_at is not null and e.invite_expires_at < now() then raise exception 'Հրավերի ժամկետը (48 ժամ) անցել է. խնդրեք նորը'; end if;
  -- §55. նախկին աշխատողը վերադառնում է նույն ֆիրմա՝ իր հին գրառմամբ (պատմությունը շարունակվում է, «նախկին» նշումը հանվում է)
  if exists (select 1 from employees where firm_id = e.firm_id and former_user_id = auth.uid() and user_id is null) then
    delete from employees where id = e.id;
    update employees set user_id = auth.uid(), active = true, left_at = null, former_user_id = null,
      role = e.role, department = coalesce(e.department, department), phone = coalesce(e.phone, phone)
      where id = (select id from employees where firm_id = e.firm_id and former_user_id = auth.uid() and user_id is null order by left_at desc limit 1)
      returning * into e;
  else
  update employees set user_id = auth.uid(), invite_code = null, invite_expires_at = null,
    name = coalesce((select name from driver_profiles where user_id = auth.uid()), (select name from freelancers where user_id = auth.uid()), name),
    phone = coalesce(phone, (select phone from driver_profiles where user_id = auth.uid()), (select phone from freelancers where user_id = auth.uid()))
    where id = e.id;
  end if;
  delete from freelancers where user_id = auth.uid();
  delete from employees where user_id = auth.uid() and pending;   -- այլ ֆիրմայի սպասող հայտը
  select name into fname from firms where id = e.firm_id;
  return fname;
end $$;
grant execute on function accept_invite(text) to authenticated;

-- ───────────── 2. Հաշվի ջնջում՝ 6 ամիս վերականգնելու ժամկետով ─────────────
create table if not exists account_deletions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  requested_at timestamptz not null default now(),
  purge_after timestamptz not null default now() + interval '6 months',
  hidden_shops uuid[] not null default '{}'   -- ջնջելիս ցանկից թաքցված խանութները (վերականգնելիս՝ հետ)
);
alter table account_deletions enable row level security;
drop policy if exists account_deletions_own on account_deletions;
create policy account_deletions_own on account_deletions for select to authenticated using (user_id = (select auth.uid()));
grant select on account_deletions to authenticated;

create or replace function delete_my_account(p_code text) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare hidden uuid[]; until timestamptz;
begin
  if not check_my_code(p_code) then raise exception 'Կոդը սխալ է'; end if;
  perform _leave_firm(auth.uid());
  -- խանութը, որի միակ անդամն եմ՝ այլևս չի երևում որոնումներում (տվյալները մնում են մատակարարների մոտ)
  select coalesce(array_agg(s.id), '{}') into hidden from shops s
    where s.listed and exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = auth.uid())
      and not exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id <> auth.uid());
  update shops set listed = false where id = any(hidden);
  delete from push_tokens where user_id = auth.uid();
  insert into account_deletions (user_id, hidden_shops) values (auth.uid(), hidden)
    on conflict (user_id) do update set requested_at = now(), purge_after = now() + interval '6 months', hidden_shops = excluded.hidden_shops
    returning purge_after into until;
  return until;
end $$;
revoke execute on function delete_my_account(text) from public, anon;
grant execute on function delete_my_account(text) to authenticated;

-- Վերականգնում (մուտք գործելով նույն էլ. փոստով). ֆիրմա չի վերադառնում, անձնական հաշիվը՝ այո
create or replace function restore_my_account() returns void
language plpgsql security definer set search_path = public as $$
declare d account_deletions;
begin
  select * into d from account_deletions where user_id = auth.uid();
  if d.user_id is null then return; end if;
  if d.purge_after < now() then raise exception 'Վերականգնելու ժամկետն անցել է'; end if;
  update shops set listed = true where id = any(d.hidden_shops);
  delete from account_deletions where user_id = auth.uid();
end $$;
revoke execute on function restore_my_account() from public, anon;
grant execute on function restore_my_account() to authenticated;

-- 6 ամիս հետո՝ վերջնական ջնջում (ֆիրմաների պատմությունը մնում է, անունով՝ «նախկին»)
create or replace function purge_deleted_accounts() returns int
language plpgsql security definer set search_path = public as $$
declare u uuid; n int := 0;
begin
  for u in select user_id from account_deletions where purge_after < now() loop
    update order_events set actor_user = null where actor_user = u;
    delete from auth.users where id = u;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function purge_deleted_accounts() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobid) from cron.job where jobname = 'purge_deleted_accounts';
    perform cron.schedule('purge_deleted_accounts', '17 3 * * *', 'select public.purge_deleted_accounts()');
  end if;
end $$;
