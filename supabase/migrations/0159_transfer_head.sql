-- SPEC §179. 👑 Ղեկավարության / տնօրենության փոխանցում։ Հինը՝ արխիվ (նորը որոշում է՝ վերականգնել, թե ոչ)

-- Ֆիրմա. ղեկավարը → մենեջեր կամ ներքին աշխատող։ Հինը՝ մենեջեր + արխիվ (վերականգնելիս՝ մենեջեր)
create or replace function firm_transfer_admin(p_employee uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); t employees;
begin
  if me.id is null or me.role <> 'admin' then raise exception 'Միայն ղեկավարը'; end if;
  select * into t from employees where id = p_employee;
  if t.id is null or t.firm_id <> me.firm_id or not t.active or t.pending or t.user_id is null or t.role not in ('manager', 'staff') then
    raise exception 'Ընտրեք ձեր թիմի մենեջերին կամ ներքին աշխատողին';
  end if;
  update employees set role = 'admin', department = null where id = t.id;
  update employees set role = 'manager', active = false where id = me.id;
  insert into archive_items (kind, ref_id, firm_id, label, archived_by)
    values ('employee', me.id, me.firm_id, '👤 ' || me.name || ' · նախկին ղեկավար', auth.uid());
  perform push_to_users(array[t.user_id], '👑 Դուք այժմ ղեկավարն եք', (select name from firms where id = me.firm_id), '{}'::jsonb);
end $$;
revoke execute on function firm_transfer_admin(uuid) from public, anon;
grant execute on function firm_transfer_admin(uuid) to authenticated;

-- Բիզնես. տնօրենը → իր աշխատողը (հաշվետար, պահեստապետ, կետի աշխատող)։
-- Հինը՝ առաջին կետի աշխատող + արխիվ (վերականգնելիս՝ այդ կետում)
create or replace function business_transfer_owner(p_staff uuid) returns void
language plpgsql security definer set search_path = public as $$
declare bs business_staff; old uuid := auth.uid(); place uuid; nm text; sid uuid;
begin
  select * into bs from business_staff where id = p_staff;
  if bs.id is null or not is_business_owner(bs.business_id) then raise exception 'Միայն տնօրենը'; end if;
  if bs.user_id is null or bs.archived_at is not null or bs.user_id = old then raise exception 'Ընտրեք ձեր աշխատողին'; end if;
  update businesses set owner = bs.user_id where id = bs.business_id;
  -- նորը՝ բոլոր կետերի անդամ (ինչպես տնօրենը), իր նախկին դերերը՝ ջնջված
  delete from business_staff where business_id = bs.business_id and user_id = bs.user_id;
  insert into shop_members (shop_id, user_id)
    select s.id, bs.user_id from shops s where s.business_id = bs.business_id
    on conflict (shop_id, user_id) do update set by_chief = false;
  -- հինը՝ դուրս, արխիվում՝ որպես առաջին կետի աշխատող
  delete from shop_members m using shops s where s.id = m.shop_id and s.business_id = bs.business_id and m.user_id = old;
  place := (select id from shops where business_id = bs.business_id and not is_warehouse and archived_at is null order by created_at limit 1);
  nm := _star_name('user', old);
  if place is not null then
    insert into business_staff (business_id, user_id, role, name, place_id, archived_at)
      values (bs.business_id, old, 'worker', nm, place, now()) returning id into sid;
    insert into archive_items (kind, ref_id, business_id, label, archived_by)
      values ('staff', sid, bs.business_id, '👤 ' || coalesce(nm, '') || ' · նախկին տնօրեն', bs.user_id);
  end if;
  perform push_to_users(array[bs.user_id], '👑 Դուք այժմ տնօրենն եք', (select name from businesses where id = bs.business_id), '{}'::jsonb);
end $$;
revoke execute on function business_transfer_owner(uuid) from public, anon;
grant execute on function business_transfer_owner(uuid) to authenticated;
