-- §160. 🤝 Համագործակցության առաջարկ՝ ամեն մենեջերին/տնօրենին առանձին՝ օրը 3 (նախկինում՝ ֆիրմային ընդհանուր 8)
-- offered_by՝ ով ուղարկեց (եղած տողերը՝ null, չենք փոխում)

alter table shop_firm_links add column if not exists offered_by uuid references employees(id) on delete set null;
create index if not exists shop_firm_links_offered_by_idx on shop_firm_links (offered_by, created_at) where offered_by is not null;

create or replace function offer_partnership(p_shop uuid)
returns void language plpgsql security definer set search_path = public
as $$
declare me employees := my_employee();
begin
  perform _need_verified('firm', me.firm_id);
  if me.id is null or not has_perm('shops_new', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if not exists (select 1 from shops where id = p_shop and listed) then raise exception 'Սպառողը չի գտնվել'; end if;
  if exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = me.firm_id) then raise exception 'Արդեն կապ կա այս սպառողի հետ'; end if;
  if offers_left() <= 0 then
    raise exception 'Այսօրվա 3 առաջարկն ուղարկել եք. շարունակեք վաղը';
  end if;
  insert into shop_firm_links (shop_id, firm_id, manager_id, status, initiated_by, offered_by)
    values (p_shop, me.firm_id,
            case when me.role = 'manager' then me.id else district_manager(me.firm_id, (select district from shops where id = p_shop)) end,
            'pending', 'firm', me.id);
  perform push_to_users(array(select user_id from shop_members where shop_id = p_shop),
    '🤝 ' || (select name from firms where id = me.firm_id), 'Ցանկանում է լինել ձեր մատակարարը', jsonb_build_object('firmId', me.firm_id));
end $$;

-- այսօր (24 ժամ) դեռ քանի առաջարկ կարող եմ ուղարկել
create or replace function offers_left()
returns integer language sql stable security definer set search_path = public
as $$
  select greatest(0, 3 - (select count(*) from shop_firm_links
    where offered_by = (my_employee()).id and created_at > now() - interval '1 day'))::int
$$;

revoke execute on function offers_left() from public, anon;
grant execute on function offers_left() to authenticated;
