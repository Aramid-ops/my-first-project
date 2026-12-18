-- §211. Գնորդի բիզնես. 🔐 թույլտվություններ ամեն աշխատողի (տնօրենը՝ «Իմ բիզնեսը»-ում) և հաշվետարի էջ (պարտքեր, քաղվածք, հաշվետվություն)։
-- Կետեր. debts՝ պարտք/քաղվածք, pay՝ «Վճարել եմ», reports՝ հաշվետվություն, order՝ պատվեր, count՝ գույքագրման փակում, join՝ միանալ մատակարարի։
-- Տնօրենը և առանձին (ոչ բիզնեսի) գնորդը՝ ամեն ինչ։

alter table business_staff add column if not exists perms text[] not null default '{}';

create or replace function public._staff_default_perms() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.perms = '{}' then
    new.perms := case new.role when 'accountant' then array['debts', 'pay', 'reports', 'count']
                               when 'storekeeper' then array['order', 'count'] else array['order'] end;
  end if;
  return new;
end $$;
drop trigger if exists business_staff_perms on business_staff;
create trigger business_staff_perms before insert on business_staff for each row execute function _staff_default_perms();
update business_staff set perms = case role when 'accountant' then array['debts', 'pay', 'reports', 'count']
  when 'storekeeper' then array['order', 'count'] else array['order'] end where perms = '{}';

-- Կարո՞ղ է ընթացիկ մարդը p_perm-ը անել p_shop կետում
create or replace function public.biz_can(p_shop uuid, p_perm text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((
    select case
      when s.business_id is null then is_shop_member(s.id)
      when b.owner = (select auth.uid()) then true
      else exists (select 1 from business_staff bs where bs.business_id = s.business_id and bs.user_id = (select auth.uid()) and bs.archived_at is null
                     and p_perm = any(bs.perms) and (bs.role = 'accountant' or bs.place_id = s.id or (bs.role = 'storekeeper' and s.is_warehouse)))
        or (is_shop_member(s.id) and not exists (select 1 from business_staff bs where bs.business_id = s.business_id
                                                   and bs.user_id = (select auth.uid()) and bs.archived_at is null))
    end
    from shops s left join businesses b on b.id = s.business_id where s.id = p_shop), false)
$$;
revoke all on function public.biz_can(uuid, text) from public, anon;
grant execute on function public.biz_can(uuid, text) to authenticated;

-- Գումարներ (պարտք, վճարումներ, քաղվածք)՝ debts թույլտվությամբ
create or replace function public.wh_money_ok(p_shop uuid) returns boolean
language sql stable security definer set search_path = public as $$ select biz_can(p_shop, 'debts') $$;

drop policy if exists payments_insert on payments;
create policy payments_insert on payments for insert to authenticated with check (
  ((firm_id = (my_employee()).firm_id) and ((my_employee()).role = any (array['admin'::employee_role, 'staff'::employee_role])))
  or (biz_can(shop_id, 'pay') and confirmed_at is null));

drop policy if exists orders_read on orders;
create policy orders_read on orders for select to authenticated using (
  is_shop_member(shop_id) or biz_can(shop_id, 'debts')
  or ((firm_id = (my_employee()).firm_id) and (((my_employee()).role = any (array['admin'::employee_role, 'staff'::employee_role]))
      or (manager_id = (my_employee()).id) or (driver_id = (my_employee()).id) or ((my_employee()).id = any (crew)))));

drop policy if exists links_read on shop_firm_links;
create policy links_read on shop_firm_links for select to authenticated using (
  is_shop_member(shop_id) or biz_can(shop_id, 'debts') or (firm_id = (my_employee()).firm_id));

-- Պատվեր և միանալ մատակարարի՝ թույլտվությամբ (ցանկացած ճանապարհով՝ ձեռքով, 🎤, տեքստով). role-ը՝ API-ի դերը (ոչ ադմինի/cron-ի)
create or replace function public._biz_order_perm() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if current_setting('role', true) = 'authenticated' and (select auth.uid()) is not null
     and not exists (select 1 from employees e where e.user_id = (select auth.uid()) and e.active and e.firm_id = new.firm_id)
     and not biz_can(new.shop_id, 'order') then
    raise exception 'Պատվիրելու թույլտվություն չունեք. խնդրեք տնօրենից («Իմ բիզնեսը» → 🔐 Թույլտվություններ)';
  end if;
  return new;
end $$;
drop trigger if exists orders_biz_perm on orders;
create trigger orders_biz_perm before insert on orders for each row execute function _biz_order_perm();

create or replace function public._biz_join_perm() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.initiated_by = 'shop' and new.status = 'pending' and current_setting('role', true) = 'authenticated' and (select auth.uid()) is not null
     and not exists (select 1 from employees e where e.user_id = (select auth.uid()) and e.active and e.firm_id = new.firm_id)
     and not biz_can(new.shop_id, 'join') then
    raise exception 'Մատակարարին միանալու թույլտվություն չունեք. խնդրեք տնօրենից («Իմ բիզնեսը» → 🔐 Թույլտվություններ)';
  end if;
  return new;
end $$;
drop trigger if exists links_biz_perm on shop_firm_links;
create trigger links_biz_perm before insert on shop_firm_links for each row execute function _biz_join_perm();

-- Գույքագրումը փակում է count թույլտվություն ունեցողը (հաշվետար, պահեստապետ…), իսկ եթե հաշվետար չկա՝ տնօրենը
do $$
declare
  src text := pg_get_functiondef('public.close_count(uuid)'::regprocedure);
  old text := $o$not (r = 'accountant' or$o$;
begin
  if position(old in src) = 0 then raise exception 'close_count: չգտնվեց տեղը'; end if;
  execute replace(src, old, $n$not ((r is distinct from 'owner' and biz_can(s.id, 'count')) or$n$);
end $$;

-- Տնօրենը փոխում է աշխատողի թույլտվությունները
create or replace function public.set_staff_perms(p_staff uuid, p_perms text[]) returns void
language plpgsql security definer set search_path = public as $$
declare bs business_staff;
begin
  select * into bs from business_staff where id = p_staff and archived_at is null;
  if bs.id is null or not is_business_owner(bs.business_id) then raise exception 'Չեք կարող'; end if;
  if exists (select 1 from unnest(p_perms) x where x not in ('debts', 'pay', 'reports', 'order', 'count', 'join')) then raise exception 'Սխալ թույլտվություն'; end if;
  update business_staff set perms = coalesce((select array_agg(distinct x) from unnest(p_perms) x), '{}') where id = p_staff;
end $$;
revoke all on function public.set_staff_perms(uuid, text[]) from public, anon;
grant execute on function public.set_staff_perms(uuid, text[]) to authenticated;

-- «Իմ բիզնեսը». աշխատողների և իմ թույլտվությունները
do $$
declare src text := pg_get_functiondef('public.my_businesses()'::regprocedure);
begin
  if position($o$'declined', x.declined_at is not null))$o$ in src) = 0 then raise exception 'my_businesses: չգտնվեց տեղը'; end if;
  src := replace(src, $o$'declined', x.declined_at is not null))$o$, $n$'declined', x.declined_at is not null, 'perms', x.perms))$n$);
  src := replace(src, $o$'id', b.id, 'name', b.name, 'role', business_role(b.id),$o$,
    $n$'id', b.id, 'name', b.name, 'role', business_role(b.id),
    'my_perms', (select perms from business_staff where business_id = b.id and user_id = (select auth.uid()) and archived_at is null order by role limit 1),$n$);
  execute src;
