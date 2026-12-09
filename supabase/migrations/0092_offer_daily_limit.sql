-- SPEC §79. «Առաջարկել ընտրվածներին». ֆիրման օրական առավելագույնը 50 նոր առաջարկ է ուղարկում (սպամ չլինի)
create or replace function offer_partnership(p_shop uuid) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or not has_perm('shops_new', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if not exists (select 1 from shops where id = p_shop and listed) then raise exception 'Խանութը չի գտնվել'; end if;
  if exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = me.firm_id) then raise exception 'Արդեն կապ կա այս խանութի հետ'; end if;
  if (select count(*) from shop_firm_links where firm_id = me.firm_id and initiated_by = 'firm' and created_at > now() - interval '1 day') >= 50 then
    raise exception 'Այսօր արդեն 50 առաջարկ եք ուղարկել. շարունակեք վաղը';
  end if;
  insert into shop_firm_links (shop_id, firm_id, manager_id, status, initiated_by)
    values (p_shop, me.firm_id,
            case when me.role = 'manager' then me.id else district_manager(me.firm_id, (select district from shops where id = p_shop)) end,
            'pending', 'firm');
  perform push_to_users(array(select user_id from shop_members where shop_id = p_shop),
    '🤝 ' || (select name from firms where id = me.firm_id), 'Ցանկանում է լինել ձեր մատակարարը', jsonb_build_object('firmId', me.firm_id));
end $$;
