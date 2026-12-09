-- Մաքրում է ՄԻԱՅՆ t-*@demo.matakarar.com հաշիվների և «Թեստ …» տվյալները
create temp table tu as select id from auth.users where email like 't-%@demo.matakarar.com';
create temp table ts as select shop_id id from shop_members where user_id in (select id from tu)
  union select id from shops where name like 'Թեստ խանութ%' or name = 'Թեստ պահեստ'
  -- բիզնեսի բոլոր տեղերը (պահեստներ՝ «Թեստ Պահեստ …», SPEC §81)
  union select id from shops where business_id in (select b.id from businesses b where b.owner in (select id from tu));
create temp table tf as select id from (
  select firm_id id from employees where coalesce(user_id, parked_user_id) in (select id from tu) and role = 'admin'
  -- ինքնուրույն մենեջերի ֆիրմաները և ճյուղերը (SPEC §62–63)
  union select e.firm_id from employees e join firms f on f.id = e.firm_id
  where (e.user_id in (select id from tu) or e.parked_user_id in (select id from tu)) and f.name like 'Թեստ%'
) x where id not in ('10000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000002','10000000-0000-0000-0000-000000000003');
create temp table te as select id from employees where firm_id in (select id from tf) or user_id in (select id from tu) or former_user_id in (select id from tu) or parked_user_id in (select id from tu);
delete from archive_items where firm_id in (select id from tf) or shop_id in (select id from ts);
delete from scores where id in (select id from ts union select id from tf union select id from tu);
delete from score_events where subject in (select id from ts union select id from tf union select id from tu);
delete from health_complaints where user_id in (select id from tu) or product_id in (select id from products where firm_id in (select id from tf));
delete from platform_admins where user_id in (select id from tu);
delete from admin_actions where admin_id in (select id from tu) or target in (select id from tu union select id from ts);
delete from order_items where order_id in (select id from orders where shop_id in (select id from ts) or firm_id in (select id from tf));
delete from orders where shop_id in (select id from ts) or firm_id in (select id from tf);
delete from payments where shop_id in (select id from ts) or firm_id in (select id from tf);
delete from job_invites where invited_by in (select id from te);
delete from code_invites where user_id in (select id from tu) or created_by in (select id from tu);
delete from shop_firm_links where shop_id in (select id from ts) or firm_id in (select id from tf);
delete from deal_interests where shop_id in (select id from ts) or deal_id in (select id from supplier_deals where firm_id in (select id from tf));
delete from supplier_deals where firm_id in (select id from tf);
delete from supply_offers where firm_id in (select id from tf) or request_id in (select id from supply_requests where shop_id in (select id from ts));
delete from supply_requests where shop_id in (select id from ts);
delete from messages where conversation_id in (select id from conversations where a in (select id from tu) or b in (select id from tu));
delete from conversations where a in (select id from tu) or b in (select id from tu);
delete from shops where id in (select id from ts);
delete from businesses where owner in (select id from tu);
delete from business_staff where user_id in (select id from tu);
delete from freelancers where user_id in (select id from tu);
update employees set default_forward_to = null where default_forward_to in (select id from te);
update employees set merged_into = null where merged_into in (select id from te);
delete from employees where id in (select id from te);
delete from lines where firm_id in (select id from tf);
delete from products where firm_id in (select id from tf);
delete from firms where id in (select id from tf);
delete from employees where invite_code is not null and name like 'Թեստ%';
delete from auth.users where id in (select id from tu);