end $$;

-- 📊 Հաշվետվություն՝ բիզնեսի հաշվետարին (reports թույլտվությամբ՝ բոլոր կետերը)
do $$
declare src text := pg_get_functiondef('public._report(uuid,date,date)'::regprocedure);
begin
  src := replace(src, E'  sid uuid;\n', E'  sid uuid;\n  sids uuid[];\n');
  src := replace(src, $o$if e.id is null then select shop_id into sid from shop_members where user_id = p_uid limit 1; end if;$o$,
    $n$if e.id is null then select shop_id into sid from shop_members where user_id = p_uid limit 1; end if;
  if sid is not null then sids := array[sid];
  elsif e.id is null then
    select array_agg(s.id) into sids from shops s where s.business_id is not null and s.archived_at is null and biz_can(s.id, 'reports');
    sid := sids[1];
  end if;$n$);
  src := replace(src, $o$(select name from shops where id = sid)$o$, $o$(select string_agg(name, ', ') from shops where id = any(sids))$o$);
  src := replace(src, ' = sid', ' = any(sids)');
  if position('sids := array[sid]' in src) = 0 then raise exception '_report: չգտնվեց տեղը'; end if;
  execute src;
end $$;

revoke all on function public._staff_default_perms() from public, anon;
revoke all on function public._biz_order_perm() from public, anon;
revoke all on function public._biz_join_perm() from public, anon;
