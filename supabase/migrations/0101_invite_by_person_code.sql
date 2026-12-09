-- §98 (SPEC §84.3, §84.8) Ուղղակի հրավեր P- կոդով (բիզնես՝ հաշվետար, պահեստապետ, ճյուղի/պահեստի աշխատող).
-- ստացողը տեսնում է «📨 Հրավերներ» քարտը (ընդունել/մերժել) + push; հրավիրողը տեսնում է ⏳ / ✓ / ✕
alter table business_staff add column if not exists invited_user uuid references auth.users(id) on delete set null;
alter table business_staff add column if not exists declined_at timestamptz;

create or replace function business_invite_person(p_business uuid, p_role text, p_place uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  target uuid := (select user_id from user_codes where upper(code) = upper(trim(p_code)));
  c text;
begin
  if target is null then raise exception 'Այդպիսի կոդ չկա. ստուգեք (P-…)'; end if;
  if target = auth.uid() then raise exception 'Սա ձեր կոդն է'; end if;
  c := business_invite(p_business, p_role, p_place);   -- իրավունքները և կոդը՝ նույն տեղում
  if p_role <> 'worker' then p_place := null; end if;
  if exists (select 1 from business_staff where business_id = p_business and user_id = target and role = p_role
             and place_id is not distinct from p_place and archived_at is null) then
    raise exception 'Այս մարդն արդեն այստեղ է';
  end if;
  update business_staff set invited_user = target, declined_at = null where invite_code = c;
  perform push_to_users(array[target], (select name from businesses where id = p_business),
    '📨 Հրավեր՝ ' || case p_role when 'accountant' then 'հաշվետար' when 'storekeeper' then 'գլխավոր պահեստապետ' else 'աշխատող' end
      || coalesce(' · ' || (select name from shops where id = p_place), ''), jsonb_build_object('jobInvite', true));
  return upper(trim(p_code));
end $$;
revoke execute on function business_invite_person(uuid, text, uuid, text) from public, anon;
grant execute on function business_invite_person(uuid, text, uuid, text) to authenticated;

-- ինձ ուղարկված բիզնեսի հրավերները (ֆիրմայինը՝ job_invites)
create or replace function my_business_invites() returns table (id uuid, business text, role text, place text, code text)
language sql stable security definer set search_path = public as $$
  select x.id, b.name, x.role, s.name, x.invite_code
    from business_staff x join businesses b on b.id = x.business_id left join shops s on s.id = x.place_id
    where x.invited_user = (select auth.uid()) and x.user_id is null and x.declined_at is null
      and x.invite_expires_at > now() and x.archived_at is null
$$;
revoke execute on function my_business_invites() from public, anon;
grant execute on function my_business_invites() to authenticated;

create or replace function decline_business_invite(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare bs business_staff;
begin
  update business_staff set declined_at = now(), invite_code = null, invite_expires_at = null
    where id = p_id and invited_user = auth.uid() and user_id is null returning * into bs;
  if bs.id is null then raise exception 'Հրավերը չի գտնվել'; end if;
  perform push_to_users(array(select owner from businesses where id = bs.business_id),
    coalesce((select code from user_codes where user_id = auth.uid()), ''), 'Մերժեց հրավերը', '{}'::jsonb);
end $$;
revoke execute on function decline_business_invite(uuid) from public, anon;
grant execute on function decline_business_invite(uuid) to authenticated;

-- ⏳ / ✓ / ✕՝ անձնակազմի ցանկում (մերժվածը՝ 7 օր)
create or replace function my_businesses() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', b.id, 'name', b.name, 'role', business_role(b.id),
    'places', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'code', s.code, 'address', s.address, 'warehouse', s.is_warehouse,
        'categories', s.categories, 'open', s.self_managed,
        'member', exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid()))) order by s.is_warehouse, s.created_at)
      from shops s where s.business_id = b.id and s.archived_at is null
        and (business_role(b.id) in ('owner', 'accountant') or (s.is_warehouse and business_role(b.id) = 'storekeeper')
          or exists (select 1 from shop_members m where m.shop_id = s.id and m.user_id = (select auth.uid())))), '[]'),
    'staff', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'role', x.role, 'place_id', x.place_id, 'name', x.name, 'user_id', x.user_id,
        'code', case when is_business_owner(b.id) or business_role(b.id) = 'storekeeper' then x.invite_code end,
        'expires', x.invite_expires_at, 'person_code', (select code from user_codes where user_id = coalesce(x.user_id, x.invited_user)),
        'invited', x.invited_user is not null, 'declined', x.declined_at is not null))
      from business_staff x where x.business_id = b.id and x.archived_at is null
        and (x.user_id is not null or x.invite_expires_at > now() or x.declined_at > now() - interval '7 days')
        and (business_role(b.id) in ('owner', 'accountant')
          or (business_role(b.id) = 'storekeeper' and x.role = 'worker' and (select is_warehouse from shops where id = x.place_id)))), '[]'),
    'requests', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'shop', s.name, 'code', s.code))
      from business_requests r join shops s on s.id = r.shop_id where r.business_id = b.id and r.status = 'pending' and is_business_owner(b.id)), '[]'))), '[]')
  from businesses b where business_role(b.id) is not null
$$;
