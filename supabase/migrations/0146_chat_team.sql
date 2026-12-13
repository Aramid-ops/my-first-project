-- §151. 👥 Չաթ՝ «Իմ թիմը»՝ թիմակիցները արդեն ցուցակում, առանց փնտրելու
-- my_contacts-ը ստանում է team սյունակ և սպառողի/բիզնեսի թիմը
-- (նույն կետի անդամներ, բիզնեսի տեր, հաշվետար, պահեստապետ, աշխատողներ, բիզնեսի մյուս կետերը)։
-- can_chat-ը և open_chat-ը կարդում են միայն user_id/name/subtitle, ուստի չեն փոխվում։

drop function if exists my_contacts();

create function my_contacts()
returns table (user_id uuid, name text, subtitle text, team boolean)
language sql stable security definer set search_path = public
as $$
  with me_emp as (select * from employees where user_id = auth.uid() and active limit 1),
       me_shop as (select shop_id from shop_members where user_id = auth.uid()),
       -- իմ բիզնեսները՝ տեր, աշխատող կամ բիզնեսի կետի անդամ
       my_biz as (
         select id from businesses where owner = auth.uid()
         union select business_id from business_staff where user_id = auth.uid() and archived_at is null
         union select s.business_id from me_shop m join shops s on s.id = m.shop_id where s.business_id is not null)
  -- 1. 👥 նույն ֆիրմայի աշխատողներ
  select e.user_id, e.name, coalesce(e.department, case e.role when 'admin' then 'տնօրեն' when 'manager' then 'մենեջեր' when 'driver' then 'վարորդ' else 'աշխատող' end), true
    from employees e, me_emp m where e.firm_id = m.firm_id and e.user_id is not null and e.user_id <> auth.uid() and e.active
  union
  -- 2. 👥 նույն կետի մյուս անդամները
  select sm.user_id, s.name, 'կետի անդամ', true
    from me_shop m join shop_members sm on sm.shop_id = m.shop_id and sm.user_id <> auth.uid() join shops s on s.id = sm.shop_id
  union
  -- 3. 👥 բիզնեսի տերը
  select b.owner, b.name, 'տեր', true
    from my_biz x join businesses b on b.id = x.id where b.owner <> auth.uid()
  union
  -- 4. 👥 բիզնեսի հաշվետար, պահեստապետ, աշխատողներ
  select bs.user_id, coalesce(bs.name, b.name),
         case bs.role when 'accountant' then 'հաշվետար' when 'storekeeper' then 'պահեստապետ' else 'աշխատող' end
           || coalesce(' · ' || (select name from shops where id = bs.place_id), ''), true
    from my_biz x join business_staff bs on bs.business_id = x.id and bs.archived_at is null and bs.user_id is not null and bs.user_id <> auth.uid()
    join businesses b on b.id = x.id
  union
  -- 5. 👥 բիզնեսի մյուս կետերի անդամները
  select sm.user_id, s.name, 'կետ', true
    from my_biz x join shops s on s.business_id = x.id and s.archived_at is null
    join shop_members sm on sm.shop_id = s.id and sm.user_id <> auth.uid()
  union
  -- 6. սպառող → իր մատակարարների աշխատողները (մենեջեր, տնօրեն, օֆիս)
  select e.user_id, e.name, f.name || ' · ' || case e.role when 'admin' then 'տնօրեն' when 'manager' then 'մենեջեր' else coalesce(e.department, 'աշխատող') end, false
    from me_shop s join shop_firm_links l on l.shop_id = s.shop_id and l.status in ('active', 'pending')
    join employees e on e.firm_id = l.firm_id and e.active and e.user_id is not null and e.role in ('admin', 'manager', 'staff')
    join firms f on f.id = l.firm_id
  union
  -- 7. ֆիրմայի աշխատող → ֆիրմայի սպառողները (մենեջեր՝ իր սպառողները, մյուսները՝ բոլորը)
  select sm.user_id, s.name, 'սպառող', false
    from me_emp m join shop_firm_links l on l.firm_id = m.firm_id and l.status in ('active', 'pending')
      and (m.role <> 'manager' or l.manager_id = m.id or l.manager_id is null)
    join shops s on s.id = l.shop_id join shop_members sm on sm.shop_id = s.id
    where m.role <> 'driver'
  union
  -- 8. վարորդ → այն սպառողները, որոնց հիմա տանում է
  select sm.user_id, s.name, 'սպառող', false
    from me_emp m join orders o on o.driver_id = m.id and o.status in ('preparing', 'on_the_way')
    join shops s on s.id = o.shop_id join shop_members sm on sm.shop_id = s.id
    where m.role = 'driver'
  union
  -- 9. աշխատանքի հրավերի կողմերը
  select e.user_id, e.name, f.name || ' · հրավեր', false
    from job_invites j join employees e on e.id = j.invited_by join firms f on f.id = j.firm_id
    where j.user_id = auth.uid() and e.user_id is not null
  union
  select d.user_id, d.name, 'վարորդ · հրավիրված', false
    from me_emp m join job_invites j on j.firm_id = m.firm_id join driver_profiles d on d.user_id = j.user_id
$$;

revoke execute on function my_contacts() from public, anon;
grant execute on function my_contacts() to authenticated;
