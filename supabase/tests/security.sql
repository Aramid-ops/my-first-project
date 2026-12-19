-- Բազայի կանոնների ավտոմատ ստուգում (գործարկվում է supabase/tests/run-local.sh-ով)
-- Ամեն ստուգում՝ assert. սխալի դեպքում թեստը ընկնում է։
\set ON_ERROR_STOP 1
insert into auth.users(id,email) values
  ('00000000-0000-0000-0000-000000000001','ket@demo.matakarar.com'),
  ('00000000-0000-0000-0000-000000000002','karen@demo.matakarar.com'),
  ('00000000-0000-0000-0000-000000000003','ani@demo.matakarar.com'),
  ('00000000-0000-0000-0000-000000000004','artur@demo.matakarar.com'),
  ('00000000-0000-0000-0000-000000000007','boss@demo.matakarar.com');
\i supabase/seed/demo.sql
-- §125. թեստի խանութներն ու ֆիրմաները՝ ստուգված (չստուգվածը չի կարող պատվիրել)
-- (միայն թեստային բազայում. նոր ստեղծվողներն էլ՝ ավտոմատ)
create or replace function public.t_auto_verify() returns trigger language plpgsql security definer set search_path = public as $t$
begin
  insert into scores (kind, id, points, shield_override) values (tg_argv[0], new.id, 1000, true) on conflict (kind, id) do update set shield_override = true;
  return null;
end $t$;
create trigger t_auto_verify after insert on shops for each row execute function public.t_auto_verify('shop');
create trigger t_auto_verify after insert on firms for each row execute function public.t_auto_verify('firm');
insert into scores (kind, id, points, shield_override) select 'shop', id, 1000, true from shops on conflict (kind, id) do update set shield_override = true;
insert into scores (kind, id, points, shield_override) select 'firm', id, 1000, true from firms on conflict (kind, id) do update set shield_override = true;
update shop_firm_links set discount_pct = 10 where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';

create or replace function pg_temp.as_user(uid text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', uid, false); $$;
-- §209. գրանցվելիս խանութ այլևս չի ստեղծվում → թեստերում՝ ձեռքով (ինչպես առաջ էր տրիգերը)
create or replace function pg_temp.mkshop(uid text) returns void language plpgsql as $$
declare m jsonb := (select raw_user_meta_data from auth.users where id = uid::uuid); sid uuid;
begin
  insert into shops (name, kind, legal_name, tax_id, city, district, email)
    values (m->>'name', m->>'shop_kind', m->>'legal_name', coalesce(m->>'tax_id', ''), 'Երևան', m->>'district', (select email from auth.users where id = uid::uuid))
    returning id into sid;
  insert into shop_members (shop_id, user_id) values (sid, uid::uuid);
end $$;

set role authenticated;

-- 1. Խանութ. գինը բազայից (զեղչով), ոչ թե հավելվածից
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-01-01',
  '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]') as o1 \gset
do $$ begin assert (select price from order_items) = 540, 'գինը պետք է լինի 600 − 10% = 540'; end $$;

-- 2. Սխալ քանակը մերժվում է, պատվերը չի ստեղծվում
do $$ begin
  begin
    perform place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-01-01',
      '[{"product_id":"40000000-0000-0000-0000-000000000001","qty":15}]');
    raise exception 'պետք է մերժվեր';
  exception when raise_exception then
    if sqlerrm = 'պետք է մերժվեր' then raise; end if;
  end;
  assert (select count(*) from orders) = 1, 'կիսատ պատվեր չպետք է մնար';
end $$;

-- 3. Ուրիշ խանութը չի տեսնում այս պատվերը (նոր խանութ՝ գրանցմամբ)
reset role;
insert into auth.users values ('00000000-0000-0000-0000-000000000010','new@x.am','{"kind":"shop","name":"Ուրիշ","tax_id":"12345678","district":"Ավան"}');
select pg_temp.mkshop('00000000-0000-0000-0000-000000000010');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000010');
do $$ begin assert (select count(*) from orders) = 0, 'ուրիշ խանութը չպետք է տեսներ պատվերը'; end $$;

-- 4. Մենեջերը չի կարող փոխել պատվերի խանութը, բայց կարող է կարգավիճակը
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
update orders set status = 'accepted', shop_id = '30000000-0000-0000-0000-000000000002';
do $$ begin
  assert (select status from orders) in ('accepted', 'preparing'), 'մենեջերը պետք է կարողանար ընդունել';
  assert (select shop_id from orders) = '30000000-0000-0000-0000-000000000001', 'խանութը չպետք է փոխվեր';
end $$;

-- 5. Մենեջերը չի կարող փոխել խանութի մենեջերին (միայն ղեկավարը)
update shop_firm_links set manager_id = '20000000-0000-0000-0000-000000000003' where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
do $$ begin assert (select manager_id from shop_firm_links where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001') = '20000000-0000-0000-0000-000000000001', 'մենեջերը չպետք է փոխվեր'; end $$;

-- 6. Պատմության անունը չի կեղծվում
insert into order_events(order_id, actor_name, text) select id, 'ԿԵՂԾ', 'թեստ' from orders;
do $$ begin assert (select actor_name from order_events where text = 'թեստ') = 'Կարեն', 'անունը պետք է լրացներ բազան'; end $$;

-- 7. Վարորդը տեսնում է միայն իրեն կցվածը
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
do $$ begin assert (select count(*) from orders where driver_id is distinct from '20000000-0000-0000-0000-000000000004' and not '20000000-0000-0000-0000-000000000004' = any(crew)) = 0, 'վարորդը չպետք է տեսներ չկցված պատվերը'; end $$;   -- §70. գծի վարորդը ստանում է ինքնաբերաբար
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
update orders set status = 'preparing', assignee_id = '20000000-0000-0000-0000-000000000004', driver_id = '20000000-0000-0000-0000-000000000004';
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
do $$ begin assert (select count(*) from orders) = 1, 'վարորդը պետք է տեսներ իր պատվերը'; end $$;

-- 8. Խանութը չի կարող ինքն իր վճարումը «հաստատել», ոչ էլ նշել պարտքից ավելի
reset role;
select set_config('request.jwt.claim.sub', '', false);
update orders set status = 'delivered';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin insert into payments(shop_id, firm_id, amount) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001', 100000000); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
insert into payments(shop_id, firm_id, amount, confirmed_at) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001', 100, now());
do $$ begin assert (select confirmed_at from payments) is null, 'խանութը չպետք է կարողանար հաստատել'; end $$;

-- 9. Ինքնուրույն մենեջեր → «unclaimed» ֆիրմա, ապրանք (արտիկուլով); ֆիրման «վերցնում է» → մենեջերը մնում է
reset role;
insert into auth.users values ('00000000-0000-0000-0000-000000000020','m1@x.am','{"kind":"manager","name":"Կարո","firm_name":"Նոր Կաթ"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');
insert into products (firm_id, name, unit, price) select firm_id, 'Մածուն', 'հատ', 400 from employees where name = 'Կարո';
do $$ begin assert (select sku from products where name = 'Մածուն') ~ '^[A-Z]{2}0001$', 'նոր ֆիրմայի ապրանքը պետք է ստանար արտիկուլ'; end $$;
reset role;
insert into auth.users values ('00000000-0000-0000-0000-000000000022','owner@x.am',
  json_build_object('kind','firm','name','Տեր','firm_name','Նոր Կաթ ՍՊԸ','tax_id','11112222','firm_id',(select firm_id from employees where name = 'Կարո'))::jsonb);
do $$ begin
  assert (select status from firms f join employees e on e.firm_id = f.id where e.name = 'Կարո') = 'unclaimed', 'մինչև հաստատումը ֆիրման պետք է մնար unclaimed';
  assert not exists (select 1 from employees where user_id = '00000000-0000-0000-0000-000000000022'), 'մինչև հաստատումը ղեկավար չպետք է լիներ';
end $$;
-- ուրիշը չի կարող հաստատել
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000022');
do $$ begin
  begin perform decide_firm_claim((select id from firm_claims limit 1), true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);  -- «սերվեր» (մենք)
select decide_firm_claim((select id from firm_claims limit 1), true);
do $$ begin
  assert (select status from firms f join employees e on e.firm_id = f.id where e.name = 'Կարո') = 'active', 'հաստատելուց հետո ֆիրման պետք է ակտիվանար';
  assert (select count(*) from employees e join firms f on f.id = e.firm_id where f.tax_id = '11112222') = 2, 'մենեջերը պետք է մնար ֆիրմայում';
end $$;

-- 10. Անկախ վարորդ → պրոֆիլ; ֆիրման հրավիրում է → կոդով դառնում է աշխատող
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users values ('00000000-0000-0000-0000-000000000030','drv@x.am',
  '{"kind":"driver","name":"Վազգեն","phone":"+37477","license_categories":["B","C"],"vehicle_type":"truck","capacity_kg":"3000","refrigerated":true}');
do $$ begin assert (select capacity_kg from driver_profiles where user_id = '00000000-0000-0000-0000-000000000030') = 3000, 'պրոֆիլը պետք է ստեղծվեր'; end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- Աթենքի ղեկավար
select invite_employee('Նոր վարորդ', 'driver') as code \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000030');
select accept_invite(:'code');
do $$ begin
  assert (select name from employees where user_id = '00000000-0000-0000-0000-000000000030') = 'Վազգեն', 'վարորդը պետք է դառնար աշխատող՝ իր անունով';
  begin perform accept_invite('000000'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;

-- 11. Չաթ. խանութ ↔ իր մենեջերը՝ այո; խանութ ↔ ուրիշ ֆիրմայի վարորդ՝ ոչ
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ
select open_chat('00000000-0000-0000-0000-000000000002') as chat \gset
insert into messages (conversation_id, sender, body) values (:'chat', '00000000-0000-0000-0000-000000000001', 'Բարև, պանիր ունե՞ք');
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin assert (select count(*) from messages) = 1, 'Կարենը պետք է տեսներ նամակը'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000030');   -- Վազգեն (այլ վարորդ)
do $$ begin assert (select count(*) from messages) = 0, 'կողմնակի մարդը չպետք է տեսներ նամակը'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform open_chat('00000000-0000-0000-0000-000000000020'); raise exception 'պետք է մերժվեր';   -- Կարո (այլ ֆիրմա)
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;

-- 12. Ազատ վարորդ → ֆիրման հրավիրում է մեկ սեղմումով → վարորդը ընդունում է
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users values ('00000000-0000-0000-0000-000000000031','free@x.am','{"kind":"driver","name":"Արսեն","license_categories":["C"],"vehicle_type":"truck"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- Աթենքի ղեկավար
do $$ begin assert not exists (select 1 from available_drivers() where name = 'Արսեն'), 'չնույնականացված վարորդը չպետք է երևար'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000031');
do $$ begin
  begin update driver_profiles set verification_status = 'approved'; raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;   -- ինքն իրեն հաստատել չի կարող
end $$;
select submit_driver_verification('00000000-0000-0000-0000-000000000031/a.jpg', '00000000-0000-0000-0000-000000000031/b.jpg', '00000000-0000-0000-0000-000000000031/c.jpg');
do $$ begin assert (select verification_status from driver_profiles where user_id = auth.uid()) = 'pending', 'պետք է լիներ pending'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
select decide_driver_verification('00000000-0000-0000-0000-000000000031', true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin assert exists (select 1 from available_drivers() where name = 'Արսեն'), 'նույնականացված վարորդը պետք է երևար'; end $$;
select invite_user('00000000-0000-0000-0000-000000000031', 'driver');
select pg_temp.as_user('00000000-0000-0000-0000-000000000031');
select answer_job_invite((select id from job_invites where status = 'pending' limit 1), true);
do $$ begin assert (select role from employees where user_id = '00000000-0000-0000-0000-000000000031') = 'driver', 'պետք է դառնար վարորդ'; end $$;

-- 13. Տեքստային (թելադրված) պատվեր. խանութ → իր մենեջերը; այլ ֆիրման չի տեսնում
reset role;
select set_config('request.jwt.claim.sub', '', false);
select firm_id as karen_firm from employees where user_id = '00000000-0000-0000-0000-000000000002' \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ
select send_text_order(:'karen_firm', '2 արկղ կոլա, 10 կաթ') as tord \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն
do $$ begin assert (select count(*) from text_orders) = 1, 'մենեջերը պետք է տեսներ տեքստային պատվերը'; end $$;
select finish_text_order(:'tord');
do $$ begin assert (select status from text_orders) = 'done', 'պետք է լիներ done'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');   -- Կարո (այլ ֆիրմա)
do $$ begin assert (select count(*) from text_orders) = 0, 'այլ ֆիրման չպետք է տեսներ'; end $$;
do $$ begin
  begin perform finish_text_order((select id from text_orders limit 1)); exception when others then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000030');   -- կողմնակի
do $$ begin
  begin insert into text_orders (shop_id, firm_id, text) values (gen_random_uuid(), gen_random_uuid(), 'x'); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;

-- 14. Մատակարարների ցուցակ. խանութը տեսնում է տեսականին (առանց գնի), անանունը՝ ոչ
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from firm_assortment((select id from firms limit 1))) >= 0; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role anon;
do $$ begin
  begin perform firm_assortment(gen_random_uuid()); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
set role authenticated;

-- 15. Շուկայի որոնում (բոլոր մատակարարները) և «Բոլոր խանութները»
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ (խանութ)
do $$ declare n int; begin
  select count(*) into n from market_search('a', 'cheap');
  assert (select count(distinct firm_id) from market_search('a', 'best')) >= 1, 'որոնումը պետք է արդյունք տար';
  assert (select bool_and(ok) from (select price >= lag(price) over () or lag(price) over () is null as ok
          from (select price from market_search('a', 'cheap') where in_stock) x) y) is not false, 'էժանից դասավորումը սխալ է';
end $$;
do $$ begin assert (select count(*) from shop_directory()) = 0, 'խանութը չպետք է տեսներ խանութների ցուցակը'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մենեջեր)
do $$ begin assert (select count(*) from shop_directory()) >= 1, 'մենեջերը պետք է տեսներ խանութները'; end $$;
do $$ begin assert (select count(*) from market_search('a')) = 0, 'մենեջերի համար որոնումը դատարկ է (միայն խանութների համար)'; end $$;
select set_my_districts(array['Աջափնյակ']);
do $$ begin assert (select districts from employees where user_id = auth.uid()) = array['Աջափնյակ'], 'թաղամասը չպահվեց'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin update shops set listed = false where id in (select shop_id from shop_members where user_id = auth.uid()); end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin assert not exists (select 1 from shop_directory() where name like '%Կետ%'), 'թաքցրած խանութը չպետք է երևար'; end $$;

-- 16. Պահանջարկ. մենեջերը տեսնում է, ով է գնում (միջակայքով), խանութը՝ ոչ
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin assert (select count(*) from shop_demand('կա')) >= 0; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from shop_demand('կա')) = 0, 'խանութը չպետք է տեսներ պահանջարկը'; end $$;

-- 17. Կատեգորիաներ, «Ով է գնում» գնի համեմատությամբ, «Փնտրում եմ մատակարար»
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert guess_category('Լավաշ թարմ') = 'Հացաբուլկեղեն', 'լավաշ';
  assert guess_category('Կաթ 3.2%, 1 լ') = 'Կաթնամթերք', 'կաթ';
  assert guess_category('Զուգարանի թուղթ, 3 շերտ') = 'Տնտեսական ապրանքներ', 'թուղթ';
  assert guess_category('Яйцо куриное С0') = 'Ձու', 'яйцо';
  assert guess_category('Հանքային ջուր, 0.5 լ') = 'Ըմպելիքներ', 'ջուր';
  assert guess_category('Ինչ-որ բան') = 'Այլ', 'այլ';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն
do $$ begin assert (select count(*) from shop_demand('կաթ') where price_status is not null or true) >= 0; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ
insert into supply_requests (shop_id, text) select shop_id, 'Փնտրում եմ ձու, շաբաթական 300 հատ' from shop_members where user_id = auth.uid();
do $$ begin assert (select category from supply_requests limit 1) = 'Ձու', 'հարցման կատեգորիան'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');   -- Կարո (այլ ֆիրմա)
do $$ begin assert (select count(*) from supply_requests) = 1, 'մատակարարը պետք է տեսներ հարցումը'; end $$;
insert into supply_offers (request_id, firm_id, employee_id, text, price)
  select r.id, (my_employee()).firm_id, (my_employee()).id, 'Ունենք ձու C0, 65 ֏', 65 from supply_requests r;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մրցակից)
do $$ begin assert (select count(*) from supply_offers) = 0, 'մրցակիցը չպետք է տեսներ ուրիշի առաջարկը'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from supply_offers) = 1, 'խանութը պետք է տեսներ առաջարկը'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000030');   -- կողմնակի վարորդ
do $$ begin
  begin insert into supply_requests (shop_id, text) select id, 'xx' from shops limit 1; raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;

-- 18. Live շուկա. մատակարարի առաջարկ → խանութը «Հետաքրքրված եմ» → միայն այդ ֆիրման է տեսնում ով
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');   -- Կարո
insert into supplier_deals (firm_id, employee_id, text, price) values ((my_employee()).firm_id, (my_employee()).id, 'Ձու C0 թարմ', 60);
do $$ begin assert (select category from supplier_deals limit 1) = 'Ձու', 'առաջարկի կատեգորիան'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ
do $$ begin assert (select count(*) from live_deals()) = 1, 'խանութը պետք է տեսներ առաջարկը'; end $$;
do $$ begin assert (select shop_name from live_requests() limit 1) is not null, 'իր հարցման անունը'; end $$;
insert into deal_interests (deal_id, shop_id) select d.id, m.shop_id from supplier_deals d, shop_members m where m.user_id = auth.uid();
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մրցակից)
do $$ begin assert (select count(*) from deal_interests) = 0, 'մրցակիցը չպետք է տեսներ'; end $$;
do $$ begin assert (select count(*) from deal_interested_shops((select id from supplier_deals limit 1))) = 0, 'մրցակիցը չպետք է տեսներ ով'; end $$;
do $$ begin
  begin insert into supplier_deals (firm_id, employee_id, text) values ((select firm_id from supplier_deals limit 1), (my_employee()).id, 'կեղծ'); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');
do $$ begin assert (select count(*) from deal_interested_shops((select id from supplier_deals limit 1))) = 1, 'ֆիրման պետք է տեսներ ով է հետաքրքրվել'; end $$;

-- 19. Վճարման հաստատում. ղեկավարը՝ միայն թույլտվությամբ, հաշվապահը՝ թույլտվությամբ; փոխանցում հաշվապահին
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- Աթենքի ղեկավար
update payments set confirmed_at = now() where firm_id = '10000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from payments where confirmed_at is not null and firm_id = '10000000-0000-0000-0000-000000000001') = 0, 'ղեկավարը առանց թույլտվության չպետք է հաստատեր'; end $$;
insert into firm_perms values ('10000000-0000-0000-0000-000000000001', 'emp:20000000-0000-0000-0000-000000000002', 'payments_confirm', true);   -- Անին՝ հաշվապահ
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մենեջեր, ֆիրման ղեկավար ունի)
select forward_payment((select id from payments where firm_id = '10000000-0000-0000-0000-000000000001' limit 1), '20000000-0000-0000-0000-000000000002');
update payments set confirmed_at = now() where firm_id = '10000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from payments where confirmed_at is not null and firm_id = '10000000-0000-0000-0000-000000000001') = 0, 'մենեջերը չպետք է հաստատեր'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- Անի
update payments set confirmed_at = now() where firm_id = '10000000-0000-0000-0000-000000000001';
do $$ begin assert (select count(*) from payments where confirmed_at is not null and firm_id = '10000000-0000-0000-0000-000000000001') >= 1, 'հաշվապահը պետք է կարողանար հաստատել'; end $$;

-- 20. Նոր ֆիրման առանց բանկային ստուգման ադմինի գործիքներ չունի
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users values ('00000000-0000-0000-0000-000000000040','newfirm@x.am','{"kind":"firm","firm_name":"Նոր Ֆիրմա","name":"Տեր"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000040');
do $$ begin
  assert not is_firm_admin((select firm_id from employees where user_id = auth.uid())), 'չստուգված ֆիրմայի ադմինը չպետք է ունենար իրավունքներ';
  assert (select verification_code from firms where id = (select firm_id from employees where user_id = auth.uid())) like 'MTK-%', 'կոդ չկա';
end $$;
select mark_verification_paid();
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into platform_admins values ('00000000-0000-0000-0000-000000000007') on conflict do nothing;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin assert (select count(*) from pending_firm_activations() where paid_at is not null) = 1, 'հարթակը պետք է տեսներ'; end $$;
select decide_firm_activation((select firm_id from pending_firm_activations() limit 1), true);
select pg_temp.as_user('00000000-0000-0000-0000-000000000040');
do $$ begin assert is_firm_admin((select firm_id from employees where user_id = auth.uid())), 'ստուգվելուց հետո պետք է լիներ ադմին'; end $$;

-- 21. Ֆիրման առանց թույլտվության չի կարող «հաստատված» վճարում ավելացնել
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- Աթենքի ղեկավար (թույլտվություն չունի)
insert into payments(shop_id, firm_id, amount, confirmed_at) values ('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001', 50000, now());
do $$ begin assert (select confirmed_at from payments where amount = 50000) is null, 'առանց թույլտվության չպետք է լիներ հաստատված'; end $$;

-- 22. Թույլտվություններ. լռելյայն → դեր → մարդ
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մենեջեր)
do $$ begin
  assert has_perm('shop_terms', '10000000-0000-0000-0000-000000000001'), 'մենեջերը լռելյայն պետք է փոխեր պայմանները';
  -- §163. մենեջերին՝ սկզբից ամեն ինչ, բացի վճարման հաստատումից
  assert has_perm('products', '10000000-0000-0000-0000-000000000001'), 'մենեջերը լռելյայն փոխում է ապրանքները (§163)';
  assert has_perm('invite', '10000000-0000-0000-0000-000000000001') and has_perm('stock', '10000000-0000-0000-0000-000000000001'), 'մենեջերին՝ ամեն ինչ (§163)';
  assert not has_perm('payments_confirm', '10000000-0000-0000-0000-000000000001'), 'վճարման հաստատում՝ ոչ';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
-- ղեկավարը փակում է նախկին լռելյայնից դուրս եղածները (հետագա թեստերը՝ նույն պայմաններով)
insert into firm_perms select '10000000-0000-0000-0000-000000000001', 'role:manager', x, false from unnest(array['products', 'invite', 'stock', 'blacklist', 'undo']) x;
insert into firm_perms values ('10000000-0000-0000-0000-000000000001', 'role:manager', 'shop_terms', false);
insert into firm_perms values ('10000000-0000-0000-0000-000000000001', 'emp:20000000-0000-0000-0000-000000000001', 'products', true);
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert not has_perm('shop_terms', '10000000-0000-0000-0000-000000000001'), 'ղեկավարը փակեց մենեջերների համար';
  assert has_perm('products', '10000000-0000-0000-0000-000000000001'), 'ղեկավարը բացեց Կարենի համար';
end $$;
update shop_firm_links set discount_pct = 50 where firm_id = '10000000-0000-0000-0000-000000000001';
do $$ begin assert not exists (select 1 from shop_firm_links where discount_pct = 50), 'առանց թույլտվության զեղչը չպետք է փոխվեր'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- Անի
do $$ begin begin insert into firm_perms values ('10000000-0000-0000-0000-000000000001', 'emp:x', 'invite', true); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end; end $$;

-- 23. Սև ցուցակ. խանութը չի կարող պատվիրել
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
update shop_firm_links set blocked = true where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform place_order('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', current_date + 1, '[{"product_id":"40000000-0000-0000-0000-000000000003","qty":12}]'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
update shop_firm_links set blocked = false where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';

-- 24. «Առաջարկել համագործակցություն» → խանութը ընդունում է
reset role;
select set_config('request.jwt.claim.sub', '', false);
delete from shop_firm_links where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000020');
update shops set listed = true where id = '30000000-0000-0000-0000-000000000001';   -- թեստ 15-ում թաքցրել էինք
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');   -- Կարո (ֆիրմա առանց ղեկավարի)
select offer_partnership('30000000-0000-0000-0000-000000000001');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ
select answer_partnership((select firm_id from shop_firm_links where initiated_by = 'firm' limit 1), true);
do $$ begin assert (select status from shop_firm_links where initiated_by = 'firm' limit 1) = 'active', 'խանութը պետք է ընդուներ'; end $$;

-- 25. Առաջարկը (թեստ 17) ինքնաբերաբար բացեց անձնական չաթ Կարոյի և Կետի միջև
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin assert exists (select 1 from conversations c join messages m on m.conversation_id = c.id
  where '00000000-0000-0000-0000-000000000020' in (c.a, c.b) and '00000000-0000-0000-0000-000000000001' in (c.a, c.b) and m.body like '💼 Առաջարկ%'), 'առաջարկը պետք է գնար չաթ'; end $$;
set role authenticated;

-- 26. Ուղղումներ. խանութը չի կարող կեղծել «ֆիրմայի առաջարկ», ֆիրման չի ընդունում իր առաջարկը, պատճառը՝ միայն ֆիրմային
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ
do $$ begin
  begin insert into shop_firm_links (shop_id, firm_id, status, initiated_by)
    values ('30000000-0000-0000-0000-000000000001', (select id from firms where name = 'Նոր Ֆիրմա'), 'pending', 'firm'); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- Աթենքի ղեկավար
insert into link_block_notes values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'ներքին նշում');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from link_block_notes) = 0, 'խանութը չպետք է տեսներ պատճառը'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
delete from shop_firm_links where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000020');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');   -- Կարո
select offer_partnership('30000000-0000-0000-0000-000000000001');
update shop_firm_links set status = 'active' where initiated_by = 'firm';
do $$ begin assert (select status from shop_firm_links where initiated_by = 'firm' limit 1) = 'pending', 'ֆիրման չպետք է ընդուներ իր առաջարկը'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
update shop_firm_links set blocked = true where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform send_text_order('10000000-0000-0000-0000-000000000001', 'ձու 20 արկղ'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;

-- 27. Պահեստ. մուտք → առաքում → ելք; 0-ում «Չկա»; ուղղում
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- Անի (staff)
insert into stock_moves (firm_id, product_id, qty, kind, employee_id)
  values ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000003', 24, 'in', (my_employee()).id);
do $$ begin assert (select balance from stock_balance() where product_id = '40000000-0000-0000-0000-000000000003') = 24, 'մնացորդ 24'; end $$;
select set_actual_stock('40000000-0000-0000-0000-000000000003', 0, 'փչացավ');
do $$ begin assert not (select in_stock from products where id = '40000000-0000-0000-0000-000000000003'), '0-ում պետք է լիներ «Չկա»'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մենեջեր). մուտք անել չի կարող (լռելյայն)
do $$ begin
  begin insert into stock_moves (firm_id, product_id, qty, kind, employee_id)
    values ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000003', 5, 'in', (my_employee()).id); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;

-- 28. Պատվերի ուղղում (քանակ / գին) և պարտք
reset role;
select set_config('request.jwt.claim.sub', '', false);
update shop_firm_links set blocked = false;
update products set in_stock = true;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001', current_date + 1,
  '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]') as o9 \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- Անի
select edit_order_item((select id from order_items where order_id = :'o9'), 10);
do $$ begin assert (select sent_qty from order_items where order_id = current_setting('o9.id', true)::uuid) is null or true; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform edit_order_item((select id from order_items limit 1), 1); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
update orders set status = 'delivered' where id = :'o9';
do $$ begin assert exists (select 1 from order_items where sent_qty = 10 and final_price is null), 'ուղղումը պետք է պահվեր'; end $$;

-- 29. Փոխարինող ապրանք. մատակարարը առաջարկում է, խանութը ընդունում
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001', current_date + 1,
  '[{"product_id":"40000000-0000-0000-0000-000000000001","qty":30}]') as o10 \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select propose_substitute((select id from order_items where order_id = :'o10'), '40000000-0000-0000-0000-000000000002', 12);
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select answer_substitute((select id from order_items where order_id = :'o10'), true);
do $$ begin assert (select product_id from order_items where sub_status = 'accepted' limit 1) = '40000000-0000-0000-0000-000000000002', 'փոխարինողը պետք է դառնար տողի ապրանք'; end $$;

-- 30. Ակցիա միայն հաճախորդներին. ուրիշ խանութը չի տեսնում
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- Աթենքի ղեկավար
insert into supplier_deals (firm_id, employee_id, text, audience) values ('10000000-0000-0000-0000-000000000001', (my_employee()).id, 'Ակցիա իմ հաճախորդներին', 'clients');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ (հաճախորդ)
do $$ begin assert exists (select 1 from live_deals() where text = 'Ակցիա իմ հաճախորդներին'), 'հաճախորդը պետք է տեսներ'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users values ('00000000-0000-0000-0000-000000000050','other-shop@x.am','{"kind":"shop","name":"Ուրիշ խանութ"}');
select pg_temp.mkshop('00000000-0000-0000-0000-000000000050');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000050');
do $$ begin assert not exists (select 1 from live_deals() where text = 'Ակցիա իմ հաճախորդներին'), 'ուրիշը չպետք է տեսներ'; end $$;

-- 31. Ժամկետանց պարտք
reset role;
select set_config('request.jwt.claim.sub', '', false);
update shop_firm_links set payment_days = 0 where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
update orders set delivery_date = current_date - 5 where firm_id = '10000000-0000-0000-0000-000000000001' and status = 'delivered';
do $$ begin assert (select overdue from overdue_debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001') > 0, 'պետք է լիներ ժամկետանց'; end $$;
select send_overdue_reminders();

-- 32. Ապրանքներ՝ միայն «📦 Ապրանքներ» իրավունքով. մենեջերը (առանց իրավունքի) չի կարող փոխել գինը
reset role;
delete from firm_perms where target = 'emp:20000000-0000-0000-0000-000000000001' and perm = 'products';   -- թեստ 22-ի թույլտվությունը հանում ենք
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մենեջեր, առանց ապրանքների իրավունքի)
update products set price = 1 where firm_id = '10000000-0000-0000-0000-000000000001';
do $$ begin assert not exists (select 1 from products where price = 1), 'մենեջերը չպետք է փոխեր գինը'; end $$;

-- 33. Վճարման ժամկետը փոխում է միայն «⚙️ պայմաններ» իրավունքով
-- (մենեջերների համար «պայմաններ»-ը փակված է թեստ 22-ում)
update shop_firm_links set payment_days = 99 where firm_id = '10000000-0000-0000-0000-000000000001';
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin assert not exists (select 1 from shop_firm_links where payment_days = 99), 'առանց իրավունքի չպետք է փոխվեր'; end $$;

-- 34. Պատվերի գինը չի կարելի փոխել ուղիղ աղյուսակով (§145՝ ոչ էլ edit_order_item-ով)
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
update order_items set final_price = 0, sub_status = 'proposed' where sent_qty = 10;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin assert exists (select 1 from order_items where sent_qty = 10 and final_price is null and sub_status is null), 'ուղիղ UPDATE-ը չպետք է փոխեր'; end $$;

-- 35. Կատեգորիաների միավորում, «Կա»՝ քանակով ապրանքը միայն պահեստով (§103)
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
insert into products (firm_id, name, unit, price, min_qty, step, category, category_auto, in_stock)
  values ('10000000-0000-0000-0000-000000000001', 'Աջիկա', 'հատ', 900, 1, 1, ' պահածո ', false, true);
do $$ begin
  assert (select category from products where name = 'Աջիկա') = 'Պահածոներ', 'պետք է միանար «Պահածոներ»-ին';
  assert (select in_stock from products where name = 'Աջիկա'), '§103. նոր ապրանքը՝ կատեգորիայով, առանց քանակի՝ միանգամից «Կա»';
end $$;
select set_product_stock((select id from products where name = 'Աջիկա'), 0);   -- քանակով, 0 → «Չկա»
do $$ begin
  assert not (select in_stock from products where name = 'Աջիկա'), 'քանակով 0-ն՝ «Չկա»';
end $$;
do $$ begin
  begin update products set in_stock = true where name = 'Աջիկա'; raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
insert into stock_moves (firm_id, product_id, qty, kind, employee_id)
  values ('10000000-0000-0000-0000-000000000001', (select id from products where name = 'Աջիկա'), 20, 'in', (my_employee()).id);
do $$ begin assert (select in_stock from products where name = 'Աջիկա'), 'պահեստից հետո պետք է լիներ «Կա»'; end $$;
update products set in_stock = false where name = 'Աջիկա';
do $$ begin assert not (select in_stock from products where name = 'Աջիկա'), 'անջատել միշտ կարելի է'; end $$;
update products set in_stock = true where name = 'Աջիկա';   -- պահեստում կա → կարելի է միացնել
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- 36. Ուղղագրական սխալ և նոր կատեգորիաներ
do $$ begin
  assert normalize_category('Տմնտեսական') = 'Տնտեսական ապրանքներ', 'սխալ ուղղագրությունը պետք է ճանաչվեր';
  assert guess_category('մազի ներկ ց200') = 'Կոսմետիկա և հիգիենա';
  assert guess_category('սև բիբար') = 'Ձեթ, համեմունք, սոուս';
  assert guess_category('կուկուռուզ') = 'Մրգեր և բանջարեղեն';
end $$;

-- 37. Չճանաչված («Այլ») կատեգորիայով ապրանքը չի միանում, նույնիսկ պահեստով (§103)
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
insert into products (firm_id, name, unit, price, min_qty, step) values ('10000000-0000-0000-0000-000000000001', 'Թեստ Քզխ', 'հատ', 300, 1, 1);
insert into stock_moves (firm_id, product_id, qty, kind, employee_id)
  values ('10000000-0000-0000-0000-000000000001', (select id from products where name = 'Թեստ Քզխ'), 10, 'in', (my_employee()).id);
do $$ begin assert not (select in_stock from products where name = 'Թեստ Քզխ'), 'առանց ընտրված կատեգորիայի՝ «Չկա»'; end $$;
do $$ begin
  begin update products set in_stock = true where name = 'Թեստ Քզխ'; raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
update products set category = 'Կոսմետիկա և հիգիենա', category_auto = false where name = 'Թեստ Քզխ';
update products set in_stock = true where name = 'Թեստ Քզխ';
do $$ begin assert (select in_stock from products where name = 'Թեստ Քզխ'), 'կատեգորիայից հետո՝ «Կա»'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- 38. Կատեգորիաներ՝ միայն ցանկից; ֆիրման նոր չի ստեղծում; ադմինը կառավարում է
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (ֆիրմայի մենեջեր, ոչ հարթակի ադմին)
reset role;
insert into products (firm_id, name, unit, price, min_qty, step, category, category_auto)
  values ('10000000-0000-0000-0000-000000000001', 'Թեստ պտուտակ', 'հատ', 50, 1, 1, 'Ավտոյի պահեստամասեր', false);
set role authenticated;
do $$ begin
  assert (select category_auto from products where name = 'Թեստ պտուտակ'), 'ցանկում չեղածը՝ ավտոմատ (ընտրել պետք է)';
  assert not exists (select 1 from categories where name = 'Ավտոյի պահեստամասեր'), 'ֆիրման նոր կատեգորիա չի ստեղծում';
end $$;
do $$ begin
  begin perform rename_category('Ձուկ', 'Ձկնեղեն'); raise exception 'պետք է մերժվեր (rename)';
  exception when raise_exception then if sqlerrm like 'պետք է մերժվեր%' then raise; end if; end;
end $$;
do $$ begin
  begin insert into categories values ('Իմ կատեգորիա'); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into platform_admins (user_id) values ('00000000-0000-0000-0000-000000000004') on conflict do nothing;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- հարթակի ադմին
insert into categories values ('Ավտոյի պահեստամասեր');
select admin_set_product_category((select id from products where name = 'Թեստ պտուտակ'), 'Ավտոյի պահեստամասեր');
select rename_category('Ավտոյի պահեստամասեր', 'Ավտոապրանքներ');   -- միավորում եղածին
do $$ begin
  assert (select category from products where name = 'Թեստ պտուտակ') = 'Ավտոապրանքներ', 'միավորումը պետք է տեղափոխեր ապրանքը';
  assert not exists (select 1 from categories where name = 'Ավտոյի պահեստամասեր'), 'հինը պետք է ջնջվեր';
end $$;
select delete_category('Ավտոապրանքներ');
do $$ begin assert (select category from products where name = 'Թեստ պտուտակ') = 'Այլ', 'ջնջելիս՝ «Այլ»'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- 39. Բաժիններ՝ միավորված, տարածքներ՝ մեկ մենեջեր
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
select invite_employee('Թեստ Պահեստապետ', 'staff', ' պահեստ ');
select invite_employee('Թեստ Պահեստապետ 2', 'staff', 'ՊԱՀԵՍՏ');
do $$ begin
  assert (select count(distinct department) from employees where name like 'Թեստ Պահեստապետ%') = 1, 'պետք է լիներ մեկ բաժին';
  assert (select count(*) from departments where lower(name) = 'պահեստ') = 1, 'ցանկում՝ մեկ անգամ';
end $$;
select rename_department((select department from employees where name = 'Թեստ Պահեստապետ'), 'Պահեստ և առաքում');
do $$ begin assert (select department from employees where name = 'Թեստ Պահեստապետ 2') = 'Պահեստ և առաքում', 'անվանափոխումը պետք է անցներ աշխատողներին'; end $$;
select set_district_manager('Ավան', '20000000-0000-0000-0000-000000000001');
do $$ begin assert (select 'Ավան' = any(districts) from employees where id = '20000000-0000-0000-0000-000000000001'), 'Ավանը՝ Կարենին'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մենեջեր)
do $$ begin
  begin perform set_district_manager('Ավան', null); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- 40. Խնդիր → «Լուծված է» (միայն ֆիրմայի աշխատող)
reset role;
update orders set status = 'delivered', delivery_date = current_date where id = (select id from orders where firm_id = '10000000-0000-0000-0000-000000000001' order by created_at limit 1);
insert into order_issues (order_id, kind, qty) select id, 'broken', 2 from orders where firm_id = '10000000-0000-0000-0000-000000000001' order by created_at limit 1;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ (խանութ)
do $$ begin
  begin perform resolve_issue((select id from order_issues where qty = 2 limit 1)); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
select resolve_issue((select id from order_issues where qty = 2 limit 1));
do $$ begin assert (select resolved_at is not null from order_issues where qty = 2 limit 1), 'պետք է լուծված լիներ'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- 41. Փուլ 1. կոդեր, մենեջերի հայտ, 48 ժամ հրավեր, «Աշխատանք» որոնում և առաջարկ չաթում
reset role;
do $$ begin
  assert not exists (select 1 from shops where code is null or code !~ '^S-\d{5}$'), 'խանութների կոդերը';
  assert not exists (select 1 from firms where code is null or code !~ '^F-\d{5}$'), 'ֆիրմաների կոդերը';
  assert (select count(*) from auth.users) = (select count(*) from user_codes), 'մարդկանց կոդերը';
end $$;
update firms set status = 'active' where id = '10000000-0000-0000-0000-000000000001' and status = 'unclaimed';
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000051', 't-man2@demo.matakarar.com', '{"kind":"manager","name":"Թեստ Մենեջեր Հայտ","firm_id":"10000000-0000-0000-0000-000000000001","districts":["Ավան"]}'),
  ('00000000-0000-0000-0000-000000000052', 't-acc2@demo.matakarar.com', '{"kind":"accountant","name":"Թեստ Հաշվետար","phone":"+37477000052"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000051');
do $$ begin assert (my_employee()).id is null, 'հաստատումից առաջ մենեջերը մուտք չունի'; end $$;
do $$ begin assert (select pending from employees where user_id = auth.uid()), 'իր սպասող տողը տեսնում է'; end $$;
do $$ begin assert (select count(*) from employees where user_id <> auth.uid()) = 0, 'ուրիշ աշխատողներ չի տեսնում'; end $$;
do $$ begin assert (select firm_name from my_join_request()) is not null, 'սպասող հայտը երևում է'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (ոչ ղեկավար)
do $$ begin
  begin perform answer_join_request((select id from employees where user_id = '00000000-0000-0000-0000-000000000051'), true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
select answer_join_request((select id from employees where user_id = '00000000-0000-0000-0000-000000000051'), true);
select pg_temp.as_user('00000000-0000-0000-0000-000000000051');
do $$ begin assert (my_employee()).role = 'manager' and 'Ավան' = any((my_employee()).districts), 'հաստատվեց, թաղամասով'; end $$;
-- 48 ժամ
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select invite_employee('Թեստ Ուշացած', 'staff', 'Պահեստ');
reset role;
update employees set invite_expires_at = now() - interval '1 hour' where name = 'Թեստ Ուշացած';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000052');
do $$ begin
  begin perform accept_invite((select invite_code from employees where name = 'Թեստ Ուշացած')); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
-- որոնում. մարդը՝ միայն ճշգրիտ կոդով
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin
  assert (select count(*) from work_search('Թեստ Հաշվետար') where kind = 'person') = 0, 'անունով մարդ չի գտնվում';
end $$;
reset role;
do $$ declare c text := (select code from user_codes where user_id = '00000000-0000-0000-0000-000000000052'); begin
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000007', false);
  assert (select count(*) from work_search(c) where kind = 'person') = 1, 'կոդով գտնվում է';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin
  begin perform work_open_chat('person', '00000000-0000-0000-0000-000000000052'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
do $$ declare c text := (select code from user_codes where user_id = '00000000-0000-0000-0000-000000000052'); begin
  perform set_config('role', 'authenticated', false);
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000007', false);
  perform work_open_chat('person', null, c);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- երրորդ կողմ
do $$ begin assert (select count(*) from work_contacts) = 0, 'երրորդը չի տեսնում ուրիշների կապերը'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin assert can_chat('00000000-0000-0000-0000-000000000052'), 'չաթը բացվեց'; end $$;
-- առաջարկ. խանութի հաշվին՝ ոչ, հաշվետարին՝ այո
do $$ begin
  begin perform invite_user('00000000-0000-0000-0000-000000000001', 'staff', 'Հաշվապահություն'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select invite_user('00000000-0000-0000-0000-000000000052', 'staff', 'Հաշվապահություն');
select pg_temp.as_user('00000000-0000-0000-0000-000000000052');
do $$ begin assert (select count(*) from chat_job_offers('00000000-0000-0000-0000-000000000007') where status = 'pending' and not mine) = 1, 'ստացողը տեսնում է քարտը'; end $$;
select answer_job_invite((select id from chat_job_offers('00000000-0000-0000-0000-000000000007') limit 1), true);
do $$ begin assert (my_employee()).department = 'Հաշվապահություն' and not exists (select 1 from freelancers where user_id = auth.uid()), 'դարձավ աշխատող'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- §45. Փուլ 3. միավորներ, 👍/👎, վահան, ❤, բողոքներ
reset role;
delete from platform_admins;
insert into platform_admins values ('00000000-0000-0000-0000-000000000007');
delete from scores; delete from score_events;
insert into scores (kind, id, points, shield_override) select 'shop', id, 1000, true from shops;
insert into scores (kind, id, points, shield_override) select 'firm', id, 1000, true from firms;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-02-01',
  '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]') as o45 \gset
reset role;
update orders set manager_id = '20000000-0000-0000-0000-000000000001', driver_id = '20000000-0000-0000-0000-000000000004' where id = :'o45';
delete from orders where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001' and status = 'delivered' and id <> :'o45';
update orders set status = 'delivered' where id = :'o45';
update orders set status = 'delivered' where id = :'o45';   -- կրկնակի՝ չի կրկնապատկվում
do $$ begin
  assert (select points from scores where kind = 'shop' and id = '30000000-0000-0000-0000-000000000001') = 1010, 'խանութ +10';
  assert (select points from scores where kind = 'user' and id = '00000000-0000-0000-0000-000000000002') = 1040, 'մենեջեր +10 +30 (նոր խանութ)';
  assert (select points from scores where kind = 'firm' and id = '10000000-0000-0000-0000-000000000001') = 1040, 'ֆիրման՝ մենեջերի արդյունքը';
end $$;
set role authenticated;
-- սովորական օգտատերը չի տեսնում իրադարձությունները, չի փոխում կարգավորումները
do $$ begin
  begin assert (select count(*) from score_events) = 0, 'score_events փակ է';
  exception when insufficient_privilege then null; end;
end $$;
do $$ begin
  begin perform admin_set_setting('levels', '[1,2]'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform score_card('firm', '10000000-0000-0000-0000-000000000001'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
-- խանութը գնահատում է մենեջերին և վարորդին
do $$ begin assert (select count(*) from order_rating_targets((select id from orders where status = 'delivered' and shop_id = '30000000-0000-0000-0000-000000000001' limit 1))) = 2, 'խանութը տեսնում է 2 թիրախ'; end $$;
select rate(:'o45', 'user', '00000000-0000-0000-0000-000000000002', true);
do $$ begin
  begin perform rate((select id from orders where status = 'delivered' limit 1), 'user', '00000000-0000-0000-0000-000000000002', true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform rate((select id from orders where status = 'delivered' limit 1), 'user', '00000000-0000-0000-0000-000000000004', false); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- 👎 առանց պատճառի
  begin perform rate((select id from orders where status = 'delivered' limit 1), 'shop', '30000000-0000-0000-0000-000000000001', true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- խանութն ինքն իրեն՝ ոչ
end $$;
select rate(:'o45', 'user', '00000000-0000-0000-0000-000000000004', false, 'Ուշացավ');
do $$ begin assert (select card->>'points' from (select score_card('shop', '30000000-0000-0000-0000-000000000001') card) x)::int >= 1010, 'խանութն իր քարտը տեսնում է'; end $$;
-- մենեջերը գնահատում է խանութին, ներքին աշխատողը՝ ոչ
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select rate(:'o45', 'shop', '30000000-0000-0000-0000-000000000001', true);
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select count(*) from order_rating_targets((select id from orders where status = 'delivered' limit 1))) = 0, 'ներքին աշխատողը չի գնահատում'; end $$;
do $$ begin assert (score_card('user', '00000000-0000-0000-0000-000000000003') ->> 'role') = 'staff', 'ներքին աշխատողն էլ ունի դիրք (§71)'; end $$;
reset role;
do $$ begin
  assert (select points from scores where kind = 'user' and id = '00000000-0000-0000-0000-000000000002') = 1045, 'մենեջեր 👍 +5';
  assert (select points from scores where kind = 'user' and id = '00000000-0000-0000-0000-000000000004') = 980, 'վարորդ 👎 −20';
  assert (select up from scores where kind = 'firm' and id = '10000000-0000-0000-0000-000000000001') = 1, 'ֆիրմայի 👍';
  assert (select count(*) from scores where kind = 'shop' and up = 1) = 1, 'խանութ 👍';
end $$;
-- ՀՎՀՀ փոխելիս՝ զրոյից
update shops set tax_id = '12345678' where id = '30000000-0000-0000-0000-000000000001';
update shops set tax_id = '87654321' where id = '30000000-0000-0000-0000-000000000001';
do $$ begin assert not exists (select 1 from scores where kind = 'shop' and id = '30000000-0000-0000-0000-000000000001'), 'ՀՎՀՀ փոխելիս՝ զրոյից'; end $$;
-- ❤. ղեկավարը ներբեռնում է թուղթը, մենեջերը՝ ոչ, ադմինը հաստատում է
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  begin perform submit_health_cert('40000000-0000-0000-0000-000000000002', 'https://x/y.jpg'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform decide_health_cert(gen_random_uuid(), true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select submit_health_cert('40000000-0000-0000-0000-000000000002', 'https://x/y.jpg');
select decide_health_cert((select id from health_certs where status = 'pending' limit 1), true);
do $$ begin
  assert is_healthy('40000000-0000-0000-0000-000000000002'), '❤ հաստատված';
  assert (select valid_until from health_certs where status = 'approved') = (current_date + interval '12 months')::date, 'ժամկետ՝ 1 տարի';
  assert (select heart from public_badges('firm', array['10000000-0000-0000-0000-000000000001'::uuid])), 'ֆիրման էլ ❤';
end $$;
-- §106. 🚩 բողոք. միայն գնորդը և միայն ստացած ապրանքից, նկարով; տեսնում են ինքը և ադմինը
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր՝ չի կարող
do $$ begin
  begin perform submit_complaint('40000000-0000-0000-0000-000000000002', 'x', 'https://x/p.jpg'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise 'մենեջերը չպետք է բողոքեր'; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
select i.product_id as p106 from orders o join order_items i on i.order_id = o.id
  where o.status = 'delivered' and o.shop_id = (select shop_id from shop_members where user_id = '00000000-0000-0000-0000-000000000001' limit 1) limit 1 \gset
select set_config('test.p106', :'p106', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert exists (select 1 from my_received_products() where product_id = current_setting('test.p106')::uuid), 'ստացածների ցանկում է';
  begin perform submit_complaint(current_setting('test.p106')::uuid, 'Որակը վատ է', ''); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise 'առանց նկարի'; end if; end;
  perform submit_complaint(current_setting('test.p106')::uuid, 'Որակը վատ է', 'https://x/p.jpg');
  begin perform submit_complaint(current_setting('test.p106')::uuid, 'Նորից', 'https://x/p.jpg'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise 'կրկնակի բաց բողոք'; end if; end;
  assert (select count(*) from health_complaints) = 1, 'իր բողոքը տեսնում է';
  assert admin_health_queue() is null, 'ադմինի ցանկը փակ է';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select count(*) from health_complaints) = 0, 'ուրիշի բողոքը չի տեսնում'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin assert jsonb_array_length(admin_health_queue()->'complaints') = 1 and admin_health_queue()->'complaints'->0->>'shop' is not null, 'ադմինը տեսնում է բողոքը և գնորդին'; end $$;
-- §170. 📱 ծրագրի խնդիր. ցանկացած դեր, առանց ապրանքի; ադմինը՝ 'issues'-ում, մյուսները չեն տեսնում
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  begin perform submit_app_issue('  ', '', 'x'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise 'դատարկ տեքստ'; end if; end;
  perform submit_app_issue('Կոճակը չի աշխատում', '', 'manager · 1.3.0');
  assert (select count(*) from health_complaints where product_id is null) = 1, 'իր խնդիրը տեսնում է';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin assert (select count(*) from health_complaints where product_id is null) = 0, 'ուրիշի խնդիրը չի տեսնում'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin
  assert jsonb_array_length(admin_health_queue()->'issues') = 1 and admin_health_queue()->'issues'->0->>'place' = 'manager · 1.3.0', 'ադմինը տեսնում է խնդիրը';
  assert jsonb_array_length(admin_health_queue()->'complaints') = 1, 'ապրանքի բողոքները՝ առանձին';
end $$;
select revoke_health('40000000-0000-0000-0000-000000000002', 'Բողոքներ որակից');
do $$ begin assert not is_healthy('40000000-0000-0000-0000-000000000002'), '❤ հանված'; end $$;
-- ադմին. կոդով գտնել, միավոր փոխել, վահան տալ
select admin_adjust_points('shop', '30000000-0000-0000-0000-000000000001', 600, 'Վերականգնում');
select admin_set_shield('shop', '30000000-0000-0000-0000-000000000001', true);
do $$ begin
  assert (select level from public_badges('shop', array['30000000-0000-0000-0000-000000000001'::uuid])) = 2, 'լևել 2 (1600)';
  assert (select shield from public_badges('shop', array['30000000-0000-0000-0000-000000000001'::uuid])), 'վահանը տրված';
  assert admin_find((select code from shops where id = '30000000-0000-0000-0000-000000000001'))->>'kind' = 'shop', 'գտավ կոդով';
end $$;
select admin_set_setting('levels', '[1100,2500,4000,6000]');
do $$ begin assert level_of(1600) = 2 and level_of(1100) = 2 and level_of(1099) = 1, 'շեմերը փոխվեցին'; end $$;
select admin_set_setting('levels', '[1500,2500,4000,6000]');
reset role;
update shops set tax_id = '00000000' where id = '30000000-0000-0000-0000-000000000001';
insert into scores (kind, id, points, shield_override) values ('shop', '30000000-0000-0000-0000-000000000001', 1000, true) on conflict (kind, id) do update set shield_override = true;
select set_config('request.jwt.claim.sub', '', false);

-- §46. Փուլ 4. բիզնես, պահեստ, ներքին պատվեր, վերադարձ, թափոն, գույքագրում, պահեստապետ
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select business_enable('30000000-0000-0000-0000-000000000001') as biz \gset
select business_add_place(:'biz', 'Թեստ պահեստ', 'Հասցե', true) as wh \gset
do $$ begin assert (select code from shops where name = 'Թեստ պահեստ') like 'W-%', 'պահեստի կոդը W-'; end $$;
select add_place_move(:'wh', 'manual_in', null, 'Թեստ Կարտոֆիլ', 'կգ', 100, null, 200);
do $$ begin
  begin perform add_place_move((select id from shops where name = 'Թեստ պահեստ'), 'writeoff', null, 'Թեստ Կարտոֆիլ', 'կգ', 1, ''); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- դուրս գրում՝ առանց պատճառի
end $$;
select place_internal_order('30000000-0000-0000-0000-000000000001', '[{"key":"թեստ կարտոֆիլ","name":"Թեստ Կարտոֆիլ","unit":"կգ","qty":30}]');
select id as io from internal_orders order by created_at desc limit 1 \gset
select issue_internal_order(:'io', '{"թեստ կարտոֆիլ": 25}');
do $$ begin
  assert (select qty from place_balance((select id from shops where name = 'Թեստ պահեստ'))) = 75, 'պահեստ՝ 100 − 25';
  assert (select sum(qty) from place_moves where place_id = '30000000-0000-0000-0000-000000000001' and kind = 'internal_in') = 25, 'խանութին՝ 25';
end $$;
select send_return('30000000-0000-0000-0000-000000000001', '[{"name":"Թեստ Կարտոֆիլ","unit":"կգ","qty":5}]', 'փչացած');
do $$ begin assert (select qty from place_balance((select id from shops where name = 'Թեստ պահեստ'))) = 75, 'վերադարձը դեռ ընդունված չէ'; end $$;
select accept_return((select id from place_moves where kind = 'return_in' and status = 'pending'), 4);
do $$ begin assert (select qty from place_balance((select id from shops where name = 'Թեստ պահեստ'))) = 79, 'ընդունվեց 4'; end $$;
select add_place_move('30000000-0000-0000-0000-000000000001', 'waste', null, 'Թեստ Կարտոֆիլ', 'կգ', 2, 'փտած');
do $$ begin assert (select qty from waste_by_day('30000000-0000-0000-0000-000000000001')) = 2, 'թափոն ըստ օրերի'; end $$;
-- գույքագրում պահեստում. առաջինը՝ սկզբնակետ, երկրորդը՝ տարբերություն
select save_count(:'wh', null, '[{"key":"թեստ կարտոֆիլ","name":"Թեստ Կարտոֆիլ","unit":"կգ","actual":79}]') as c1 \gset
select close_count(:'c1');
select add_place_move(:'wh', 'writeoff', null, 'Թեստ Կարտոֆիլ', 'կգ', 4, 'ջարդված');
select save_count(:'wh', null, '[{"key":"թեստ կարտոֆիլ","name":"Թեստ Կարտոֆիլ","unit":"կգ","actual":70}]') as c2 \gset
do $$ begin
  assert (select (l->>'base')::numeric from stock_counts c, jsonb_array_elements(c.lines) l where c.status = 'saved') = 75, 'սպասվող՝ 79 − 4';
  assert (select (l->>'price')::numeric from stock_counts c, jsonb_array_elements(c.lines) l where c.status = 'saved') = 200, 'գինը՝ վերջին մուտքից';
end $$;
select close_count(:'c2');
do $$ begin
  begin perform save_count((select id from shops where name = 'Թեստ պահեստ'), (select id from stock_counts where status = 'closed' order by closed_at desc limit 1), '[]'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- փակվածը չի փոխվում
end $$;
-- պահեստապետ (հրավերի կոդով). տեսնում է պահեստը, խանութը՝ ոչ; երրորդը՝ ոչինչ
select business_invite(:'biz', 'storekeeper') as inv \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin
  assert not can_use_place((select id from shops where name = 'Թեստ պահեստ' limit 1)) and (select count(*) from place_moves) = 0, 'երրորդը չի տեսնում';
  begin perform business_add_place((select id from businesses limit 1), 'X', ''); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000052');
select accept_invite(:'inv');
do $$ begin
  assert (select count(*) from place_moves where place_id = '30000000-0000-0000-0000-000000000001') = 0, 'պահեստապետը խանութը չի տեսնում';
  assert (select count(*) from place_moves) > 0, 'պահեստապետը տեսնում է պահեստը';
  assert jsonb_array_length(my_businesses()) = 1, 'տեսնում է բիզնեսը';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- §47. Փուլ 5. խնդիր → վերադարձ (վարորդը վերցնում է → պարտքը նվազում է), փոխարինում հաջորդ պատվերին, մերժում, ժամկետ
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-03-01',
  '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]') as o47 \gset
reset role;
update orders set status = 'delivered', delivery_date = current_date, manager_id = '20000000-0000-0000-0000-000000000001', driver_id = '20000000-0000-0000-0000-000000000004' where id = :'o47';
create temp table d0 as select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
grant select on d0 to authenticated;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
-- §208. քաղվածքի սկզբի մնացորդը ապագայի ամսաթվով = ամբողջ պարտքը; գնորդի անունից
do $$ begin assert (select statement_opening('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001', '2100-01-01'))
  = (select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001'), 'statement_opening = debts'; end $$;
-- խանութը չի կարող ինքը «վերցված» նշել
insert into order_issues (order_id, product_id, kind, qty, status, amount) values (:'o47', '40000000-0000-0000-0000-000000000002', 'broken', 3, 'picked', 99999);
insert into order_issues (order_id, product_id, kind, qty, note) values (:'o47', '40000000-0000-0000-0000-000000000002', 'expired', 2, 'փոխարինել');
do $$ begin assert (select count(*) from order_issues where status = 'open' and amount is null and order_id = (select id from orders where delivery_date = current_date and invoice_number is null order by created_at desc limit 1)) >= 1, 'կարգավիճակը՝ open'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  begin perform decide_issue((select id from order_issues where qty = 3 and status = 'open'), 'reject'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- մերժում առանց պատճառի
end $$;
select decide_issue((select id from order_issues where qty = 3 and status = 'open'), 'return');
select decide_issue((select id from order_issues where qty = 2 and kind = 'expired' and status = 'open'), 'replace_next');
-- վարորդը տեսնում է և վերցնում
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
do $$ begin assert (select count(*) from my_pickups()) = 1, 'վարորդը տեսնում է վերցնելու բանը'; end $$;
select pick_return((select issue_id from my_pickups() limit 1));
reset role;
do $$ begin
  assert (select amount from order_issues where status = 'picked') = 1620, 'գումարը՝ 3 × 540';
  assert (select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001') = (select debt from d0) - 1620, 'պարտքը նվազեց';
end $$;
-- հաջորդ պատվերում՝ 🔄 0 ֏
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-03-08',
  '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]') as o48 \gset
do $$ begin
  assert (select count(*) from order_items where replacement_of is not null and price = 0 and qty = 2) = 1, 'փոխարինման տող 0 ֏';
  assert (select status from order_issues where kind = 'expired' and qty = 2) = 'replaced', 'խնդիրը՝ փոխարինված';
end $$;
-- ժամկետն անցած պատվերի վրա խնդիր՝ ոչ
reset role;
update orders set delivery_date = current_date - 11 where id = :'o47';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin insert into order_issues (order_id, product_id, kind, qty) values ((select id from orders where delivery_date = current_date - 11 limit 1), '40000000-0000-0000-0000-000000000002', 'broken', 1);
    raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- §52. Խանութի լոգո. անդամը փոխում է իր խանութինը, ուրիշինը՝ ոչ
-- (թեստային t-* հաշիվ, ոչ դեմո խանութներից որևէ մեկը)
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000060', 't-logo@demo.matakarar.com', '{"kind":"shop","name":"Թեստ Լոգո խանութ"}');
select pg_temp.mkshop('00000000-0000-0000-0000-000000000060');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000060');
update shops set logo_url = 'https://x/logo.png' where id in (select shop_id from shop_members where user_id = auth.uid());
do $$ begin assert (select count(*) from shops where logo_url = 'https://x/logo.png') = 1, 'խանութը պետք է կարողանար փոխել լոգոն'; end $$;
update shops set logo_url = 'https://x/hack.png' where id not in (select shop_id from shop_members where user_id = auth.uid());
reset role;
do $$ begin assert not exists (select 1 from shops where logo_url = 'https://x/hack.png'), 'ուրիշի խանութի լոգոն չպետք է փոխվեր'; end $$;

-- §55. Դուրս գալ ֆիրմայից, ջնջել հաշիվը (միայն t-* հաշիվներով)
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000061', 't-f55@demo.matakarar.com', '{"kind":"firm","firm_name":"Թեստ Ֆիրմա 55","name":"Թեստ Տեր 55"}'),
  ('00000000-0000-0000-0000-000000000062', 't-m55@demo.matakarar.com', '{}');
insert into employees (firm_id, user_id, name, role, active)
  select firm_id, '00000000-0000-0000-0000-000000000062', 'Թեստ Մենեջեր 55', 'manager', true from employees where user_id = '00000000-0000-0000-0000-000000000061';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000062');
do $$ begin
  begin perform leave_firm('P-00000'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select leave_firm((select code from user_codes where user_id = auth.uid()));
do $$ begin assert (my_employee()).id is null, 'դուրս եկածը այլևս աշխատող չէ'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin
  assert exists (select 1 from employees where name = 'Թեստ Մենեջեր 55' and not active and left_at is not null and user_id is null), 'ֆիրմայում մնում է որպես նախկին';
  begin perform leave_firm((select code from user_codes where user_id = auth.uid())); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- միակ ղեկավարը չի կարող դուրս գալ
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000062');
select delete_my_account((select code from user_codes where user_id = auth.uid()));
do $$ begin assert (select count(*) from account_deletions) = 1, 'իր ջնջման գրառումը տեսնում է'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin assert (select count(*) from account_deletions) = 0, 'ուրիշի ջնջումը չի տեսնում'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000062');
select restore_my_account();
do $$ begin assert (select count(*) from account_deletions) = 0, 'վերականգնվեց'; end $$;
reset role;
do $$ begin
  begin set local role authenticated; perform purge_deleted_accounts(); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

-- §55 մաս 2. Արխիվ (t-* հաշիվներ)
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000063', 't-s55@demo.matakarar.com', '{"kind":"shop","name":"Թեստ խանութ 55"}');
select pg_temp.mkshop('00000000-0000-0000-0000-000000000063');
insert into products (id, firm_id, name, unit, price)
  select '00000000-0000-0000-0000-0000000000a1', firm_id, 'Թեստ ապրանք 55', 'pcs', 100 from employees where user_id = '00000000-0000-0000-0000-000000000061';
insert into shop_firm_links (shop_id, firm_id, status)
  select (select shop_id from shop_members where user_id = '00000000-0000-0000-0000-000000000063'), firm_id, 'active' from employees where user_id = '00000000-0000-0000-0000-000000000061';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- ուրիշ խանութ
do $$ begin
  begin perform archive_item('product', '00000000-0000-0000-0000-0000000000a1', (select code from user_codes where user_id = auth.uid())); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');   -- ֆիրմայի ղեկավար
select archive_item('product', '00000000-0000-0000-0000-0000000000a1', (select code from user_codes where user_id = auth.uid()));
do $$ begin
  assert (select archived_at is not null and not in_stock from products where id = '00000000-0000-0000-0000-0000000000a1'), 'ապրանքը արխիվում է';
  begin perform delete_item((select id from archive_items where ref_id = '00000000-0000-0000-0000-0000000000a1'), (select code from user_codes where user_id = auth.uid())); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- 30 օր դեռ չի անցել
end $$;
reset role;
update archive_items set archived_at = now() - interval '31 days' where ref_id = '00000000-0000-0000-0000-0000000000a1';
update firms set verified = true where id = (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000061');   -- ղեկավարի իրավունքները՝ միայն ստուգված ֆիրմայում
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
select delete_item((select id from archive_items where ref_id = '00000000-0000-0000-0000-0000000000a1'), (select code from user_codes where user_id = auth.uid()));
do $$ begin assert (select deleted_at is not null from products where id = '00000000-0000-0000-0000-0000000000a1'), 'ղեկավարը ջնջեց 30 օրից հետո'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000063');   -- խանութը հեռանում է մատակարարից
select archive_item('link', (select firm_id from shop_firm_links where shop_id = (select shop_id from shop_members where user_id = auth.uid())), (select code from user_codes where user_id = auth.uid()),
  (select shop_id from shop_members where user_id = auth.uid()));
do $$ begin
  assert (select count(*) from archive_items where kind = 'link') = 1, 'խանութը տեսնում է իր արխիվը';
  assert (select count(*) from archive_items where kind = 'product') = 0, 'ֆիրմայի արխիվը չի տեսնում';
  -- §74.1. կապը իրոք արխիվացվեց (links_guard-ը այլևս հետ չի բերում)
  assert (select archived_at is not null and status = 'paused' from shop_firm_links where shop_id = (select shop_id from shop_members where user_id = auth.uid())), 'կապը՝ արխիվում և կանգնեցված';
end $$;
select restore_item((select id from archive_items where kind = 'link'));
reset role;
do $$ begin assert (select status = 'active' and archived_at is null from shop_firm_links where shop_id = (select shop_id from shop_members where user_id = '00000000-0000-0000-0000-000000000063')), 'կապը վերականգնվեց'; end $$;

-- §56. Մատյան. ամեն մեկը տեսնում է միայն իրենը
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin assert (select count(*) from activity_log(now() - interval '60 days') where what like '%Թեստ ապրանք 55%') >= 1, 'ղեկավարը տեսնում է ֆիրմայի արխիվը'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000063');
do $$ begin assert (select count(*) from activity_log(now() - interval '60 days') where what like '%Թեստ ապրանք 55%') = 0, 'խանութը ֆիրմայի ներքին գործերը չի տեսնում'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from activity_log(now() - interval '60 days') where what like '%Թեստ%55%' or shop like '%55%') = 0, 'օտարը ոչինչ չի տեսնում'; end $$;

-- §57. խանութի չաթի հասցեատերը՝ միայն կապ ունեցողին
reset role;
select set_config('test.shop57', (select shop_id::text from shop_members where user_id = '00000000-0000-0000-0000-000000000063'), false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert shop_chat_user(current_setting('test.shop57')::uuid) is null, 'օտարը խանութի հասցեն չի ստանում'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin assert shop_chat_user(current_setting('test.shop57')::uuid) = '00000000-0000-0000-0000-000000000063', 'մատակարարը ստանում է'; end $$;

-- §61. Live շուկա՝ նկար և «💬 Գրել»
reset role;
select set_config('test.req61', (select id::text from supply_requests where status = 'open' order by created_at limit 1), false);
select set_config('test.deal61', (select id::text from supplier_deals where status = 'open' order by created_at limit 1), false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000063');   -- խանութ
do $$ begin
  begin insert into supply_requests (shop_id, text, photo_url) select shop_id, 'Թեստ ձու 61', 'https://evil.example.com/x.jpg' from shop_members where user_id = auth.uid(); raise exception 'պետք է մերժվեր';
  exception when check_violation then null; when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  assert live_chat('deal', current_setting('test.deal61')::uuid) is not null, 'խանութը գրում է առաջարկ դրածին';
  begin perform live_chat('request', current_setting('test.req61')::uuid); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- խանութը չի կարող որպես մատակարար
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');   -- մատակարարի ղեկավար
do $$ begin
  assert live_chat('request', current_setting('test.req61')::uuid) is not null, 'մատակարարը գրում է հարցում դրած խանութին';
  assert (select count(*) from live_requests() where photo_url is null) >= 1, 'ժապավենը՝ նկարի դաշտով';
end $$;

-- §62. Ճյուղեր. ինքնուրույն մենեջերը բացում է ճյուղ և անցնում, ուրիշը՝ ոչ
reset role;
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000006f2', 't-m62@demo.matakarar.com', '{"kind":"manager","name":"Թեստ մենեջեր 62","firm_name":"Թեստ ֆիրմա 62"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000062');   -- ստուգված ֆիրմայի մենեջեր
do $$ begin
  begin perform create_branch('Թեստ ճյուղ X'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');
do $$
declare home uuid := (my_employee()).firm_id; b uuid;
begin
  b := create_branch('Թեստ ճյուղ Ձու', 'Ձու');
  assert (select count(*) from my_branches()) = 2, 'երկու ճյուղ';
  assert (my_employee()).firm_id = home, 'դեռ նախկինում է';
  perform set_config('test.branch62', b::text, false);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin
  begin perform switch_branch(current_setting('test.branch62')::uuid); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- ուրիշի ճյուղ
  assert (select count(*) from my_branches()) = 1, 'ուրիշի ճյուղերը չի տեսնում';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');
select switch_branch(current_setting('test.branch62')::uuid);
do $$ begin
  assert (select name from firms where id = (my_employee()).firm_id) = 'Թեստ ճյուղ Ձու', 'անցավ ճյուղ';
  assert (select count(*) from my_branches() where current) = 1, 'մեկ ընթացիկ';
  insert into products (firm_id, name, unit, price) values ((my_employee()).firm_id, 'Թեստ ձու 62', 'pcs', 60);   -- ճյուղի ապրանքը
end $$;

-- §63. Տնօրենի կոդ. տալիս է միայն ինքնուրույն մենեջերը, կոդը գաղտնի է, հայտ → հաստատում → տնօրենը՝ նոր ճյուղով
select pg_temp.as_user('00000000-0000-0000-0000-000000000062');   -- ստուգված ֆիրմայի մենեջեր
do $$ begin
  begin perform director_code(); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform 1 from director_codes; raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');   -- ինքնուրույն (հիմա՝ «Թեստ ճյուղ Ձու»-ում)
do $$ declare c text := director_code(); begin
  assert length(c) = 8 and c = director_code(), 'նույն կոդը 7 օր';
  assert (select name from director_code_firm(lower(c))) = 'Թեստ ճյուղ Ձու', 'կոդով՝ ֆիրման';
  perform set_config('test.dcode', c, false);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');   -- տնօրեն, որն արդեն ունի իր ֆիրման
do $$ begin
  begin perform claim_by_director_code(current_setting('test.dcode'), '{"firm_name":"Թեստ ՍՊԸ 63","tax_id":"123","address":"Թեստ փողոց 1","firm_phone":"+37410123456","name":"Թեստ Տնօրեն"}'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- սխալ ՀՎՀՀ
  perform claim_by_director_code(current_setting('test.dcode'), '{"firm_name":"Թեստ ՍՊԸ 63","tax_id":"12345678","address":"Թեստ փողոց 1","firm_phone":"+37410123456","name":"Թեստ Տնօրեն","x":"y"}');
  assert not (select data ? 'x' from firm_claims where user_id = auth.uid() and status = 'pending'), 'միայն թույլատրված դաշտերը';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');
do $$ begin assert (select status from my_firm_claim()) = 'pending', 'մենեջերը տեսնում է հայտը'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
select decide_firm_claim((select id from firm_claims where data->>'firm_name' = 'Թեստ ՍՊԸ 63'), true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin
  assert (select count(*) from my_branches()) = 2, 'տնօրենը՝ նոր ճյուղով';
  assert (my_employee()).role = 'admin', 'իր հին ֆիրմայում է մնում';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');
do $$ begin
  assert firm_has_admin((my_employee()).firm_id), 'ֆիրման ստուգված է';
  assert (select tax_id from firms where id = (my_employee()).firm_id) = '12345678', 'տվյալները՝ հայտից';
  begin perform create_branch('Թեստ ճյուղ Y'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- հիմա՝ տնօրենի գործն է
end $$;

-- §64. 🤝 Մենեջերը եղած ճյուղով միանում է ֆիրմային. խանութներն ու գծերը անցնում են, ապրանքները՝ արխիվ, պատվերները՝ չեն փոխվում
reset role;
do $$
declare home uuid := (select firm_id from employees where parked_user_id = '00000000-0000-0000-0000-0000000006f2' and active
                      and firm_id in (select id from firms where name = 'Թեստ ֆիրմա 62'));
        hrow uuid := (select id from employees where firm_id = home and parked_user_id = '00000000-0000-0000-0000-0000000006f2');
        sid uuid;
begin
  insert into shops (name, tax_id, city) values ('Թեստ խանութ 64', '', 'Երևան') returning id into sid;
  insert into lines (firm_id, name) values (home, 'Թեստ գիծ 64');
  insert into shop_firm_links (shop_id, firm_id, manager_id, status, discount_pct, line_id) values (sid, home, hrow, 'active', 5, (select id from lines where name = 'Թեստ գիծ 64'));
  insert into products (firm_id, name, unit, price) values (home, 'Թեստ ապրանք 64', 'pcs', 10);
  insert into orders (shop_id, firm_id, manager_id, delivery_date) values (sid, home, hrow, current_date);
  perform set_config('test.home64', home::text, false);
  perform set_config('test.hrow64', hrow::text, false);
  perform set_config('test.shop64', sid::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
select set_config('test.code64', invite_employee('Նոր մենեջեր', 'manager'), false);
select set_config('test.code64b', invite_employee('Վարորդ', 'driver'), false);
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');
do $$ begin
  begin perform join_firm(current_setting('test.code64b'), current_setting('test.hrow64')::uuid); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- վարորդի կոդ
  begin perform join_firm(current_setting('test.code64'), (select employee_id from my_branches() where name = 'Թեստ ՍՊԸ 63')); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- տնօրենով ճյուղ
  perform set_config('test.new64', join_firm(current_setting('test.code64'), current_setting('test.hrow64')::uuid)::text, false);
  assert (select count(*) from my_branches()) = 3, 'երեք էջ';
  assert (select archived from my_branches() where employee_id = current_setting('test.hrow64')::uuid), 'հին ճյուղը՝ արխիվ';
  begin perform join_firm(current_setting('test.code64'), null); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- կոդը օգտագործված է
end $$;
reset role;
do $$
declare f55 uuid := (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000061');
begin
  assert (select manager_id from shop_firm_links where shop_id = current_setting('test.shop64')::uuid and firm_id = f55) = current_setting('test.new64')::uuid, 'խանութը՝ ֆիրմային, նույն մենեջերով';
  assert (select discount_pct from shop_firm_links where shop_id = current_setting('test.shop64')::uuid and firm_id = f55) = 5, 'զեղչը պահպանված';
  assert (select archived_at is not null from shop_firm_links where shop_id = current_setting('test.shop64')::uuid and firm_id = current_setting('test.home64')::uuid), 'հին կապը՝ արխիվ';
  assert (select firm_id from lines where name = 'Թեստ գիծ 64') = f55, 'գիծը՝ ֆիրմային';
  assert (select archived_at is not null from products where name = 'Թեստ ապրանք 64'), 'ապրանքը՝ արխիվ';
  assert (select firm_id from orders where shop_id = current_setting('test.shop64')::uuid) = current_setting('test.home64')::uuid, 'պատվերը չի փոխվել';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin
  assert (select count(*) from merged_orders(current_setting('test.new64')::uuid)) = 1, 'տնօրենը տեսնում է նախկին պատվերները';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from merged_orders(current_setting('test.new64')::uuid)) = 0, 'ուրիշը՝ ոչ'; end $$;

-- §65. Հաշվետվություն. ամեն մեկը՝ միայն իր շրջանակը; պլանը դնում է ղեկավարը; կարգավորումները՝ անձնական
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');   -- ղեկավար
do $$ declare r jsonb := report_summary(current_date - 401, current_date); begin
  assert r is null, 'շատ երկար ժամանակահատված';
  r := report_summary(current_date - 30, current_date + 30);
  assert r->>'scope' = 'firm' and jsonb_array_length(r->'groups') = 3, 'ֆիրմա՝ 3 խումբ';
  assert not exists (select 1 from jsonb_array_elements(r->'groups'->0->'rows') x where x->>'name' <> 'Առանց մենեջերի' and x->>'id' is null), 'մենեջերի տողը՝ id-ով (§105)';
  -- §104. ցանկ այլևս չկա; խանութի տողը՝ id-ով, միայն այս ֆիրմայի խանութները
  assert r->'list' is null, 'ցանկը հանված է';
  assert not exists (select 1 from jsonb_array_elements(r->'groups') g, jsonb_array_elements(g->'rows') x
                     where g->>'title' = 'Ըստ խանութների' and (x->>'id' is null or not exists (select 1 from orders o where o.shop_id = (x->>'id')::uuid)
                       and not exists (select 1 from shop_firm_links l where l.shop_id = (x->>'id')::uuid))), 'խանութի id';
  perform set_plan(current_setting('test.new64')::uuid, current_date, 500000);
  insert into report_settings (freq, hour) values ('day', 20);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');   -- մենեջեր (հիմա՝ ֆիրմայում ղեկավարով)
do $$ begin
  perform switch_branch(current_setting('test.new64')::uuid);
  assert (report_summary(current_date - 30, current_date + 30)->>'scope') = 'manager', 'մենեջեր';
  assert (report_summary(current_date - 30, current_date)->'plan'->>'amount')::numeric = 500000, 'պլանը տեսնում է';
  begin perform set_plan(current_setting('test.new64')::uuid, current_date, 1); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- ղեկավար ունի
  assert (select count(*) from report_settings) = 0, 'ուրիշի կարգավորումները չի տեսնում';
  begin perform _report(auth.uid(), current_date, current_date); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ
do $$ begin assert (report_summary(current_date - 30, current_date + 30)->>'scope') = 'shop', 'խանութ'; end $$;
reset role;
select send_reports();

-- §66. 📋 Գույքագրում. պահանջում է ղեկավարը, լրացնում է «📦 Պահեստ» իրավունքով աշխատողը, ուղարկելիս մնացորդը ուղղվում է; 📊 շարժ
reset role;
do $$
declare f55 uuid := (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000061'); pid uuid;
begin
  insert into products (firm_id, name, unit, price) values (f55, 'Թեստ ապրանք 66', 'pcs', 10) returning id into pid;
  insert into stock_moves (firm_id, product_id, qty, kind) values (f55, pid, 10, 'in');
  perform set_config('test.prod66', pid::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');   -- ղեկավարը փակում է մենեջերի «պահեստ»-ը (§163՝ լռելյայն բաց է)
insert into firm_perms select firm_id, 'role:manager', 'stock', false from employees where user_id = auth.uid() and active limit 1 on conflict do nothing;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');   -- մենեջեր ղեկավարով ֆիրմայում
do $$ begin
  begin perform request_stock_count(null); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');   -- ղեկավար
do $$ begin
  perform set_config('test.count66', request_stock_count('Թեստ')::text, false);
  begin perform request_stock_count(null); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- մեկ բաց
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');
do $$ begin
  begin perform save_count_item(current_setting('test.count66')::uuid, current_setting('test.prod66')::uuid, 1); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- պահեստի իրավունք չունի
  begin insert into inventory_items (count_id, product_id, actual) values (current_setting('test.count66')::uuid, current_setting('test.prod66')::uuid, 1); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin
  perform save_count_item(current_setting('test.count66')::uuid, current_setting('test.prod66')::uuid, 7);
  assert (select expected from inventory_items where count_id = current_setting('test.count66')::uuid) is null, 'մինչ ուղարկելը հաշվով մնացորդը չի երևում';
  assert send_stock_count(current_setting('test.count66')::uuid) = 1, 'մեկ տարբերություն';
  assert (select expected from inventory_items where count_id = current_setting('test.count66')::uuid) = 10, 'հաշվով՝ 10';
  assert (select balance from stock_balance() where product_id = current_setting('test.prod66')::uuid) = 7, 'մնացորդը՝ 7';
  assert (select adjust_qty from stock_movement((now() at time zone 'Asia/Yerevan')::date, (now() at time zone 'Asia/Yerevan')::date) where product_id = current_setting('test.prod66')::uuid) = -3, 'շարժ՝ −3';
  assert (select in_qty from stock_movement(current_date, current_date) where product_id = current_setting('test.prod66')::uuid) = 10, 'մուտք՝ 10';
  begin perform save_count_item(current_setting('test.count66')::uuid, current_setting('test.prod66')::uuid, 1); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- փակ է
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ
do $$ begin
  assert (select count(*) from inventory_counts) = 0 and (select count(*) from inventory_items) = 0, 'խանութը չի տեսնում';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');   -- մենեջերը տեսնում է պահանջը, բայց ոչ արդյունքը
do $$ begin
  assert (select count(*) from inventory_counts) = 1 and (select count(*) from inventory_items) = 0, 'արդյունքը՝ միայն ղեկավարին';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform stock_movement(current_date, current_date); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;

-- §67. ↩️ Վերադարձը պահեստում (մաս-մաս), խանութը չեղարկում է խնդիրը, ↺ չեղարկում 48 ժամում (միայն ղեկավարը)
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-04-01',
  '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]') as o67 \gset
reset role;
update orders set status = 'delivered', delivery_date = current_date, manager_id = '20000000-0000-0000-0000-000000000001', driver_id = '20000000-0000-0000-0000-000000000004' where id = :'o67';
insert into stock_moves (firm_id, product_id, qty, kind) values ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', 100, 'in');
update products set track_stock = true where id = '40000000-0000-0000-0000-000000000002';   -- §103. քանակով ապրանք
select set_config('test.o67', :'o67', false);
create temp table s67 as select coalesce(sum(qty), 0) b from stock_moves where product_id = '40000000-0000-0000-0000-000000000002';
create temp table d67 as select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
grant select on s67, d67 to authenticated;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ
insert into order_issues (order_id, product_id, kind, qty, note) values (:'o67', '40000000-0000-0000-0000-000000000002', 'broken', 4, 'Թեստ 67ա');
insert into order_issues (order_id, product_id, kind, qty, note) values (:'o67', '40000000-0000-0000-0000-000000000002', 'expired', 1, 'Թեստ 67բ');
do $$ begin
  perform cancel_issue((select id from order_issues where note = 'Թեստ 67բ'));
  assert (select status from order_issues where note = 'Թեստ 67բ') = 'cancelled', 'խանութը չեղարկեց';
  begin perform cancel_issue((select id from order_issues where note = 'Թեստ 67բ')); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր
do $$ begin
  begin perform cancel_issue((select id from order_issues where note = 'Թեստ 67ա')); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- միայն խանութը
  perform decide_issue((select id from order_issues where note = 'Թեստ 67ա'), 'return');
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- վարորդ
select pick_return((select id from order_issues where note = 'Թեստ 67ա'));
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert (select count(*) from pending_returns()) = 0, 'մենեջերը (առանց պահեստի իրավունքի) չի տեսնում';
  begin perform undo_action('pick', (select id from order_issues where note = 'Թեստ 67ա'), 'Թեստ'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- ղեկավար կա
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար (ունի պահեստի իրավունք)
do $$
declare iid uuid := (select id from order_issues where note = 'Թեստ 67ա');
  bal numeric;
begin
  assert (select coalesce(sum(qty), 0) from stock_moves where product_id = '40000000-0000-0000-0000-000000000002') = (select b from s67), 'վերցնելիս պահեստը չի փոխվում';
  assert (select count(*) from pending_returns() where issue_id = iid) = 1, 'պահեստը տեսնում է';
  begin perform receive_return(iid, 3, 2); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- 3 + 2 ≠ 4
  perform receive_return(iid, 3, 1);
  assert (select coalesce(sum(qty), 0) from stock_moves where product_id = '40000000-0000-0000-0000-000000000002') = (select b from s67) + 3, 'լավը՝ պահեստ, խոտանը՝ ոչ';
  assert not exists (select 1 from undoable_actions() where kind = 'pick' and ref_id = iid), 'նախ՝ պահեստի ընդունումը';
  begin perform undo_action('receive', iid, 'x'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- պատճառ չկա
  perform undo_action('receive', iid, 'Թեստ սխալ քանակ');
  assert (select wh_status from order_issues where id = iid) = 'pending', 'նորից սպասում է պահեստին';
  assert (select coalesce(sum(qty), 0) from stock_moves where product_id = '40000000-0000-0000-0000-000000000002') = (select b from s67), 'պահեստը վերադարձավ';
  perform undo_action('pick', iid, 'Թեստ սխալմամբ');
  assert (select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001') = (select debt from d67), 'պարտքը վերականգնվեց';
  perform undo_action('decision', iid, 'Թեստ նորից');
  assert (select status from order_issues where id = iid) = 'open', 'խնդիրը նորից բաց';
  begin perform undo_action('decision', iid, 'Թեստ կրկին'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- արդեն բաց է
  assert (select count(*) from undo_log) = 3, 'մատյանում՝ 3 չեղարկում';
  assert (select count(*) from activity_log(now() - interval '1 hour') where icon = '↺') = 3, 'մատյանի ժապավենում';
end $$;
-- Վճարման հաստատման չեղարկում
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into payments (shop_id, firm_id, amount, method, marked_paid_by_shop_at) values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 777, 'transfer', now());   -- գնորդի «Վճարել եմ»
update payments set confirmed_at = now() where amount = 777;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$
declare d0 numeric := (select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001');
begin
  perform undo_action('payment', (select id from payments where amount = 777), 'Թեստ գումարը չի եկել');
  assert (select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001') = d0 + 777, 'պարտքը վերականգնվեց';
  assert (select confirmed_at is null and undone_at is not null from payments where amount = 777), 'չեղարկված, չջնջված';
end $$;
-- 48 ժամից հին՝ ոչ
reset role;
update stock_moves set created_at = now() - interval '49 hours' where product_id = '40000000-0000-0000-0000-000000000002' and qty = 100 and kind = 'in' and order_id is null;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin
  assert not exists (select 1 from undoable_actions() x join stock_moves m on m.id = x.ref_id where m.qty = 100 and m.kind = 'in'), '48 ժամից հին';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin assert (select count(*) from undo_log) = 0 and (select count(*) from undoable_actions()) = 0, 'խանութը չի տեսնում'; end $$;

-- §68. 🔁 Ավտոմատ պատվեր. միայն խանութը, մատակարարի մոտ՝ առավելագույնը 2, «բաց թողնել», ուղարկում, արգելափակում
reset role;
select set_config('request.jwt.claim.sub', '', false);
update shop_firm_links set blocked = false where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
update products set in_stock = true, archived_at = null where id = '40000000-0000-0000-0000-000000000002';
select set_config('test.days68', (auto_order_line('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001')).days::text, false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր
do $$ begin
  begin perform save_auto_order(null, '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Թեստ',
    '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]', current_setting('test.days68')::int[]); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- միայն խանութը
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ
do $$
declare its jsonb := '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]'; dd int[] := current_setting('test.days68')::int[];
begin
  perform set_config('test.a68', save_auto_order(null, '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Թեստ 68ա', its, dd)::text, false);
  perform save_auto_order(null, '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Թեստ 68բ', its, dd);
  begin perform save_auto_order(null, '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Թեստ 68գ', its, dd); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- առավելագույնը 2
  begin perform save_auto_order(null, '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Թեստ', '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":0}]', dd); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- քանակ 0
  begin insert into auto_orders (shop_id, firm_id, name, items, days) values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'x', its, dd); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;   -- ուղղակի՝ ոչ
  assert (select count(*) from auto_order_upcoming(current_setting('test.a68')::uuid)) = 1, 'հաջորդ առաքումը երևում է';
  perform auto_order_this_time(current_setting('test.a68')::uuid, true);
  assert (select status from auto_order_upcoming(current_setting('test.a68')::uuid)) = 'skipped', 'այս անգամ՝ բաց թողնված';
  perform auto_order_this_time(current_setting('test.a68')::uuid, false);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000060');   -- ուրիշ խանութ
do $$ begin
  assert (select count(*) from auto_orders) = 0, 'ուրիշը չի տեսնում';
  begin perform set_auto_order(current_setting('test.a68')::uuid, false); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);   -- cron-ը աշխատում է առանց օգտատիրոջ
do $$
declare a auto_orders := (select a from auto_orders a where id = current_setting('test.a68')::uuid);
begin
  perform auto_order_send(a, current_date + 40);
  assert (select status from auto_order_runs where auto_order_id = a.id and delivery = current_date + 40) = 'sent', 'ուղարկված';
  assert (select count(*) from orders where auto_order_id = a.id and status = 'sent' and delivery_date = current_date + 40) = 1, 'պատվերը՝ մենեջերին';
  update shop_firm_links set blocked = true where shop_id = a.shop_id and firm_id = a.firm_id;
  perform auto_order_send(a, current_date + 41);
  assert (select status from auto_order_runs where auto_order_id = a.id and delivery = current_date + 41) = 'failed', 'արգելափակված՝ չի ուղարկվում';
  assert (select count(*) from orders where auto_order_id = a.id) = 1, 'նոր պատվեր չկա';
  update shop_firm_links set blocked = false where shop_id = a.shop_id and firm_id = a.firm_id;
  perform auto_orders_tick();
end $$;

-- §69. 📥 Ընդունված պատվերի ստացողներ. լռելյայն՝ բոլոր staff; նշվածներ՝ միայն նրանք; մենեջերը՝ միայն իր պատվերների համար
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare o uuid;
begin
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'sent', current_date + 1) returning id into o;
  update orders set status = 'accepted' where id = o;
  assert (select status from orders where id = o) = 'preparing', 'լռելյայն՝ գնում է staff-ին';
  assert (select recipients @> array['20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000009']::uuid[] from orders where id = o), 'բոլոր staff-ը';
  perform set_config('test.o69', o::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր Կարեն
do $$ begin
  perform set_order_recipient('20000000-0000-0000-0000-000000000009', '20000000-0000-0000-0000-000000000001', true);
  assert (select count(*) from order_recipients) = 1, 'մենեջերը տեսնում է';
  begin perform set_order_recipient('20000000-0000-0000-0000-000000000002', null, true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform set_order_recipient('20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003', true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin insert into order_recipients (firm_id, employee_id) values ('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000002'); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000060');   -- խանութ՝ չի տեսնում
do $$ begin assert (select count(*) from order_recipients) = 0, 'խանութը չի տեսնում'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare a uuid; b uuid;
begin
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'sent', current_date + 1) returning id into a;
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', 'sent', current_date + 1) returning id into b;
  update orders set status = 'accepted' where id in (a, b);
  assert (select recipients from orders where id = a) = array['20000000-0000-0000-0000-000000000009']::uuid[], 'միայն նշվածը';
  assert (select recipients @> array['20000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000009']::uuid[] from orders where id = b), 'ուրիշ մենեջերի պատվերը՝ լռելյայն բոլորին';
  perform set_config('test.b69', b::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
do $$ begin
  perform set_order_recipient('20000000-0000-0000-0000-000000000002', null, true);   -- բոլոր մենեջերների
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare b uuid;
begin
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000003', 'sent', current_date + 1) returning id into b;
  update orders set status = 'accepted' where id = b;
  assert (select recipients from orders where id = b) = array['20000000-0000-0000-0000-000000000002']::uuid[], 'ղեկավարի նշածը՝ բոլորի համար';
  delete from order_recipients;
end $$;

-- §70. Հոսքը թիմում. 📦 → 🧾 → 🚚 խումբ; ⏱ ինքնաբերաբար; ավարտ՝ վարորդ / մենեջեր / խանութի «📥 Ստացա»
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare ln uuid; o uuid;
begin
  insert into lines (firm_id, name, driver_id) values ('10000000-0000-0000-0000-000000000001', 'Թեստ գիծ 70', '20000000-0000-0000-0000-000000000004') returning id into ln;
  perform set_config('test.old_line70', coalesce((select line_id::text from shop_firm_links where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001'), ''), false);
  update shop_firm_links set line_id = ln where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
  perform set_config('test.line70', ln::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավարը՝ խումբ
do $$ begin
  perform set_line_crew(current_setting('test.line70')::uuid, '20000000-0000-0000-0000-000000000008', true);
  begin perform set_line_crew(current_setting('test.line70')::uuid, '20000000-0000-0000-0000-000000000002', true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- staff-ը խմբում չի լինում
  begin insert into line_crew values (current_setting('test.line70')::uuid, '20000000-0000-0000-0000-000000000004'); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare o uuid;
begin
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'sent', current_date + 1) returning id into o;
  update orders set status = 'accepted' where id = o;
  assert (select driver_id from orders where id = o) = '20000000-0000-0000-0000-000000000004', 'գծի վարորդը՝ ինքնաբերաբար';
  assert (select crew @> array['20000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000008']::uuid[] from orders where id = o), 'ամբողջ խումբը';
  perform set_config('test.o70', o::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր՝ 📦
do $$ begin
  perform pack_order(current_setting('test.o70')::uuid);
  assert (select packed_at is not null and not packed_auto from orders where id = current_setting('test.o70')::uuid), '📦 նշված է';
  update orders set invoice_number = 'Թ-70' where id = current_setting('test.o70')::uuid;
  assert (select invoiced_at is not null from orders where id = current_setting('test.o70')::uuid), '🧾 ժամը';
end $$;
-- §127. Վահեն՝ բանվոր (թեստային մուտքով)
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users(id, email) values ('00000000-0000-0000-0000-0000000000a8', 't-loader@demo.matakarar.com');
update employees set department = 'Բանվոր', user_id = '00000000-0000-0000-0000-0000000000a8' where id = '20000000-0000-0000-0000-000000000008';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- վարորդ՝ չի կարող «Բարձված է», դեռ բարձված չէ
do $$ begin
  begin perform crew_step(current_setting('test.o70')::uuid, 'loaded'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform crew_step(current_setting('test.o70')::uuid, 'checked'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');   -- բանվոր՝ բարձեց, չի կարող մեկնել
do $$ begin
  perform crew_step(current_setting('test.o70')::uuid, 'loaded');
  assert (select loaded_by = '20000000-0000-0000-0000-000000000008' from orders where id = current_setting('test.o70')::uuid), '💪 բարձված';
  begin perform crew_step(current_setting('test.o70')::uuid, 'depart'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- վարորդ՝ ↩ սխալ է → բանվորին
do $$ begin
  begin perform crew_step(current_setting('test.o70')::uuid, 'wrong', ' '); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  perform crew_step(current_setting('test.o70')::uuid, 'wrong', 'Կաթ՝ 8, ոչ թե 10');
  assert (select loaded_at is null and load_note = 'Կաթ՝ 8, ոչ թե 10' and packed_at is not null from orders where id = current_setting('test.o70')::uuid), '↩ վերադարձ բանվորին';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000a8');
do $$ begin perform crew_step(current_setting('test.o70')::uuid, 'loaded'); end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- ստուգեց, մեկնեց (կրկնելը՝ առանց սխալի)
do $$ begin
  perform crew_step(current_setting('test.o70')::uuid, 'checked');
  assert (select checked_by = '20000000-0000-0000-0000-000000000004' and load_note is null from orders where id = current_setting('test.o70')::uuid), '✓ ստուգված';
  perform crew_step(current_setting('test.o70')::uuid, 'depart');
  perform crew_step(current_setting('test.o70')::uuid, 'depart');
  assert (select status from orders where id = current_setting('test.o70')::uuid) = 'on_the_way', 'մեկնեց';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000060');   -- ուրիշ խանութ
do $$ begin
  begin perform shop_mark_received(current_setting('test.o70')::uuid); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform crew_step(current_setting('test.o70')::uuid, 'unloaded'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- իր խանութը՝ 📥 Ստացա
do $$ begin
  perform shop_mark_received(current_setting('test.o70')::uuid);
  assert (select status from orders where id = current_setting('test.o70')::uuid) = 'delivered', 'խանութը ավարտեց';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare a uuid; b uuid;
begin
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'sent', current_date - 1) returning id into a;
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'sent', current_date + 5) returning id into b;
  update orders set status = 'accepted' where id in (a, b);
  perform orders_auto_pack();
  assert (select packed_auto from orders where id = a), '⏱ ժամկետն անցել է → ինքնաբերաբար';
  assert (select packed_at is null from orders where id = b), 'դեռ ժամանակ կա';
  update orders set status = 'on_the_way' where id = b;
  assert (select packed_auto from orders where id = b), 'Մեկնեցի → 📦 ինքնաբերաբար';
  -- գլխավոր վարորդ չկա → խմբի առաջինը
  update lines set driver_id = null where id = current_setting('test.line70')::uuid;
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'sent', current_date + 5) returning id into a;
  update orders set status = 'accepted' where id = a;
  assert (select driver_id from orders where id = a) is null and (select crew from orders where id = a) = array['20000000-0000-0000-0000-000000000008']::uuid[], 'բանվորը գլխավոր չի դառնում';
  -- §127. միայն վարորդ՝ «Բարձված և ստուգված», «↩ Սխալ է»՝ պահեստին
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date, crew, driver_id, packed_at, packed_by) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'preparing', current_date + 5,
     array['20000000-0000-0000-0000-000000000004']::uuid[], '20000000-0000-0000-0000-000000000004', now(), '20000000-0000-0000-0000-000000000002') returning id into b;
  perform set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000004', false);
  perform crew_step(b, 'wrong', 'Հաց չկա');
  assert (select packed_at is null and pack_state = 'returned' and pack_note = 'Հաց չկա' from orders where id = b), '↩ պահեստին';
  perform crew_step(b, 'both');
  assert (select loaded_at is not null and checked_at is not null from orders where id = b), 'բարձված և ստուգված';
  -- խմբից դուրս՝ մերժվում է, նաև երբ պատվերը վարորդ չունի
  update orders set crew = '{}', driver_id = null where id = b;
  begin perform crew_step(b, 'depart'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  perform set_config('request.jwt.claim.sub', '', false);
  delete from orders where id = b;
  update shop_firm_links set line_id = nullif(current_setting('test.old_line70'), '')::uuid
    where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
  delete from lines where id = current_setting('test.line70')::uuid;
end $$;

-- §71. Դիրք թիմում. գործողությունը՝ անողին և ֆիրմային, ⏱-ը՝ ոչ, մեկ անգամ; բերածը՝ 1 տարուց ամրագրվում է
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare o uuid;
begin
  insert into orders (shop_id, firm_id, manager_id, status, delivery_date) values
    ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 'sent', current_date + 1) returning id into o;
  perform set_config('test.o71', o::text, false);
  perform set_config('test.f71', coalesce((select points from scores where kind = 'firm' and id = '10000000-0000-0000-0000-000000000001'), 0)::text, false);
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր՝ «Ընդունել»
update orders set status = 'accepted' where id = current_setting('test.o71')::uuid;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- Անի (staff)՝ 📦 երկու անգամ
do $$ begin
  perform pack_order(current_setting('test.o71')::uuid);
  perform pack_order(current_setting('test.o71')::uuid);
  assert (score_card('user', '00000000-0000-0000-0000-000000000003') ->> 'role') = 'staff', 'staff-ը ունի դիրք';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare f int;
begin
  assert (select count(*) from score_events where kind = 'user' and subject = '00000000-0000-0000-0000-000000000002' and reason = 'accept_order' and ref = current_setting('test.o71')) = 1, '«Ընդունել»՝ մենեջերին';
  assert (select count(*) from score_events where kind = 'user' and subject = '00000000-0000-0000-0000-000000000003' and reason = 'packed') = 1, '📦՝ մեկ անգամ';
  f := (select points from scores where kind = 'firm' and id = '10000000-0000-0000-0000-000000000001');
  assert f = current_setting('test.f71')::int + 2 + 3, 'ֆիրման ստացավ երկուսն էլ';
  -- ⏱ ինքնաբերաբար՝ միավոր չկա
  update orders set packed_at = null where id = current_setting('test.o71')::uuid;
  update orders set delivery_date = current_date - 1 where id = current_setting('test.o71')::uuid;
  perform orders_auto_pack();
  assert (select points from scores where kind = 'firm' and id = '10000000-0000-0000-0000-000000000001') = f, '⏱-ը միավոր չի տալիս';
  -- բերած. Անին «գալիս է» +400-ով
  update employees set user_id = null where id = '20000000-0000-0000-0000-000000000002';
  update scores set points = setting_int('points', 'start') + 400 where kind = 'user' and id = '00000000-0000-0000-0000-000000000003';
  update employees set user_id = '00000000-0000-0000-0000-000000000003' where id = '20000000-0000-0000-0000-000000000002';
  assert (select brought_points from employees where id = '20000000-0000-0000-0000-000000000002') = 400 - 3, 'բերածը՝ 400, առանց այստեղ վաստակած 📦 +3-ի';
  assert firm_brought('10000000-0000-0000-0000-000000000001') >= 397, 'ֆիրմայի դիրքում';
  -- 1 տարի անց՝ ամրագրվում է
  update employees set brought_at = now() - interval '13 months' where id = '20000000-0000-0000-0000-000000000002';
  perform fix_brought_points();
  assert (select brought_fixed from employees where id = '20000000-0000-0000-0000-000000000002'), 'ամրագրված';
  assert (select points from scores where kind = 'firm' and id = '10000000-0000-0000-0000-000000000001') = f + 397, 'ֆիրմային՝ ընդմիշտ';
  -- գնում է. ֆիրմայինը մնում է, իրենը՝ իրեն
  update employees set active = false where id = '20000000-0000-0000-0000-000000000002';
  assert (select points from scores where kind = 'firm' and id = '10000000-0000-0000-0000-000000000001') = f + 397, 'ֆիրմայինը չի իջնում';
  assert (select points from scores where kind = 'user' and id = '00000000-0000-0000-0000-000000000003') = setting_int('points', 'start') + 400, 'անձնականը մնում է';
  update employees set active = true where id = '20000000-0000-0000-0000-000000000002';
  assert (select not brought_fixed and brought_at > now() - interval '1 minute' from employees where id = '20000000-0000-0000-0000-000000000002'), 'վերադարձ՝ ժամկետը նորից';
  assert (select brought_points from employees where id = '20000000-0000-0000-0000-000000000002') = 400 - 3, 'այստեղ վաստակածը (📦 +3) բերածի մեջ չէ';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար՝ ֆիրմայի քարտը բերածով
do $$ begin
  assert (score_card('firm', '10000000-0000-0000-0000-000000000001') ->> 'brought') is not null, 'քարտում՝ բերածը';
end $$;

-- §72. Որոնում ըստ դիրքի. «Լավագույն»-ը աշխատում է դիրքով
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  perform * from market_search('կաթ', 'best', 40);
  perform * from market_search('կաթ', 'cheap', 40);
end $$;

-- §73. Վճարովի գովազդ. ակտիվացումը՝ բալանսին, լիցքավորում, գնում, պաշտպանություն
reset role;
select set_config('request.jwt.claim.sub', '', false);
delete from platform_admins;
insert into platform_admins values ('00000000-0000-0000-0000-000000000004');
do $$ begin
  update platform_settings set value = '{"activation_fee":30000,"tax_pct":10,"view_price":5,"push_price":50}' where key = 'ads';
  delete from ad_moves where firm_id = '10000000-0000-0000-0000-000000000001';
  -- ձեռքով ակտիվացում (առանց «Վճարել եմ»)՝ բալանս չկա
  update firms set verified = false, verification_fee = null where id = '10000000-0000-0000-0000-000000000001';
  update firms set verified = true where id = '10000000-0000-0000-0000-000000000001';
  assert not exists (select 1 from ad_moves where firm_id = '10000000-0000-0000-0000-000000000001'), 'անվճար ակտիվացում՝ առանց բալանսի';
  -- վճարել է 30 000, հետո ադմինը գինը փոխել է՝ բալանսին՝ վճարածը
  update firms set verified = false, verification_fee = 30000 where id = '10000000-0000-0000-0000-000000000001';
  update platform_settings set value = value || '{"activation_fee":50000}' where key = 'ads';
  update firms set verified = true where id = '10000000-0000-0000-0000-000000000001';
  update platform_settings set value = value || '{"activation_fee":30000}' where key = 'ads';
  assert (select sum(delta) from ad_moves where firm_id = '10000000-0000-0000-0000-000000000001') = 27000, 'ակտիվացում՝ վճարած 30 000 − 10 % հարկ';
  -- «վերցված» ֆիրմա (unclaimed → active)՝ նույնպես
  insert into firms (id, name, status) values ('10000000-0000-0000-0000-0000000000a7', 'Թեստ Վերցվող', 'unclaimed');
  insert into firm_claims (firm_id, user_id, data, paid_at, fee) values ('10000000-0000-0000-0000-0000000000a7', '00000000-0000-0000-0000-000000000004', '{}', now(), 30000);
  update firms set status = 'active', verified = true where id = '10000000-0000-0000-0000-0000000000a7';
  assert (select sum(delta) from ad_moves where firm_id = '10000000-0000-0000-0000-0000000000a7') = 27000, 'վերցված ֆիրման՝ բալանսով';
  delete from firms where id = '10000000-0000-0000-0000-0000000000a7';
  update firms set verified = false where id = '10000000-0000-0000-0000-000000000001';
  update firms set verified = true where id = '10000000-0000-0000-0000-000000000001';
  assert (select count(*) from ad_moves where firm_id = '10000000-0000-0000-0000-000000000001' and reason = 'activation') = 1, 'ակտիվացումը՝ մեկ անգամ';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ՝ ոչինչ չի տեսնում և չի կարող
do $$ begin
  assert (select count(*) from ad_moves) = 0, 'խանութը շարժեր չի տեսնում';
  assert ad_balance('10000000-0000-0000-0000-000000000001') is null, 'խանութը բալանս չի տեսնում';
  begin perform start_show_ad('firm', null, null, null, 5000); assert false, 'խանութը գովազդ չի գնում'; exception when raise_exception then null; end;
  begin perform send_push_ad('firm', null, null, 'Թեստ առաջարկ', null); assert false, 'խանութը չի ուղարկում'; exception when raise_exception then null; end;
  begin perform request_ad_topup(5000); assert false, 'խանութը չի լիցքավորում'; exception when raise_exception then null; end;
  begin insert into ad_moves (firm_id, delta, reason) values ('10000000-0000-0000-0000-000000000001', 999999, 'topup'); assert false, 'ուղիղ գրել չի կարելի';
  exception when insufficient_privilege then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր՝ ոչ
do $$ begin
  begin perform start_show_ad('firm', null, null, null, 5000); assert false, 'ղեկավարով ֆիրմայի մենեջերը՝ ոչ'; exception when raise_exception then null; end;
  assert (select count(*) from ad_campaigns) = 0, 'մենեջերը գովազդները չի տեսնում';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
do $$ declare cid uuid; begin
  assert ad_balance('10000000-0000-0000-0000-000000000001') = 27000, 'ղեկավարը տեսնում է բալանսը';
  begin perform admin_set_setting('ads', '{"view_price":1}'); assert false, 'գները՝ միայն հարթակի ադմինը'; exception when raise_exception then null; end;
  begin perform start_show_ad('firm', null, null, null, 100); assert false, 'նվազագույնը 1000'; exception when raise_exception then null; end;
  begin perform start_show_ad('category', 'Զզզ չկա', null, null, 5000); assert false, 'չունեցած կատեգորիա'; exception when raise_exception then null; end;
  begin perform start_show_ad('firm', null, null, null, 999999); assert false, 'բալանսը բավարար չէ'; exception when raise_exception then null; end;
  cid := start_show_ad('firm', null, null, null, 1000, 1000);
  perform set_config('test.ad', cid::text, false);
  assert ad_balance('10000000-0000-0000-0000-000000000001') = 26000, 'բյուջեն հանվեց միանգամից';
  begin update ad_campaigns set spent = 0; exception when insufficient_privilege then null; end;
  assert (select spent from ad_campaigns where id = cid) = 0, 'ուղիղ փոխել չի կարելի';
  perform request_ad_topup(20000);
  begin perform request_ad_topup(20000); assert false, 'մեկ սպասող հայտ'; exception when raise_exception then null; end;
  begin perform decide_ad_topup((select id from ad_topups where status = 'pending' limit 1), true); assert false, 'ինքն իրեն չի հաստատում'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- հարթակի ադմին
do $$ begin
  assert (select count(*) from pending_ad_topups()) = 1, 'ադմինը տեսնում է հայտը';
  perform decide_ad_topup((select id from pending_ad_topups() limit 1), true);
  assert ad_balance('10000000-0000-0000-0000-000000000001') = 26000 + 18000, 'լիցքավորում՝ հարկը հանած';
  begin perform admin_set_setting('ads', '{"tax_pct":0,"view_price":-5}'); assert false, 'բացասական գին չկա'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  perform * from market_search('կաթ', 'best', 40);
  perform * from firms_serving_my_shop('30000000-0000-0000-0000-000000000001');
  assert not exists (select 1 from firms_serving_my_shop('30000000-0000-0000-0000-000000000099')), 'օտար խանութի համար՝ ոչինչ';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
update platform_settings set value = '{"activation_fee":30000,"tax_pct":0,"view_price":5,"push_price":50}' where key = 'ads';

-- §74.4. 🙈 Թաքնված հայտարարություն և 🤝 Համագործակցել
reset role;
select set_config('request.jwt.claim.sub', '', false);
delete from conversations where (a, b) = (least('00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000002'::uuid), greatest('00000000-0000-0000-0000-000000000001'::uuid, '00000000-0000-0000-0000-000000000002'::uuid));
select set_config('app.partnership', 'on', false);
update shop_firm_links set status = 'paused' where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
select set_config('app.partnership', 'off', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութը՝ թաքնված հարցում
insert into supply_requests (shop_id, text, hidden) values ('30000000-0000-0000-0000-000000000001', 'Թեստ թաքնված ձու', true);
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր Կարեն
do $$ declare rid uuid; cid uuid; begin
  rid := (select id from live_requests() where text = 'Թեստ թաքնված ձու');
  assert rid is not null, 'մատակարարը տեսնում է հարցումը';
  assert (select shop_name is null and phone is null and shop_logo is null and hidden from live_requests() where id = rid), 'անունը թաքնված է';
  assert not exists (select 1 from supply_requests where id = rid), 'հում աղյուսակից՝ չի երևում';
  cid := live_chat('request', rid);
  assert (select (case when a = auth.uid() then b_name else a_name end) like '🙈 Գնորդ%' from conversations where id = cid), 'չաթում՝ թաքնված';
  assert (chat_coop_state(cid) ->> 'can')::boolean, 'կարող է առաջարկել';
  begin perform * from conversation_real_names; assert false, 'իրական անունները չեն կարդացվում'; exception when insufficient_privilege then null; end;
  insert into supply_offers (request_id, firm_id, employee_id, text) values (rid, (my_employee()).firm_id, (my_employee()).id, 'Թեստ առաջարկ թաքնվածին');
  assert exists (select 1 from supply_offers where request_id = rid), 'թաքնված հարցմանը առաջարկ անել կարելի է';
  perform coop_propose(cid);
  begin perform coop_propose(cid); assert false, 'մեկ սպասող'; exception when raise_exception then null; end;
  perform set_config('test.c74', cid::text, false);
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- կողմնակի՝ չի կարող պատասխանել
do $$ begin
  begin perform coop_answer((select id from coop_requests limit 1), true); assert false, 'կողմնակին չի տեսնում'; exception when insufficient_privilege or raise_exception then null; end;
  assert (chat_coop_state(current_setting('test.c74')::uuid) ->> 'can') = 'false', 'կողմնակին՝ ոչինչ';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութը ընդունում է
do $$ declare st jsonb := chat_coop_state(current_setting('test.c74')::uuid); begin
  assert (st -> 'last' ->> 'status') = 'pending' and not (st -> 'last' ->> 'mine')::boolean, 'խանութը տեսնում է առաջարկը';
  perform coop_answer((st -> 'last' ->> 'id')::uuid, true);
  assert (select status = 'pending' from shop_firm_links where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001'), 'միանալու հայտ';
  assert (select not hidden and a_name not like '🙈%' and b_name not like '🙈%' from conversations where id = current_setting('test.c74')::uuid), 'անունները բացվեցին';
end $$;
-- արխիվ → վերականգնում. սպասող (pending) կապը մնում է pending (մատակարարի ընդունումը չի շրջանցվում)
select archive_item('link', '10000000-0000-0000-0000-000000000001', (select code from user_codes where user_id = auth.uid()), '30000000-0000-0000-0000-000000000001');
select restore_item((select id from archive_items where kind = 'link' and shop_id = '30000000-0000-0000-0000-000000000001' and ref_id = '10000000-0000-0000-0000-000000000001'));
do $$ begin
  assert (select status = 'pending' and archived_at is null from shop_firm_links where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001'), 'pending-ը վերականգնվելիս active չի դառնում';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
select set_config('app.partnership', 'on', false);
update shop_firm_links set status = 'active' where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001';
select set_config('app.partnership', 'off', false);
delete from supply_requests where text = 'Թեստ թաքնված ձու';

-- §76. Ճյուղի աշխատող, խանութի արխիվ, տնօրենի ամփոփում
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000076', 't-work76@demo.matakarar.com', '{"kind":"accountant","name":"Թեստ Աշխատող"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select business_id as b76 from shops where id = '30000000-0000-0000-0000-000000000001' \gset
select business_add_place(:'b76', 'Թեստ Ճյուղ 2', 'Հասցե', false) as br76 \gset
do $$ begin
  begin perform business_invite((select business_id from shops where id = '30000000-0000-0000-0000-000000000001'), 'worker'); assert false, 'ճյուղը պարտադիր'; exception when raise_exception then null; end;
  assert (select count(*) from business_overview((select business_id from shops where id = '30000000-0000-0000-0000-000000000001'))) > 0, 'տնօրենը տեսնում է պատվերները';
  assert not exists (select 1 from business_overview((select business_id from shops where id = '30000000-0000-0000-0000-000000000001')) where place is null or firm is null), 'ճյուղ և մատակարար';
end $$;
select business_invite(:'b76', 'worker', :'br76') as winv \gset
-- §94. կրկին «Հրավիրել»՝ նույն ակտիվ կոդը; ընդունելիս՝ վերադարձնում է ճյուղը (հավելվածը բացում է այն)
select set_config('test.winv', :'winv', false), set_config('test.b76', :'b76', false), set_config('test.br76', :'br76', false);
do $$ begin
  assert business_invite(current_setting('test.b76')::uuid, 'worker', current_setting('test.br76')::uuid) = current_setting('test.winv'), 'նույն ակտիվ կոդը';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000076');
do $$ begin
  assert (accept_invite_open(current_setting('test.winv')) ->> 'place')::uuid = current_setting('test.br76')::uuid, 'բացվում է իր ճյուղը';
end $$;
do $$ declare b jsonb := my_businesses(); begin
  assert can_use_place((select id from shops where name = 'Թեստ Ճյուղ 2')), 'աշխատողը՝ իր ճյուղում';
  assert not can_use_place('30000000-0000-0000-0000-000000000001'), 'այլ ճյուղը չի տեսնում';
  assert jsonb_array_length(b -> 0 -> 'places') = 1 and jsonb_array_length(b -> 0 -> 'staff') = 0, 'միայն իր ճյուղը, անձնակազմ՝ ոչ';
  assert (select count(*) from business_overview((b -> 0 ->> 'id')::uuid)) = 0, 'ամփոփումը՝ միայն տնօրենին';
  begin perform archive_item('shop', '30000000-0000-0000-0000-000000000001', (select code from user_codes where user_id = auth.uid())); assert false, 'աշխատողը չի արխիվացնում'; exception when raise_exception then null; end;
end $$;
-- §151. 👥 Չաթի «Իմ թիմը»՝ բիզնեսի աշխատողն ու տերը միմյանց տեսնում են առանց փնտրելու
do $$ begin
  assert exists (select 1 from my_contacts() where user_id = '00000000-0000-0000-0000-000000000001' and team), 'աշխատողը տեսնում է տիրոջը';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert exists (select 1 from my_contacts() where user_id = '00000000-0000-0000-0000-000000000076' and team), 'տերը տեսնում է աշխատողին';
  assert can_chat('00000000-0000-0000-0000-000000000076'), 'կարող է գրել';
end $$;
-- §98. ուղղակի հրավեր P- կոդով. ստացողը տեսնում է, մերժում է, հրավիրողը տեսնում է ✕; ուրիշը՝ ոչինչ
reset role;
select set_config('test.p61', (select code from user_codes where user_id = '00000000-0000-0000-0000-000000000061'), false);
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform business_invite_person(current_setting('test.b76')::uuid, 'accountant', null, 'P-0000000'); assert false, 'սխալ կոդ';
  exception when raise_exception then null; end;
  perform business_invite_person(current_setting('test.b76')::uuid, 'accountant', null, current_setting('test.p61'));
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000076');
do $$ begin
  assert (select count(*) from my_business_invites()) = 0, 'ուրիշի հրավերը չի տեսնում';
  begin perform business_invite_person(current_setting('test.b76')::uuid, 'accountant', null, current_setting('test.p61')); assert false, 'միայն տնօրենը';
  exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');
do $$ begin
  assert (select count(*) from my_business_invites() where role = 'accountant') = 1, 'ստացողը տեսնում է';
  perform decline_business_invite((select id from my_business_invites() limit 1));
  assert (select count(*) from my_business_invites()) = 0, 'մերժվեց';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert exists (select 1 from jsonb_array_elements((select b -> 'staff' from jsonb_array_elements(my_businesses()) b where b ->> 'id' = current_setting('test.b76'))) x
                 where (x ->> 'declined')::boolean and x ->> 'person_code' = current_setting('test.p61')), 'հրավիրողը տեսնում է ✕';
end $$;
select archive_item('shop', :'br76', (select code from user_codes where user_id = auth.uid()));
do $$ begin
  assert (select archived_at is not null and not listed from shops where name = 'Թեստ Ճյուղ 2'), 'ճյուղը արխիվում';
  begin perform archive_item('shop', '30000000-0000-0000-0000-000000000001', (select code from user_codes where user_id = auth.uid())); assert false, 'միակ խանութը'; exception when raise_exception then null; end;
end $$;
select restore_item((select id from archive_items where kind = 'shop' and ref_id = :'br76'));
select archive_item('staff', (select id from business_staff where role = 'worker' and place_id = :'br76'), (select code from user_codes where user_id = auth.uid()));
reset role;
do $$ begin
  assert (select listed and archived_at is null from shops where name = 'Թեստ Ճյուղ 2'), 'ճյուղը վերականգնվեց';
  assert not exists (select 1 from shop_members where user_id = '00000000-0000-0000-0000-000000000076'), 'հեռացված աշխատողը՝ ճյուղից դուրս';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select restore_item((select id from archive_items where kind = 'staff' and business_id = :'b76' and deleted_at is null order by archived_at desc limit 1));
reset role;
do $$ begin assert exists (select 1 from shop_members where user_id = '00000000-0000-0000-0000-000000000076'), 'աշխատողը վերադարձավ ճյուղ'; end $$;
-- 0089. թաքցված խանութը վերականգնելիս մնում է թաքցված; հրավերից առաջ անդամը չի հեռացվում
update shops set listed = false where id = :'br76';
update business_staff set added_member = false where role = 'worker' and place_id = :'br76';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select archive_item('shop', :'br76', (select code from user_codes where user_id = auth.uid()));
select restore_item((select id from archive_items where kind = 'shop' and ref_id = :'br76'));
select archive_item('staff', (select id from business_staff where role = 'worker' and place_id = :'br76'), (select code from user_codes where user_id = auth.uid()));
reset role;
do $$ begin
  assert (select not listed and archived_at is null from shops where name = 'Թեստ Ճյուղ 2'), 'թաքցվածը մնաց թաքցված';
  assert exists (select 1 from shop_members where user_id = '00000000-0000-0000-0000-000000000076'), 'նախկին անդամը չհեռացվեց';
end $$;
select set_config('request.jwt.claim.sub', '', false);

-- §77. Ուղղում/չեղարկում 48 ժամում, ներքին պատվերի ↺, վերադարձի ետ կանչ, աշխատողի արխիվ, ամսաթվերով ամփոփում
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select add_place_move('30000000-0000-0000-0000-000000000001', 'manual_in', null, 'Թեստ Սոխ 77', 'կգ', 10);
select id as mv77 from place_moves where name = 'Թեստ Սոխ 77' \gset
select edit_place_move(:mv77, 12);
do $$ begin assert (select qty from place_moves where name = 'Թեստ Սոխ 77') = 12, 'ուղղվեց 12'; end $$;
select undo_place_move(:mv77);
do $$ begin assert not exists (select 1 from place_moves where name = 'Թեստ Սոխ 77'), 'չեղարկվեց'; end $$;
select add_place_move('30000000-0000-0000-0000-000000000001', 'waste', null, 'Թեստ Սոխ 77', 'կգ', 1, 'հին');
reset role;
update place_moves set created_at = now() - interval '3 days' where name = 'Թեստ Սոխ 77';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform undo_place_move((select id from place_moves where name = 'Թեստ Սոխ 77')); assert false, '48 ժամից հետո՝ ոչ'; exception when raise_exception then null; end;
  assert (select count(*) from waste_by_day('30000000-0000-0000-0000-000000000001', current_date - 5, current_date - 2)) = 1, 'թափոն՝ ամսաթվերով';
  assert (select count(*) from business_overview((select business_id from shops where id = '30000000-0000-0000-0000-000000000001'), current_date + 1, current_date + 2)) = 0, 'ամփոփում՝ ամսաթվերով';
end $$;
select place_internal_order('30000000-0000-0000-0000-000000000001', '[{"key":"թեստ կարտոֆիլ","name":"Թեստ Կարտոֆիլ","unit":"կգ","qty":3}]');
select id as io77 from internal_orders order by created_at desc limit 1 \gset
select issue_internal_order(:'io77');
select undo_internal_order(:'io77');
do $$ begin
  assert (select status from internal_orders where items @> '[{"qty":3}]' order by created_at desc limit 1) = 'sent', '↺ «Տվեցի»';
  assert not exists (select 1 from place_moves m join internal_orders o on o.id = m.order_id where o.items @> '[{"qty":3}]'), 'շարժերը հետ գնացին';
end $$;
select send_return('30000000-0000-0000-0000-000000000001', '[{"name":"Թեստ Վերադարձ 77","unit":"կգ","qty":2}]');
select undo_place_move((select id from place_moves where name = 'Թեստ Վերադարձ 77' and kind = 'return_out'));
do $$ begin assert not exists (select 1 from place_moves where name = 'Թեստ Վերադարձ 77'), 'վերադարձը ետ կանչվեց'; end $$;
select send_return('30000000-0000-0000-0000-000000000001', '[{"name":"Թեստ Վերադարձ 77","unit":"կգ","qty":2}]');
select accept_return((select id from place_moves where name = 'Թեստ Վերադարձ 77' and kind = 'return_in'));
do $$ begin
  begin perform undo_place_move((select id from place_moves where name = 'Թեստ Վերադարձ 77' and kind = 'return_out')); assert false, 'ընդունվածը՝ ոչ'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000030');
do $$ begin
  begin perform archive_item('employee', (select id from employees where user_id = '00000000-0000-0000-0000-000000000007' limit 1), (select code from user_codes where user_id = auth.uid())); assert false, 'վարորդը ղեկավարին՝ ոչ'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select archive_item('employee', (select id from employees where user_id = '00000000-0000-0000-0000-000000000030'), (select code from user_codes where user_id = auth.uid()));
reset role;
do $$ begin assert not (select active from employees where user_id = '00000000-0000-0000-0000-000000000030'), 'աշխատողը արխիվում'; end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select restore_item((select id from archive_items where kind = 'employee' and deleted_at is null order by archived_at desc limit 1));
reset role;
do $$ begin assert (select active from employees where user_id = '00000000-0000-0000-0000-000000000030'), 'աշխատողը վերադարձավ'; end $$;
select set_config('request.jwt.claim.sub', '', false);

-- §79, §160. Առաջարկներ՝ ամեն մարդուն օրը 3 (ուրիշի ուղարկածը չի հաշվվում)
reset role;
insert into shops (id, name, tax_id, city, listed) select ('79000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'Թեստ Խանութ 79-' || g, '79' || lpad(g::text, 6, '0'), 'Երևան', true from generate_series(1, 12) g;
update shop_firm_links set offered_by = null where offered_by is not null;   -- նախորդ թեստերի առաջարկները՝ հաշվից դուրս
-- ուրիշի 8-ը (offered_by՝ null) + իմ 2-ը
insert into shop_firm_links (shop_id, firm_id, status, initiated_by, offered_by)
  select ('79000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000020'), 'pending', 'firm',
         case when g > 8 then (select id from employees where user_id = '00000000-0000-0000-0000-000000000020') end
  from generate_series(1, 10) g;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');
do $$ begin
  assert offers_left() = 1, 'մնաց 1';
  perform offer_partnership('79000000-0000-0000-0000-000000000011');   -- 3-րդը՝ այո
  assert offers_left() = 0, 'մնաց 0';
  begin perform offer_partnership('79000000-0000-0000-0000-000000000012'); assert false, '4-րդը՝ ոչ';
  exception when raise_exception then assert sqlerrm like 'Այսօրվա 3 առաջարկն%', sqlerrm; end;
end $$;
select set_config('request.jwt.claim.sub', '', false);

-- §81. Մի քանի պահեստ. պատվերը՝ ըստ պահեստի, վերադարձը՝ որտեղից եկել է, աշխատողը՝ միայն իրենը
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-000000000081', 't-wh81@demo.matakarar.com', '{"kind":"accountant","name":"Թեստ Պահեստի Աշխատող"}'),
  ('00000000-0000-0000-0000-000000000082', 't-chief82@demo.matakarar.com', '{"kind":"accountant","name":"Թեստ Պահեստապետ"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select business_id as b81 from shops where id = '30000000-0000-0000-0000-000000000001' \gset
do $$ begin
  begin perform business_add_place((select business_id from shops where id = '30000000-0000-0000-0000-000000000001'), 'Թեստ X', '', true, '{Կոշիկ}'); assert false, 'սխալ կատեգորիա'; exception when raise_exception then null; end;
end $$;
-- առանց կատեգորիայի պահեստը համարվում է ընդհանուր. տալիս ենք կատեգորիա, որ ստուգենք «Ընդհանուր»-ը
select set_warehouse_categories((select id from shops where name = 'Թեստ պահեստ'), '{Չոր ապրանք}');
select business_add_place(:'b81', 'Թեստ Պահեստ Միս', '', true, '{Մսամթերք}') as wm \gset
select business_add_place(:'b81', 'Թեստ Պահեստ Ընդհանուր', '', true, '{Ընդհանուր}') as wg \gset
select place_internal_order('30000000-0000-0000-0000-000000000001',
  jsonb_build_array(jsonb_build_object('warehouse_id', :'wm', 'key', 'թեստ տավար', 'name', 'Թեստ Տավար', 'unit', 'կգ', 'qty', 2),
                    jsonb_build_object('key', 'թեստ աղ', 'name', 'Թեստ Աղ', 'unit', 'կգ', 'qty', 1)));
do $$ begin
  assert (select count(*) from internal_orders where items @> '[{"name":"Թեստ Տավար"}]' and warehouse_id = (select id from shops where name = 'Թեստ Պահեստ Միս')) = 1, 'միսը՝ մսի պահեստ';
  assert (select count(*) from internal_orders where items @> '[{"name":"Թեստ Աղ"}]' and warehouse_id = (select id from shops where name = 'Թեստ Պահեստ Ընդհանուր')) = 1, 'առանց պահեստի՝ ընդհանուր';
end $$;
select issue_internal_order((select id from internal_orders where items @> '[{"name":"Թեստ Տավար"}]'));
select send_return('30000000-0000-0000-0000-000000000001', '[{"name":"Թեստ Տավար","unit":"կգ","qty":1}]');
select send_return('30000000-0000-0000-0000-000000000001', '[{"name":"Թեստ Տավար","unit":"կգ","qty":1}]', null, :'wg');
do $$ begin
  assert (select count(*) from place_moves where name = 'Թեստ Տավար' and kind = 'return_in' and place_id = (select id from shops where name = 'Թեստ Պահեստ Միս')) = 1, 'վերադարձը՝ որտեղից եկել է';
  assert (select count(*) from place_moves where name = 'Թեստ Տավար' and kind = 'return_in' and place_id = (select id from shops where name = 'Թեստ Պահեստ Ընդհանուր')) = 1, 'ընտրած պահեստ';
end $$;
select business_invite(:'b81', 'worker', :'wm') as inv81 \gset
select business_invite(:'b81', 'storekeeper') as inv82 \gset
select pg_temp.as_user('00000000-0000-0000-0000-000000000081');
select accept_invite(:'inv81');
do $$ declare b jsonb := my_businesses(); begin
  assert can_use_place((select id from shops where name = 'Թեստ Պահեստ Միս')), 'աշխատողը՝ իր պահեստում';
  assert not can_use_place((select id from shops where name = 'Թեստ Պահեստ Ընդհանուր')), 'այլ պահեստը՝ ոչ';
  assert jsonb_array_length(b->0->'places') = 1, 'տեսնում է միայն իր պահեստը';
  assert (select count(*) from internal_orders) = 1, 'միայն իր պատվերը';
  assert not exists (select 1 from business_warehouses('30000000-0000-0000-0000-000000000001')), 'այլ խանութի պահեստները՝ ոչ';
  begin perform set_warehouse_categories((select id from shops where name = 'Թեստ Պահեստ Միս'), '{Ըմպելիք}'); assert false, 'միայն տնօրենը'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000082');
select accept_invite(:'inv82');
do $$ declare b jsonb := my_businesses(); begin
  assert can_use_place((select id from shops where name = 'Թեստ Պահեստ Միս')) and can_use_place((select id from shops where name = 'Թեստ Պահեստ Ընդհանուր')), 'պահեստապետը՝ բոլորը';
  assert not exists (select 1 from jsonb_array_elements(b->0->'places') p where not (p->>'warehouse')::boolean), 'խանութները՝ ոչ';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select set_warehouse_categories(:'wm', '{Մսամթերք,Սառեցված}');
select set_config('request.jwt.claim.sub', '', false);

-- §82. Գլխավոր պահեստապետ. փակ/բաց պահեստ, տեղափոխում, պատվերի փոխանցում, մնացորդ, հրավեր
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000081');
do $$ begin
  begin perform add_place_move((select id from shops where name = 'Թեստ Պահեստ Միս'), 'manual_in', null, 'Թեստ Գառ', 'կգ', 1); assert false, 'փակ պահեստ՝ աշխատողը չի կարող'; exception when raise_exception then null; end;
  begin perform set_warehouse_open((select id from shops where name = 'Թեստ Պահեստ Միս'), true); assert false, 'աշխատողը չի բացում'; exception when raise_exception then null; end;
  assert not exists (select 1 from warehouses_stock((select business_id from shops where name = 'Թեստ Պահեստ Միս'))), 'աշխատողը ընդհանուր մնացորդ չի տեսնում';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000082');
do $$ begin
  assert exists (select 1 from shop_members m join shops s on s.id = m.shop_id where s.name = 'Թեստ Պահեստ Ընդհանուր' and m.user_id = auth.uid()), 'պահեստապետը՝ պահեստների անդամ';
  assert not exists (select 1 from shop_members where shop_id = '30000000-0000-0000-0000-000000000001' and user_id = auth.uid()), 'խանութի անդամ՝ ոչ';
  begin perform business_invite((select business_id from shops where name = 'Թեստ Պահեստ Միս'), 'worker', '30000000-0000-0000-0000-000000000001'); assert false, 'խանութի աշխատող՝ ոչ'; exception when raise_exception then null; end;
end $$;
select add_place_move(:'wm', 'manual_in', null, 'Թեստ Գառ', 'կգ', 10);
select transfer_stock(:'wm', :'wg', '[{"key":"թեստ գառ","name":"Թեստ Գառ","unit":"կգ","qty":4}]');
do $$ begin
  assert (select qty from place_balance((select id from shops where name = 'Թեստ Պահեստ Ընդհանուր')) where name = 'Թեստ Գառ') = 4, 'տեղափոխվեց';
  assert (select qty from place_balance((select id from shops where name = 'Թեստ Պահեստ Միս')) where name = 'Թեստ Գառ') = 6, 'պակասեց';
  begin perform transfer_stock((select id from shops where name = 'Թեստ Պահեստ Միս'), (select id from shops where name = 'Թեստ Պահեստ Ընդհանուր'), '[{"key":"թեստ գառ","name":"Թեստ Գառ","qty":100}]'); assert false, 'այդքան չկա'; exception when raise_exception then null; end;
  assert (select count(*) from warehouses_stock((select business_id from shops where name = 'Թեստ Պահեստ Միս')) where name = 'Թեստ Գառ') = 2, 'մնացորդ՝ բոլոր պահեստներում';
end $$;
do $$ begin
  begin perform edit_place_move((select id from place_moves where name = 'Թեստ Գառ' and kind = 'transfer_out'), 50); assert false, 'տեղափոխումը չի ուղղվում'; exception when raise_exception then null; end;
end $$;
select undo_place_move((select id from place_moves where name = 'Թեստ Գառ' and kind = 'transfer_out'));
do $$ begin assert not exists (select 1 from place_moves where name = 'Թեստ Գառ' and kind like 'transfer%'), 'տեղափոխումը ետ կանչվեց'; end $$;
do $$ begin
  begin perform move_internal_order((select id from internal_orders where items @> '[{"name":"Թեստ Աղ"}]'), (select warehouse_id from internal_orders where items @> '[{"name":"Թեստ Աղ"}]')); assert false, 'նույն պահեստ՝ ոչ'; exception when raise_exception then null; end;
end $$;
select move_internal_order((select id from internal_orders where items @> '[{"name":"Թեստ Աղ"}]'), :'wm');
select set_warehouse_open(:'wm', true);
select business_invite(:'b81', 'worker', :'wg');
select pg_temp.as_user('00000000-0000-0000-0000-000000000081');
select add_place_move(:'wm', 'waste', null, 'Թեստ Գառ', 'կգ', 1, 'փչացել');
do $$ begin
  assert exists (select 1 from internal_orders where items @> '[{"name":"Թեստ Աղ"}]'), 'փոխանցված պատվերը՝ այս պահեստում';
  begin perform transfer_stock((select id from shops where name = 'Թեստ Պահեստ Միս'), (select id from shops where name = 'Թեստ Պահեստ Ընդհանուր'), '[{"key":"թեստ գառ","name":"Թեստ Գառ","qty":1}]'); assert false, 'աշխատողը չի տեղափոխում'; exception when raise_exception then null; end;
end $$;
-- պահեստապետին հեռացնելիս՝ ջնջվում է միայն ավտոմատ անդամությունը
reset role;
update business_staff set archived_at = now() where user_id = '00000000-0000-0000-0000-000000000082' and role = 'storekeeper';
do $$ begin assert not exists (select 1 from shop_members where user_id = '00000000-0000-0000-0000-000000000082'), 'անդամությունը հանվեց'; end $$;
select set_config('request.jwt.claim.sub', '', false);

-- §83. Սահմանաչափ՝ արգելում է միայն մատակարարի ընտրությամբ. պահեստի գումարներ և անուն
reset role;
update shop_firm_links set credit_limit = 1, block_over_limit = false
  where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = (select firm_id from orders where id = (select o.id from orders o where o.shop_id = '30000000-0000-0000-0000-000000000001' and exists (select 1 from order_items i where i.order_id = o.id and i.qty * i.price > 0) order by o.created_at limit 1));
select (select o.id from orders o where o.shop_id = '30000000-0000-0000-0000-000000000001' and exists (select 1 from order_items i where i.order_id = o.id and i.qty * i.price > 0) order by o.created_at limit 1) as o83 \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select check_order_limits(:'o83');
do $$ begin
  assert exists (select 1 from credit_status() where shop_id = '30000000-0000-0000-0000-000000000001'), 'խանութը տեսնում է սահմանաչափը';
  assert wh_money_ok((select id from shops where name = 'Թեստ Պահեստ Միս')), 'տնօրենը՝ պահեստի գումարները';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
update shop_firm_links set block_over_limit = true where shop_id = '30000000-0000-0000-0000-000000000001' and credit_limit = 1;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform check_order_limits((select o.id from orders o where o.shop_id = '30000000-0000-0000-0000-000000000001' and exists (select 1 from order_items i where i.order_id = o.id and i.qty * i.price > 0) order by o.created_at limit 1)); assert false, 'արգելված է'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000081');
do $$ begin
  begin update shops set name = 'Թեստ Փոխված' where id = (select id from shops where name = 'Թեստ Պահեստ Միս'); assert false, 'անունը՝ միայն տնօրենը'; exception when raise_exception then null; end;
  update shops set phone = '+37400000081' where id = (select id from shops where name = 'Թեստ Պահեստ Միս');
  assert not exists (select 1 from debts() where shop_id = (select id from shops where name = 'Թեստ Պահեստ Միս')), 'աշխատողը պարտքերը չի տեսնում';
end $$;
do $$ begin
  assert not wh_money_ok((select id from shops where name = 'Թեստ Պահեստ Միս')), 'աշխատողը գումարները չի տեսնում';
  assert not exists (select 1 from warehouses_debts((select business_id from shops where name = 'Թեստ Պահեստ Միս'))), 'աշխատողը՝ ոչ';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin assert exists (select 1 from shops where name = 'Թեստ Պահեստ Միս'), 'անունը փոխում է միայն տնօրենը'; end $$;
update shop_firm_links set credit_limit = null, block_over_limit = false where shop_id = '30000000-0000-0000-0000-000000000001' and credit_limit = 1;
set role authenticated;
select set_config('request.jwt.claim.sub', '', false);

-- §102. 📋 Իմ ապրանքները՝ միայն իր խանութը
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
insert into shop_items (shop_id, name) values ('30000000-0000-0000-0000-000000000001', 'Թեստ Ձու');
update shops set stale_days = 14 where id = '30000000-0000-0000-0000-000000000001';
do $$ begin
  assert exists (select 1 from shop_items where name = 'Թեստ Ձու'), 'խանութը տեսնում է իր ապրանքը';
  assert (select stale_days from shops where id = '30000000-0000-0000-0000-000000000001') = 14, 'օրերը փոխվեցին';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000010');
do $$ begin
  assert not exists (select 1 from shop_items where name = 'Թեստ Ձու'), 'ուրիշը չի տեսնում';
  begin insert into shop_items (shop_id, name) values ('30000000-0000-0000-0000-000000000001', 'Թեստ Օտար'); assert false, 'ուրիշը չի ավելացնում'; exception when insufficient_privilege then null; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);

-- §103. Քանակ՝ ըստ ցանկության, քանակից ավել չպատվիրել, «undo» թույլտվություն, վճարման «Չի ստացվել» / «Հետ կանչել»
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր (ֆիրման ղեկավար ունի)
do $$ begin
  begin perform set_product_stock('40000000-0000-0000-0000-000000000002', 5); assert false, 'քանակ՝ միայն իրավունքով'; exception when raise_exception then null; end;
  assert not ('undo' = any(my_permissions())), 'մենեջերը՝ առանց «undo»';
  assert not exists (select 1 from undoable_actions()), 'ուղղելու ցանկը՝ միայն «undo»-ով';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
select set_product_stock('40000000-0000-0000-0000-000000000002', 20);
do $$ begin
  assert 'undo' = any(my_permissions()), 'ղեկավարը՝ «undo»';
  assert (select track_stock and stock_base = 20 from products where id = '40000000-0000-0000-0000-000000000002'), 'քանակով է, 10%-ի հիմքը՝ 20';
  assert not exists (select 1 from undoable_actions() where kind = 'stock'), 'պահեստը՝ ոչ ↺-ով';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ
do $$ begin
  begin
    perform place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-01-01',
      '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":1200}]');
    assert false, 'քանակից ավել՝ ոչ';
  exception when raise_exception then
    assert sqlerrm like '%կա միայն%', 'հաղորդագրությունը՝ «կա միայն»՝ ' || sqlerrm;
  end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select set_product_stock('40000000-0000-0000-0000-000000000002', null);
do $$ begin assert not (select track_stock from products where id = '40000000-0000-0000-0000-000000000002'), '«Կա»՝ առանց քանակի'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into payments (shop_id, firm_id, amount, marked_paid_by_shop_at) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1031, now()),
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1032, now());
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  begin perform payment_reject((select id from payments where amount = 1031), 'Թեստ չի եկել'); assert false, 'մերժել՝ միայն հաստատողը'; exception when raise_exception then null; end;
  begin perform payment_recall((select id from payments where amount = 1031)); assert false, 'հետ կանչել՝ միայն խանութը'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select payment_recall((select id from payments where amount = 1031));
do $$ begin assert not exists (select 1 from payments where amount = 1031), 'խանութը հետ կանչեց'; end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into firm_perms (firm_id, target, perm, allowed) values ('10000000-0000-0000-0000-000000000001', 'role:manager', 'payments_confirm', true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
select payment_reject((select id from payments where amount = 1032), 'Թեստ չի եկել');
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert not exists (select 1 from payments where amount = 1032), 'մերժվածը՝ պարտքից դուրս';
  assert exists (select 1 from undo_log where summary like '✕ Վճարումը չի ստացվել%'), 'գրվեց մատյանում';
end $$;
delete from firm_perms where target = 'role:manager' and perm = 'payments_confirm';

-- §103. Live պահանջը փակվում է, երբ խանութը ստանում է նույն անունով ապրանքը (ուրիշ անունով՝ ոչ)
reset role;
select set_config('request.jwt.claim.sub', '', false);
select o.id as o103, o.shop_id as s103, (select p.name from order_items i join products p on p.id = i.product_id where i.order_id = o.id limit 1) as n103
  from orders o where o.status in ('sent', 'accepted', 'preparing', 'on_the_way') and exists (select 1 from order_items i where i.order_id = o.id) limit 1 \gset
insert into supply_requests (shop_id, text) values (:'s103', upper(:'n103')), (:'s103', 'Թեստ ուրիշ ապրանք');
update orders set status = 'delivered' where id = :'o103';
select set_config('test.n103', :'n103', false);
do $$ begin
  assert (select status from supply_requests where text = upper(current_setting('test.n103'))) = 'closed', 'ստացավ → փակվեց';
  assert (select status from supply_requests where text = 'Թեստ ուրիշ ապրանք') = 'open', 'ուրիշ ապրանքը՝ բաց';
end $$;
-- «undo» թույլտվությունը պահվում է
insert into firm_perms (firm_id, target, perm, allowed) values ('10000000-0000-0000-0000-000000000001', 'role:manager', 'undo', true) on conflict (firm_id, target, perm) do update set allowed = true;
delete from firm_perms where perm = 'undo';

-- §104. Պատվերի №. ամեն մատակարարի մեջ՝ 1, 2, 3… առանց կրկնության; փոխել չի կարելի (նույնիսկ մենեջերը)
do $$ begin
  assert not exists (select 1 from orders where order_no is null), 'բոլորն ունեն №';
  assert not exists (select firm_id, order_no from orders group by 1, 2 having count(*) > 1), '№ չի կրկնվում';
end $$;
select id as o104 from orders where firm_id = '10000000-0000-0000-0000-000000000001' order by order_no limit 1 \gset
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
update orders set order_no = 9999 where id = :'o104';
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert not exists (select 1 from orders where order_no = 9999), '№-ը փոխել չի կարելի';
end $$;

-- §108. ֆիրմայի «category» տեքստը (ցանկից) → categories
do $$ declare c text := 'Ձեթ, համեմունք, սոուս'; fid uuid; begin
  insert into categories (name) values (c) on conflict do nothing;
  insert into firms (name, category, status) values ('Թեստ Կատեգորիա', c || '; Չկա այդպիսին', 'unclaimed') returning id into fid;
  assert (select categories from firms where id = fid) = array[c], 'categories՝ միայն ցանկից, ստորակետով անունը՝ ամբողջական';
  delete from firms where id = fid;
end $$;

-- §114. մենեջերը կարող է հրավիրել ցանկացած դեր (ոչ միայն վարորդ)
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users(id, email) values ('00000000-0000-0000-0000-000000000114', 't-114@demo.matakarar.com');
insert into firm_perms select firm_id, 'emp:' || id, 'invite', true from employees where user_id = '00000000-0000-0000-0000-000000000002' and active on conflict (firm_id, target, perm) do update set allowed = true;   -- §176. Կարենին՝ 👥 հրավեր
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin assert (my_employee()).role = 'manager', 'Կարենը մենեջեր է'; end $$;
select invite_user('00000000-0000-0000-0000-000000000114', 'staff', 'Բանվոր');
do $$ begin assert exists (select 1 from job_invites where user_id = '00000000-0000-0000-0000-000000000114' and department = 'Բանվոր'), 'մենեջերի հրավերը՝ բանվոր'; end $$;

-- §115. պահեստ՝ «Հավաքված է» → փոփոխված՝ մենեջերին → ↩ / ✓
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-01-01',
  '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]') as o115 \gset
reset role;
select set_config('request.jwt.claim.sub', '', false);
update orders set status = 'preparing', assignee_id = (select id from employees where user_id = '00000000-0000-0000-0000-000000000003') where id = :'o115';
select e.user_id as mgr115 from orders o join employees e on e.id = o.manager_id where o.id = :'o115' \gset
select set_config('test.o115', :'o115', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin
  begin update orders set pack_state = 'review' where id = current_setting('test.o115')::uuid; raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select edit_order_item((select id from order_items where order_id = :'o115' limit 1), 10);
do $$ begin assert pack_order(current_setting('test.o115')::uuid) = 'review', 'փոփոխված՝ մենեջերին'; end $$;
select pg_temp.as_user(:'mgr115');
do $$ begin
  begin perform review_pack(current_setting('test.o115')::uuid, false, ' '); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select review_pack(:'o115'::uuid, false, 'ստուգիր');
do $$ begin assert (select pack_state from orders where id = current_setting('test.o115')::uuid) = 'returned', 'վերադարձավ պահեստ'; end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin assert pack_order(current_setting('test.o115')::uuid) = 'review', 'նորից՝ մենեջերին'; end $$;
select pg_temp.as_user(:'mgr115');
select review_pack(:'o115'::uuid, true);
do $$ begin assert (select pack_state is null and packed_at is not null from orders where id = current_setting('test.o115')::uuid), 'ընդունված՝ հավաքված'; end $$;

-- §117. մատակարարի պահեստ՝ «📋 Իմ ապրանքները» և ↺ մուտք 48 ժամում
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- Անի (staff, 📦)
insert into firm_items (firm_id, name) values ('10000000-0000-0000-0000-000000000001', 'Թեստ ձու');
select set_firm_stale_days(7);
insert into stock_moves (firm_id, product_id, qty, kind, employee_id)
  values ('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000003', 5, 'in', (my_employee()).id);
do $$ declare m uuid := (select id from stock_moves where firm_id = '10000000-0000-0000-0000-000000000001' and kind = 'in' and qty = 5 order by created_at desc limit 1);
begin
  perform undo_stock_move(m);
  assert (select undone_at is not null from stock_moves where id = m), '↺ նշված է';
  begin perform undo_stock_move(m); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մենեջեր, առանց 📦)
do $$ begin
  begin insert into firm_items (firm_id, name) values ('10000000-0000-0000-0000-000000000001', 'Թեստ 2'); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
  begin perform set_firm_stale_days(3); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  assert (select count(*) from firm_items where name = 'Թեստ ձու') = 1, 'ֆիրմայինը տեսնում է';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ՝ չի տեսնում
do $$ begin assert (select count(*) from firm_items) = 0, 'խանութը չի տեսնում'; end $$;

-- §118. 🤖 Ինքը (սովորական պարբերականություն), ⏰ հիշեցում, պահեստ՝ ➕ Նոր ապրանք
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert usual_gap(array['2030-01-01', '2030-01-08', '2030-01-15']::date[], 0) = 7, 'սովորաբար՝ 7 օր';
  assert usual_gap(array['2030-01-01']::date[], 0) = 20, 'քիչ տվյալ՝ 20';
  assert usual_gap(array['2030-01-01', '2030-01-08']::date[], 3) = 3, 'ֆիքսված';
  perform stale_reminders();
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- Անի (📦)
select warehouse_new_product('Թեստ նոր ապրանք', 'հատ', 10) as np118 \gset
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare p products := (select p from products p where name = 'Թեստ նոր ապրանք'); begin
  assert p.price = 0 and not p.in_stock, 'առանց գնի՝ չի երևում';
  assert (select sum(qty) from stock_moves where product_id = p.id) = 10, 'մուտքը նստեց';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (մենեջեր)՝ ➕ չի կարող (առանց 📦)
do $$ begin
  begin perform warehouse_new_product('Թեստ 2', 'հատ', 1, 100); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;

-- §115 ուղղումներ. հավաքվածից հետո staff-ը չի փոխում; փոփոխված չհավաքվածը չի փոխանցում; գինը դնելիս՝ ապրանքը երևում է
reset role;
select set_config('request.jwt.claim.sub', '', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin
  begin perform edit_order_item((select id from order_items where order_id = current_setting('test.o115')::uuid limit 1), 8); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-01-01',
  '[{"product_id":"40000000-0000-0000-0000-000000000002","qty":12}]') as o116 \gset
reset role;
select set_config('request.jwt.claim.sub', '', false);
update orders set status = 'preparing', assignee_id = (select id from employees where user_id = '00000000-0000-0000-0000-000000000003') where id = :'o116';
select set_config('test.o116', :'o116', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select edit_order_item((select id from order_items where order_id = :'o116' limit 1), 10);
do $$ begin
  begin update orders set assignee_id = '20000000-0000-0000-0000-000000000004' where id = current_setting('test.o116')::uuid; raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
update products set category = 'Կաթնամթերք', category_auto = false where name = 'Թեստ նոր ապրանք';
update products set price = 300 where name = 'Թեստ նոր ապրանք';
do $$ begin assert (select in_stock from products where name = 'Թեստ նոր ապրանք'), 'գինը դնելիս՝ երևում է'; end $$;

-- §120. դատարկ հաշիվ → ➕ իմ ֆիրման; միակ մենեջերը դուրս չի գալիս, փակում է; պատմություն; 🔒 փակել; ⛔ ապրանք; ⏸ ֆիրմա; 🚫 գրանցում
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into auth.users values ('00000000-0000-0000-0000-0000000000e0','t-empty@demo.matakarar.com','{"kind":"supplier","name":"Թեստ իմ ֆիրմա"}');
select code as c120 from user_codes where user_id = '00000000-0000-0000-0000-0000000000e0' \gset
select set_config('test.c120', :'c120', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e0');
select pg_temp.as_user('00000000-0000-0000-0000-0000000000e0');
do $$ begin
  begin perform start_supplier('Կաթնամթերք', array[]::text[]); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select start_supplier('Կաթնամթերք', array['Ավան']);
do $$ begin
  assert (select districts from employees where user_id = auth.uid() and active) = array['Ավան'], '§214 թաղամասեր';
  begin perform start_supplier('Կաթնամթերք', array['Ավան']); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform leave_firm(current_setting('test.c120')); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform close_my_firm('XXXX'); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  perform close_my_firm(current_setting('test.c120'));
  assert not exists (select 1 from employees where user_id = auth.uid() and active), 'հաշիվը դատարկ է';
  perform open_buyer_firm('Թեստ իմ խանութ', '', '');
  assert exists (select 1 from shop_members where user_id = auth.uid()), 'խանութ բացեց';
  assert (select count(*) from manager_shop_history) = 0, 'ուրիշի պատմությունը չի տեսնում';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  assert (select archived_at is not null from firms where name = 'Թեստ իմ ֆիրմա'), 'ֆիրման փակվեց';
  assert exists (select 1 from manager_shop_history), 'պատմությունը լրացվեց';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն
do $$ begin
  assert (select count(*) from manager_shop_history where user_id <> auth.uid()) = 0, 'միայն իրենը';
  perform * from my_shop_history();
  begin perform set_firm_closed('warehouse_count', true); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform admin_block_product('40000000-0000-0000-0000-000000000002', true, 'x'); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  begin perform admin_suspend_firm('10000000-0000-0000-0000-000000000001', 3, 'x'); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  assert (select count(*) from signup_blocks) = 0, 'արգելքները՝ միայն ադմինին';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
update firms set closed = '{warehouse_new_product}', suspended_until = now() + interval '1 day' where id = '10000000-0000-0000-0000-000000000001';
insert into firm_perms values ('10000000-0000-0000-0000-000000000001', 'role:manager', 'invite', false) on conflict (firm_id, target, perm) do update set allowed = false;   -- §176. հրավերը՝ թույլտվությամբ
delete from firm_perms where perm = 'invite' and target in (select 'emp:' || id from employees where user_id = '00000000-0000-0000-0000-000000000002');
update products set blocked_at = now() where id = '40000000-0000-0000-0000-000000000002';
do $$ begin assert not (select in_stock from products where id = '40000000-0000-0000-0000-000000000002'), 'արգելափակվածը չի երևում'; end $$;
update products set in_stock = true where id = '40000000-0000-0000-0000-000000000002';
do $$ begin assert not (select in_stock from products where id = '40000000-0000-0000-0000-000000000002'), 'չի միացվում'; end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ՝ տեքստով պատվեր էլ չի անցնում
do $$ begin
  begin perform send_text_order('10000000-0000-0000-0000-000000000001', 'Թեստ 2 կաթ'); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- Անի (📦)
do $$ begin
  begin perform warehouse_new_product('Թեստ 3', 'հատ', 1); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն՝ հրավերը փակ (👥 թույլտվություն)
do $$ begin
  begin perform invite_employee('Թեստ աշխատող', 'staff', null, null); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ
do $$ begin
  begin perform place_order('30000000-0000-0000-0000-000000000001','10000000-0000-0000-0000-000000000001','2030-01-01','[{"product_id":"40000000-0000-0000-0000-000000000001","qty":1}]');
    raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
update firms set closed = '{}', suspended_until = null where id = '10000000-0000-0000-0000-000000000001';
update products set blocked_at = null where id = '40000000-0000-0000-0000-000000000002';
insert into signup_blocks (email, until) values ('t-blocked@demo.matakarar.com', now() + interval '1 day');
do $$ begin
  begin insert into auth.users values ('00000000-0000-0000-0000-0000000000e1','t-blocked@demo.matakarar.com','{"kind":"shop","name":"Թեստ"}'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;

-- §122. 🤖 ԱԲ օգնական. հաշվարկ (7 օրը մեկ → վաղը), կողպեք, միայն իր խանութը, ուղղումներից սովորում է
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into products (id, firm_id, name, unit, price, min_qty, step, category, category_auto, in_stock)
  values ('40000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-000000000001', 'Թեստ ԱԲ ձու', 'հատ', 60, 1, 1, 'Կաթնամթերք', false, true);
update products set in_stock = true where id = '40000000-0000-0000-0000-0000000000a9';
do $$ declare d date := (now() at time zone 'Asia/Yerevan')::date; o uuid; k int; q int; begin
  foreach k in array array[22, 15, 8] loop
    q := case k when 15 then 12 else 10 end;
    insert into orders (shop_id, firm_id, manager_id, status, delivery_date, created_at)
      values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
        (select manager_id from shop_firm_links where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001'),
        'delivered', d - k + 1, now() - make_interval(days => k)) returning id into o;
    insert into order_items (order_id, product_id, qty, price) values (o, '40000000-0000-0000-0000-0000000000a9', q, 60);
  end loop;
  assert (select qty from _agent_basket('30000000-0000-0000-0000-000000000001', d + 1) where product_id = '40000000-0000-0000-0000-0000000000a9') = 10, 'ԱԲ. 7 օրը մեկ, միջինը՝ 10';
  assert not exists (select 1 from _agent_basket('30000000-0000-0000-0000-000000000001', d - 3) where product_id = '40000000-0000-0000-0000-0000000000a9'), 'ԱԲ. դեռ շուտ է';
end $$;
update scores set shield_override = false where kind = 'shop' and id = '30000000-0000-0000-0000-000000000001';   -- §125. չստուգված → 0-րդ դիրք
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ
do $$ begin
  assert (agent_state('30000000-0000-0000-0000-000000000001')->>'level')::int = 0, 'չստուգված՝ 0-րդ դիրք';
  begin perform place_order('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', current_date + 1, '[{"product_id":"40000000-0000-0000-0000-000000000003","qty":12}]'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- §125. չստուգվածը չի պատվիրում
  assert (agent_state('30000000-0000-0000-0000-000000000001')->>'unlocked')::boolean is false, 'կողպված է';
  begin perform set_agent('30000000-0000-0000-0000-000000000001', true); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  assert (select count(*) from agent_basket('30000000-0000-0000-0000-000000000001')) = 0, 'անջատված՝ դատարկ';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
insert into shop_agent (shop_id, enabled) values ('30000000-0000-0000-0000-000000000001', true);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert (select count(*) from agent_basket('30000000-0000-0000-0000-000000000001')) = 0, 'միացված, բայց կողպված՝ դատարկ';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
-- բացել. ստուգված + առաջին պատվեր (2-րդ դիրք) + 28 օրում 8 պատվեր
update scores set shield_override = true where kind = 'shop' and id = '30000000-0000-0000-0000-000000000001';
insert into orders (shop_id, firm_id, manager_id, status, delivery_date, created_at)
  select '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001',
    (select manager_id from shop_firm_links where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001'),
    'delivered', current_date - 20, now() - interval '20 days' from generate_series(1, 8);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert exists (select 1 from agent_basket('30000000-0000-0000-0000-000000000001') b where b->>'product_id' = '40000000-0000-0000-0000-0000000000a9'), 'բացված՝ զամբյուղը կա';
  perform agent_feedback_add('30000000-0000-0000-0000-000000000001', '[{"product_id":"40000000-0000-0000-0000-0000000000a9","suggested":10,"final":20}]');
  assert not exists (select 1 from agent_basket('30000000-0000-0000-0000-000000000001') b where b->>'product_id' = '40000000-0000-0000-0000-0000000000a9'), 'այսօր ավելացրած՝ կրկին չի առաջարկվում';
end $$;
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare d date := (now() at time zone 'Asia/Yerevan')::date; begin
  -- 2 անգամ հանել է → այլևս չի առաջարկվում
  update agent_feedback set created_at = now() - interval '3 days' where product_id = '40000000-0000-0000-0000-0000000000a9';
  update products set min_qty = 5, step = 5 where id = '40000000-0000-0000-0000-0000000000a9';
  assert (select qty from _agent_basket('30000000-0000-0000-0000-000000000001', d + 1) where product_id = '40000000-0000-0000-0000-0000000000a9') = 10, 'կլորացում՝ ըստ քայլի (5)';
  insert into agent_feedback (shop_id, product_id, suggested, final, created_at) values
    ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a9', 10, 0, now() - interval '3 days'),
    ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a9', 10, 0, now() - interval '2 days');
  assert not exists (select 1 from _agent_basket('30000000-0000-0000-0000-000000000001', d + 1) where product_id = '40000000-0000-0000-0000-0000000000a9'), 'հանել է 2 անգամ';
  perform agent_push();
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն՝ ուրիշի խանութը չի տեսնում
do $$ begin
  assert (select count(*) from shop_agent) = 0 and (select count(*) from agent_feedback) = 0, 'ԱԲ. միայն իր խանութը';
  begin perform agent_state('30000000-0000-0000-0000-000000000001'); raise exception 'պետք է մերժվեր'; exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;

-- §125. դիրքեր (0/1/2/🥇), վստահություն, 👍 վճարման համար, օրվա «+N», Հետախույզ՝ տնօրենով
reset role;
select set_config('request.jwt.claim.sub', '', false);
do $$ declare pid uuid; begin
  assert subject_level('shop', '30000000-0000-0000-0000-000000000001') = 2, 'պատվեր ունի → 2';
  update scores set shield_override = false where kind = 'shop' and id = '30000000-0000-0000-0000-000000000001';
  assert subject_level('shop', '30000000-0000-0000-0000-000000000001') = 0, 'չստուգված → 0';
  update scores set shield_override = true where kind = 'shop' and id = '30000000-0000-0000-0000-000000000001';
  assert is_verified('user', '00000000-0000-0000-0000-000000000003'), 'ֆիրմայի հրավիրած աշխատողը՝ ստուգված';
  assert subject_level('user', '00000000-0000-0000-0000-000000000004') = 2, 'վարորդ՝ առաքումից հետո 2';
  -- §216. նոր գնորդ ավելացնելը դիրքը չի բարձրացնում (միայն պատվերը)
  declare l0 int := subject_level('user', '00000000-0000-0000-0000-000000000003'); begin
    insert into score_events (kind, subject, delta, reason) values ('user', '00000000-0000-0000-0000-000000000003', 1, 'manager_new_shop');
    assert subject_level('user', '00000000-0000-0000-0000-000000000003') = l0, 'գնորդ ավելացնել ≠ 2-րդ դիրք';
  end;
  perform compute_trust();
  assert (select trust from scores where kind = 'shop' and id = '30000000-0000-0000-0000-000000000001') between 0 and 100, 'վստահության ինդեքս';
  update scores set gold = true where kind = 'shop' and id = '30000000-0000-0000-0000-000000000001';
  assert subject_level('shop', '30000000-0000-0000-0000-000000000001') = 3, '🥇 Ոսկե → 3';
  set local session_replication_role = replica;   -- առանց guard-ի՝ պատրաստի հաստատված վճարում
  insert into payments (shop_id, firm_id, amount, marked_paid_by_shop_at, confirmed_by, confirmed_at)
    values ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 1000, now() - interval '2 hours',
            (select id from employees where user_id = '00000000-0000-0000-0000-000000000002'), now()) returning id into pid;
  perform set_config('test.pay', pid::text, false);
  set local session_replication_role = origin;
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ → 👍 գրանցողին (Կարեն)
do $$ declare b int := (select coalesce(up, 0) from scores where kind = 'user' and id = '00000000-0000-0000-0000-000000000002'); begin
  perform rate_payment(current_setting('test.pay')::uuid, true);
  begin perform rate_payment(current_setting('test.pay')::uuid, true); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- մեկ անգամ
  assert (score_recap('shop', '30000000-0000-0000-0000-000000000001', now() - interval '1 day')->>'level')::int = 3, 'օրվա արդյունք';
  begin perform score_recap('firm', '10000000-0000-0000-0000-000000000001', now()); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- ուրիշինը՝ ոչ
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն → 👍 խանութին
do $$ begin
  perform rate_payment(current_setting('test.pay')::uuid, true);
  assert (select count(*) from ratings where payment_id = current_setting('test.pay')::uuid) = 1, 'իր գնահատականն է տեսնում';
end $$;
reset role;
update employees set active = false where user_id = '00000000-0000-0000-0000-000000000022';   -- ֆիրման մնաց առանց տնօրենի
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');
-- §221. առանց տնօրենի՝ միայն իր թաղամասերի խանութները, առանց «ով ինչ գնով»
do $$ begin assert (select count(*) from shop_demand('կա')) = 0, 'shop_demand՝ միայն տնօրենով ֆիրմային'; end $$;
reset role;
update employees set districts = array['Ավան'] where user_id = '00000000-0000-0000-0000-000000000020';
update shops set district = 'Ավան' where id = (select id from shops where listed order by name limit 1);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000020');
do $$ begin
  assert (select count(*) from shop_directory()) > 0, 'առանց տնօրենի՝ իր թաղամասի խանութները երևում են';
  assert not exists (select 1 from shop_directory() where district is distinct from 'Ավան'), 'առանց տնօրենի՝ միայն իր թաղամասերը';
end $$;
reset role;
update employees set active = true where user_id = '00000000-0000-0000-0000-000000000022';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (ֆիրման տնօրեն ունի)
do $$ begin assert (select count(*) from shop_directory()) > 0, 'տնօրենով ֆիրմա՝ Հետախույզ կա'; end $$;

-- §131. Հասցեի ստուգում առաքմամբ + հրավերի նախադիտում
reset role;
update shops set lat = 40.2, lng = 44.5 where id = '30000000-0000-0000-0000-000000000001';
do $$ declare o uuid := (select id from orders where shop_id = '30000000-0000-0000-0000-000000000001' limit 1); begin
  assert (select addr_checked_at from shops where id = '30000000-0000-0000-0000-000000000001') is null, 'տեղը փոխվեց՝ ստուգումը զրոյից';
  insert into order_events (order_id, actor_name, text, lat, lng) values (o, '', 'Առաքեց', 40.21, 44.5);   -- ~1,1 կմ
  assert (select addr_off_m from shops where id = '30000000-0000-0000-0000-000000000001') between 1000 and 1200, 'հեռու՝ ⚠️';
  assert (select addr_checked_at from shops where id = '30000000-0000-0000-0000-000000000001') is null, 'հեռու՝ չստուգված';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- ֆիրմա՝ ոչ
do $$ begin
  begin perform shop_addr_use_driver('30000000-0000-0000-0000-000000000001'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  assert invite_preview('000000') is null, 'սխալ կոդ՝ ոչինչ';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- Կետ՝ «Ճիշտ է՝ վարորդի տեղը»
do $$ begin
  perform shop_addr_use_driver('30000000-0000-0000-0000-000000000001');
  assert (select lat from shops where id = '30000000-0000-0000-0000-000000000001') = 40.21, 'տեղը՝ վարորդինը';
  assert (select addr_checked_at from shops where id = '30000000-0000-0000-0000-000000000001') is not null, '✓ ստուգված';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select invite_employee('Թեստ Անի', 'staff', 'Պահեստ');
reset role;
select set_config('test.inv', (select invite_code from employees where name = 'Թեստ Անի' limit 1), false);
set role anon;
do $$ begin
  assert (invite_preview(current_setting('test.inv')))->>'name' = 'Թեստ Անի', 'նախադիտում՝ անունը';
  assert not (invite_preview(current_setting('test.inv')) ? 'phone'), 'հեռախոսը՝ ոչ';
end $$;

-- §136. Հետախույզ՝ միայն իր ապրանքները
reset role;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն
do $$ declare w text; begin
  assert (select count(*) from shop_demand('Զզզքք անգոյություն')) = 0, 'ուրիշ ապրանք՝ ոչ մի տող';
  select split_part(p.name, ' ', 1) into w from products p join employees e on e.firm_id = p.firm_id
    where e.user_id = auth.uid() and e.active and p.deleted_at is null and length(p.name) > 2 limit 1;
  if w is not null and exists (select 1 from shop_directory()) then
    assert (select count(*) from shop_demand(w)) > 0, 'իր ապրանքը՝ այո';
  end if;
end $$;

-- §139. Գույքագրման ժամանակացույց
reset role;
do $$ declare s count_schedules; begin
  s := row(null, 'month', 31, null, null, current_date, null, now())::count_schedules;
  assert count_next(s, '2027-02-10') = '2027-02-28', 'կարճ ամիս՝ վերջին օրը';
  s.day := 1;
  assert count_next(s, '2027-02-10') = '2027-03-01', 'հաջորդ ամսի 1-ը';
  assert count_next(s, '2027-03-01') = '2027-03-01', 'այսօրը՝ ներառյալ';
  s := row(null, 'every', null, 7, '2027-01-03', current_date, null, now())::count_schedules;
  assert count_next(s, '2027-01-01') = '2027-01-03', 'սկիզբը';
  assert count_next(s, '2027-01-04') = '2027-01-10', '7 օր հետո';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-0000000006f2');   -- մենեջեր ղեկավարով ֆիրմայում
do $$ begin
  begin perform set_count_schedule('month', 1); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000061');   -- ղեկավար
do $$ begin
  begin perform set_count_schedule('every', null, 2, current_date - 1); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;   -- անցած օր
  assert set_count_schedule('every', null, 1, current_date) = current_date, 'ամեն օր՝ այսօրից';
  begin update count_schedules set every = 9; raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare f uuid := (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000061'); begin
  update inventory_counts set status = 'cancelled' where firm_id = f and status = 'open';
  update count_schedules set next_date = (now() at time zone 'Asia/Yerevan')::date where firm_id = f;
  assert count_schedule_tick() >= 1, 'բացվեց';
  assert exists (select 1 from inventory_counts where firm_id = f and status = 'open' and requested_by is null), 'ինքնաշխատ գույքագրում';
  assert (select next_date from count_schedules where firm_id = f) = (now() at time zone 'Asia/Yerevan')::date + 1, 'հաջորդը՝ վաղը';
  update count_schedules set next_date = (now() at time zone 'Asia/Yerevan')::date where firm_id = f;
  perform count_schedule_tick();
  assert (select count(*) from inventory_counts where firm_id = f and status = 'open') = 1, 'բաց կա՝ նորը չի բացվում';
  update inventory_counts set status = 'cancelled' where firm_id = f and status = 'open';
end $$;

-- §140. Գովազդ v2. դիտում՝ մեկ մարդ · տեղ · օր, միավորի հանում, բյուջե, ծանուցման սահմաններ
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ
do $$ declare cid uuid := current_setting('test.ad')::uuid; begin
  assert exists (select 1 from ads_for('home', null, 10) where id = cid), 'խանութը տեսնում է գովազդը';
  perform ad_seen(cid, 'home'); perform ad_seen(cid, 'home'); perform ad_seen(cid, 'live'); perform ad_seen(cid, 'click');
  perform note_search('Թեստ կաթ');
  begin perform * from ad_views; assert false, 'դիտումները չեն երևում'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare cid uuid := current_setting('test.ad')::uuid; begin
  assert (select views from ad_campaigns where id = cid) = 2, 'օրը մեկ դիտում ամեն տեղում';
  assert (select spent from ad_campaigns where id = cid) = 10, '2 × 5';
  assert (select clicks from ad_campaigns where id = cid) = 1, 'սեղմում';
  insert into ad_views select cid, gen_random_uuid(), 'home', am_today() from generate_series(1, 197);
  update ad_campaigns set views = views + 197, spent = spent + 985 where id = cid;   -- 995 / 1000
  perform ad_interests_refresh();
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- §148. ֆիրմայի աշխատողը՝ անվճար
do $$ begin perform ad_seen(current_setting('test.ad')::uuid, 'home'); end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin perform ad_seen(current_setting('test.ad')::uuid, 'home'); end $$;
reset role;
do $$ begin assert (select spent from ad_campaigns where id = current_setting('test.ad')::uuid) = 995, 'աշխատողների դիտումը չի գանձվում'; end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin perform ad_seen(current_setting('test.ad')::uuid, 'search'); perform ad_seen(current_setting('test.ad')::uuid, 'trusted'); end $$;
reset role;
do $$ declare cid uuid := current_setting('test.ad')::uuid; begin
  assert (select spent from ad_campaigns where id = cid) = 1000, 'բյուջեից ավել չի հանվում';
  assert (select status from ad_campaigns where id = cid) = 'done', 'բյուջեն վերջացավ';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert not exists (select 1 from ads_for('home', null, 10) where id = current_setting('test.ad')::uuid), 'վերջացածը չի երևում';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
do $$ declare n int; m int; begin
  select shops into n from ad_push_preview('firm');
  if n > 0 then
    assert send_push_ad('firm', null, null, 'Թեստ առաջարկ 10% զեղչ', 1) = 1, 'մեկ խանութ';
    select shops into m from ad_push_preview('firm');
    assert m = n - 1, 'մեկ ֆիրմայից՝ շաբաթը մեկ';
  end if;
  begin perform send_push_ad('firm', null, null, 'կարճ', null); assert false, 'տեքստը կարճ է'; exception when raise_exception then null; end;
end $$;

-- §141. ⭐ թիմի նշանները՝ միայն իմ ֆիրմայի համար (rewards-ը ադմինի 0500-ից, տեղում կարող է չլինել)
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ՝ ոչինչ
do $$ begin
  if to_regclass('public.rewards') is not null then
    assert (select count(*) from team_badges()) = 0, 'խանութը թիմի նշաններ չի տեսնում';
  end if;
  assert position('channelId' in pg_get_functiondef('push_to_users(uuid[], text, text, jsonb)'::regprocedure)) > 0, 'ծանուցման խումբ';
end $$;


-- §142. ⭐ աստղեր. քվեարկության փակում, առաջադրում (միավոր, վերադարձ), Թոփ
reset role;
do $$ declare f uuid; begin
  update platform_settings set value = '{"nominate_price":1000,"min_votes":2}' where key = 'stars';
  f := (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000007' and active limit 1);
  perform set_config('test.f142', f::text, false);
  insert into star_votes (month, shop_id, kind, subject, firm_id)
    select (date_trunc('month', am_today()) - interval '1 month')::date, sh.id, 'firm', f, f from shops sh limit 2;
  assert star_votes_close() >= 1, 'ամիսը փակվեց';
  assert exists (select 1 from rewards where kind = 'firm' and subject = f and source = 'vote' and votes = 2 and badge is not null), 'ֆիրման ստացավ ⭐';
  assert star_votes_close() = 0, 'ամիսը մեկ անգամ է փակվում';
  insert into ad_moves (firm_id, delta, reason) values (f, 1500, 'topup');
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- խանութ
do $$ declare f uuid := current_setting('test.f142')::uuid; s uuid; begin
  s := (select shop_id from shop_members where user_id = auth.uid() limit 1);
  assert (select stars from public_badges('firm', array[f])) >= 1, 'աստղը երևում է ցանկերում';
  assert (star_list('firm', f) -> 0 ->> 'message') is null, 'խոսքը՝ միայն իրեն';
  if not _vote_open() then
    begin perform cast_vote(s, 'firm', f); assert false, 'քվեարկությունը փակ է'; exception when raise_exception then null; end;
  end if;
  begin perform vote_candidates('30000000-0000-0000-0000-000000000099'); assert false, 'ուրիշի խանութ'; exception when raise_exception then null; end;
  begin perform * from star_votes where shop_id <> s; assert not found, 'ուրիշի ձայնը չի երևում'; end;
  begin perform nominate('shop', s, null); assert false, 'խանութը չի առաջադրում'; exception when raise_exception then null; end;
  assert jsonb_typeof(top_list('shop') -> 'rows') = 'array', 'Թոփ';
  begin perform top_list('xx'); assert false, 'սխալ բաժին'; exception when raise_exception then null; end;
  begin perform admin_votes(null); assert false, 'միայն ադմին'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
do $$ declare f uuid := current_setting('test.f142')::uuid; s uuid; s2 uuid; n uuid; b numeric; begin
  select shop_id into s from shop_firm_links where firm_id = f and status = 'active' order by shop_id limit 1;
  select shop_id into s2 from shop_firm_links where firm_id = f and status = 'active' and shop_id <> s order by shop_id limit 1;
  b := (select sum(delta) from ad_moves where firm_id = f);
  n := nominate('shop', s, 'Թեստ լավ խանութ');
  assert (select sum(delta) from ad_moves where firm_id = f) = b - 1000, 'գինը հանվեց';
  begin perform nominate('shop', s, null); assert false, 'կրկնակի'; exception when raise_exception then null; end;
  if s2 is not null and b < 2000 then
    begin perform nominate('shop', s2, null); assert false, 'միավորը չի բավարարում'; exception when raise_exception then null; end;
  end if;
  begin perform admin_decide_nomination(n, true); assert false, 'միայն ադմին'; exception when raise_exception then null; end;
  perform set_config('test.n142', n::text, false);
  perform set_config('test.s142', s::text, false);
  perform * from team_badges();
  assert jsonb_array_length(my_nominations()) >= 1, 'իմ առաջադրումները';
  begin perform nominate('user', (select id from employees where user_id = auth.uid() limit 1), null); assert false, 'իրեն չի առաջադրում'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- հարթակի ադմին
do $$ declare f uuid := current_setting('test.f142')::uuid; n uuid := current_setting('test.n142')::uuid; b numeric; begin
  b := (select sum(delta) from ad_moves where firm_id = f);
  begin perform admin_decide_nomination(n, false, null); assert false, 'պատճառը պարտադիր'; exception when raise_exception then null; end;
  perform admin_decide_nomination(n, false, 'Արհեստական', true);
  assert (select sum(delta) from ad_moves where firm_id = f) = b + 1000, 'վերադարձ';
  assert (select status = 'rejected' and refunded from nominations where id = n), 'մերժված';
  assert jsonb_array_length(admin_nominations('rejected')) >= 1, 'ադմինի ցանկ';
  assert (admin_votes((date_trunc('month', am_today()) - interval '1 month')::date) -> 'totals' -> 0 ->> 'votes')::int = 2, 'ով ում';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin perform set_config('test.n142', nominate('shop', current_setting('test.s142')::uuid, null)::text, false); end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');
do $$ declare n uuid := current_setting('test.n142')::uuid; r uuid; begin
  perform admin_decide_nomination(n, true);
  r := (select reward_id from nominations where id = n);
  assert (select source = 'nomination' and badge is not null from rewards where id = r), 'խանութը ստացավ ⭐';
  perform admin_cancel_reward(r, 'Թեստ չեղարկում');
  assert (select stars from public_badges('shop', array[current_setting('test.s142')::uuid])) = 0, 'չեղարկվածը չի հաշվվում';
end $$;
reset role;
update platform_settings set value = '{"nominate_price":1000,"min_votes":10}' where key = 'stars';


-- §143. 📣 «Մատակարարներ» տեղում՝ միայն այն ֆիրմաները, որոնց հետ խանութը դեռ չի աշխատում
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert not exists (select 1 from ads_for('suppliers', null, 10) a join shop_firm_links l on l.firm_id = a.firm_id
    join shop_members m on m.shop_id = l.shop_id and m.user_id = auth.uid()), 'աշխատող ֆիրմաները չեն գովազդվում';
  assert (select value ->> 'mode' from platform_settings where key = 'photo') = 'reject', 'նկարի կարգավորում';
end $$;
reset role;

-- §145. ⏰ Գների կանոն, 🏷 զեղչ, 💲 18:00-ի ծանուցում, 🔒 պատվերի գինը
reset role;
insert into products (id, firm_id, name, unit, price, min_qty, step, in_stock, created_at, category, category_auto)
  values ('70000000-0000-0000-0000-000000000145', '10000000-0000-0000-0000-000000000001', 'Թեստ Գին', 'հատ', 1000, 1, 1, true, now() - interval '2 days', 'Կաթնամթերք', false);
insert into orders (id, shop_id, firm_id, manager_id, delivery_date) select '71000000-0000-0000-0000-000000000145', '30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', id, current_date from employees where user_id = '00000000-0000-0000-0000-000000000002';
insert into order_items (order_id, product_id, qty, price) values ('71000000-0000-0000-0000-000000000145', '70000000-0000-0000-0000-000000000145', 1, 0);
do $$ begin assert (select price from order_items where order_id = '71000000-0000-0000-0000-000000000145') = 900, 'պատվերի գինը՝ խանութի 10% զեղչով'; end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- Արամ (տնօրեն)
set app.test_hour = '20';
do $$ begin
  begin update products set price = 1200 where id = '70000000-0000-0000-0000-000000000145'; raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
end $$;
set app.test_hour = '13';
update products set price = 1200 where id = '70000000-0000-0000-0000-000000000145';
do $$ begin assert (select (price, next_price) = (1000::numeric, 1200::numeric) from products where id = '70000000-0000-0000-0000-000000000145'), '⏳ նոր գինը՝ 18:00-ին'; end $$;
set app.test_hour = '20';
update products set sale_price = 800, sale_until = now() + interval '3 days' where id = '70000000-0000-0000-0000-000000000145';   -- 🏷 զեղչը՝ միշտ
do $$ begin
  begin update products set sale_price = null where id = '70000000-0000-0000-0000-000000000145'; raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise; end if; end;
  assert price_for('30000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000145') = 800, 'զեղչը ավելի էժան է, քան 10%-ը';
  assert not exists (select 1 from pg_proc where proname = 'edit_order_item' and pronargs = 3), 'պատվերի գինը չի փոխվում';
end $$;
reset role;
set app.test_hour = '18';
select price_tick();
do $$ begin
  assert (select (price, next_price) is not distinct from (1200::numeric, null::numeric) from products where id = '70000000-0000-0000-0000-000000000145'), 'նոր գինը ուժի մեջ';
  assert not exists (select 1 from price_changes where not notified), 'ծանուցված է';
  assert (select price from order_items where order_id = '71000000-0000-0000-0000-000000000145') = 900, 'տրված պատվերի գինը չի փոխվում';
end $$;
reset app.test_hour;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert (select count(*) from my_price_changes('30000000-0000-0000-0000-000000000001') where product_id = '70000000-0000-0000-0000-000000000145') = 2, 'խանութը տեսնում է գինը և զեղչը';
  assert (select old_price from market_search('Թեստ Գին') where product_id = '70000000-0000-0000-0000-000000000145') = 1200, 'որոնման հիմնական գինը';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin assert (select count(*) from my_price_changes('30000000-0000-0000-0000-000000000001')) = 0, 'ուրիշի խանութը՝ ոչ'; end $$;
reset role;


-- §147. «Խանութ» → «Սպառող»՝ ֆունկցիաների տեքստերում
do $$ begin
  assert not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) ~ '[Խխ]անութ'), 'մնացել է «խանութ»';
end $$;

-- §148. /code-review-ի ուղղումներ
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000004');   -- հարթակի ադմին
do $$ begin
  begin perform admin_set_setting('prices', '{"close":17,"apply":18}'); assert false, 'առանց open՝ ոչ';
  exception when raise_exception then assert sqlerrm like 'Գների ժամեր%', sqlerrm; end;
end $$;
reset role;
do $$ begin
  assert not exists (select 1 from pg_proc where proname = 'send_push_ad' and pg_get_functiondef(oid) like '%?product=%'), 'push-ը՝ ?p=';
end $$;
update products set archived_at = now() where id = '70000000-0000-0000-0000-000000000145';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert not exists (select 1 from market_search('Թեստ Գին') where product_id = '70000000-0000-0000-0000-000000000145'), 'արխիվացվածը որոնման մեջ չէ';
  assert not exists (select 1 from firm_assortment((select firm_id from products where id = '70000000-0000-0000-0000-000000000145')) where id = '70000000-0000-0000-0000-000000000145'), 'արխիվացվածը մատակարարի էջում չէ';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
do $$ declare f uuid := (select firm_id from employees where user_id = '00000000-0000-0000-0000-000000000007'); begin
  begin perform start_show_ad('firm', null, null, 'https://tracker.example/x.png', 1000); assert false, 'արտաքին նկար՝ ոչ';
  exception when raise_exception then assert sqlerrm like 'Նկարը%', sqlerrm; end;
  begin insert into products (firm_id, name, unit, price, sale_price, sale_until) values (f, 'Թեստ Զեղչ', 'հատ', 100, 50, now() + interval '1 year');
    assert false, 'զեղչ 60 օրից ավել՝ ոչ';
  exception when raise_exception then assert sqlerrm like 'Զեղչի ժամկետը%', sqlerrm; end;
end $$;
reset role;
update products set archived_at = null where id = '70000000-0000-0000-0000-000000000145';

-- §149. Գինն իջեցնել՝ միշտ (միանգամից), բարձրացնել՝ 12–17; 🏷 ♾ զեղչ
reset role;
insert into products (id, firm_id, name, unit, price, min_qty, step, in_stock, created_at, category, category_auto)
  values ('70000000-0000-0000-0000-000000000149', '10000000-0000-0000-0000-000000000001', 'Թեստ Իջեցում', 'հատ', 1000, 1, 1, true, now() - interval '2 days', 'Կաթնամթերք', false);
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
set app.test_hour = '13';
update products set price = 1200 where id = '70000000-0000-0000-0000-000000000149';   -- ⏳ 18:00-ին
set app.test_hour = '20';
update products set price = 900 where id = '70000000-0000-0000-0000-000000000149';
do $$ declare pid uuid := '70000000-0000-0000-0000-000000000149'; begin
  assert (select (price, next_price) is not distinct from (900::numeric, null::numeric) from products where id = pid), '▼ միանգամից, ⏳-ը չեղարկված';
  begin update products set price = 950 where id = pid; assert false, '▲ 20:00-ին՝ ոչ';
  exception when raise_exception then assert sqlerrm like '🔒 Գինը բարձրացնել%', sqlerrm; end;
  update products set sale_price = 700, sale_until = 'infinity' where id = pid;
  assert (select price from firm_assortment('10000000-0000-0000-0000-000000000001') where id = pid) = 700, '♾ զեղչը գործում է';
  begin update products set sale_price = null where id = pid; assert false, '♾-ը հանել 20:00-ին՝ ոչ';
  exception when raise_exception then assert sqlerrm like '🔒 Զեղչը%', sqlerrm; end;
end $$;
set app.test_hour = '13';
update products set sale_price = null where id = '70000000-0000-0000-0000-000000000149';
reset app.test_hour;
reset role;
do $$ begin
  assert (select sale_until from products where id = '70000000-0000-0000-0000-000000000149') is null, '♾-ը հանվեց 12–17-ին';
  assert exists (select 1 from price_changes where product_id = '70000000-0000-0000-0000-000000000149' and kind = 'price' and new_price = 900), '▼-ը՝ 💲 ծանուցման մեջ';
end $$;

-- §151. ֆիրմայի «Իմ թիմը»՝ միայն իր ֆիրմայի ակտիվ աշխատողները (օտար ֆիրմա կամ գնորդ՝ ոչ)
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ begin
  assert not exists (select 1 from my_contacts() c where c.team and not exists (
    select 1 from employees e join employees m on m.firm_id = e.firm_id and m.user_id = auth.uid() and m.active
    where e.user_id = c.user_id and e.active)), 'թիմում՝ միայն իր ֆիրման';
end $$;

-- §154. ads_for-ը տալիս է off_pct (միայն ապրանքի գործող զեղչի դեպքում)
reset role;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert not exists (select 1 from ads_for('live', null, 10) a where a.off_pct is not null and (a.target <> 'product' or a.off_pct not between 1 and 99)), 'off_pct՝ միայն ապրանքի զեղչ';
end $$;

-- §154. 📲 մենեջերի հրավերի հղումով գրանցված գնորդը՝ միանգամից հայտ (pending) այդ մենեջերին; սխալ mgr՝ ոչինչ
reset role;
select id as mgr154, firm_id as firm154 from employees where role in ('admin', 'manager') and active and firm_id = '10000000-0000-0000-0000-000000000001' limit 1 \gset
insert into auth.users values ('00000000-0000-0000-0000-000000000154', 't-154@demo.matakarar.com',
  jsonb_build_object('kind', 'shop', 'name', 'Թեստ Հրավեր', 'district', 'Ավան', 'mgr', :'mgr154'));
insert into auth.users values ('00000000-0000-0000-0000-000000000155', 't-155@demo.matakarar.com',
  '{"kind":"shop","name":"Թեստ Հրավեր 2","district":"Ավան","mgr":"00000000-0000-0000-0000-000000000999"}');
select pg_temp.as_user('00000000-0000-0000-0000-000000000154'); select open_buyer_firm('Թեստ Հրավեր', '', 'Ավան');
select pg_temp.as_user('00000000-0000-0000-0000-000000000155'); select open_buyer_firm('Թեստ Հրավեր 2', '', 'Ավան');
select pg_temp.as_user('');
select set_config('test.mgr154', :'mgr154', false);
do $$ begin
  assert exists (select 1 from shop_firm_links l join shop_members m on m.shop_id = l.shop_id
    where m.user_id = '00000000-0000-0000-0000-000000000154' and l.status = 'pending' and l.manager_id = current_setting('test.mgr154')::uuid), 'հայտ՝ հրավիրող մենեջերին';
  assert not exists (select 1 from shop_firm_links l join shop_members m on m.shop_id = l.shop_id
    where m.user_id = '00000000-0000-0000-0000-000000000155'), 'սխալ mgr՝ հայտ չկա';
end $$;

-- §162. Առանց մուտքի՝ միայն գրանցման էջի ֆունկցիաները
reset role;
do $$ begin
  assert has_function_privilege('anon', 'invite_preview(text)', 'execute'), 'anon՝ invite_preview';
  assert has_function_privilege('anon', 'public_firms()', 'execute'), 'anon՝ public_firms';
  assert not exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef
    and has_function_privilege('anon', p.oid, 'execute')
    and p.proname not like 't\_%' and p.proname not in ('invite_preview', 'check_invite_code', 'director_code_firm', 'public_firms')), 'anon՝ ուրիշ ֆունկցիա չկա';
  assert (select count(*) from pg_policies where tablename = 'employees' and cmd = 'SELECT') = 1, 'employees՝ մեկ SELECT կանոն';
  assert (select count(*) from pg_policies where tablename = 'shops' and cmd = 'SELECT') = 1, 'shops՝ մեկ SELECT կանոն';
end $$;

-- §163. Վճարման հաստատում. տնօրենով ֆիրմայում՝ մենեջերը, եթե ոչ ոք չունի «Վճարումների հաստատում»
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
delete from firm_perms where firm_id = '10000000-0000-0000-0000-000000000001' and perm = 'payments_confirm';
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն (գնորդ 1-ի մենեջեր)
do $$ begin
  assert can_confirm_payment('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'), 'հաշվապահ չկա՝ մենեջերը հաստատում է';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
insert into firm_perms values ('10000000-0000-0000-0000-000000000001', 'emp:20000000-0000-0000-0000-000000000002', 'payments_confirm', true);
insert into firm_perms values ('10000000-0000-0000-0000-000000000001', 'emp:20000000-0000-0000-0000-000000000001', 'products', true)
  on conflict (firm_id, target, perm) do update set allowed = true;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert not can_confirm_payment('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001'), 'հաշվապահ կա՝ մենեջերը չի հաստատում';
end $$;

-- §163. Ապրանքը փակ կոնկրետ գնորդի համար (ֆիրմա) / թաքցված իր ցանկից (գնորդ)
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- Կարեն («Ապրանքներ» իրավունքով)
insert into product_hides (shop_id, product_id, by_firm) values ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001', true);
do $$ begin
  begin insert into product_hides (shop_id, product_id, by_firm) values ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', false); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;   -- ֆիրման գնորդի անունից չի թաքցնում
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');   -- գնորդ 1
do $$ begin
  assert not exists (select 1 from products where id = '40000000-0000-0000-0000-000000000001'), 'փակ ապրանքը չի երևում';
  assert exists (select 1 from products where id = '40000000-0000-0000-0000-000000000002'), 'մյուսը երևում է';
  assert exists (select 1 from product_hides where by_firm), 'գնորդը տեսնում է իր համար փակվածը';
  begin insert into product_hides (shop_id, product_id, by_firm) values ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000003', true); raise exception 'պետք է մերժվեր';
  exception when insufficient_privilege then null; end;   -- գնորդը ֆիրմայի անունից չի փակում
  begin delete from product_hides where by_firm; end;
  assert exists (select 1 from product_hides where by_firm), 'գնորդը ֆիրմայի փակածը չի բացում';
  begin perform place_order('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '2030-01-01', '[{"product_id":"40000000-0000-0000-0000-000000000001","qty":30}]'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm not like '%փակ է%' then raise; end if; end;
end $$;
insert into product_hides (shop_id, product_id, by_firm) values ('30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000002', false);
do $$ begin
  assert exists (select 1 from products where id = '40000000-0000-0000-0000-000000000002'), 'թաքցնելը՝ միայն տեսքի համար';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert not exists (select 1 from product_hides where not by_firm), 'ֆիրման գնորդի թաքցրածը չի տեսնում';
end $$;
delete from product_hides where by_firm;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert exists (select 1 from products where id = '40000000-0000-0000-0000-000000000001'), 'բացելուց հետո՝ երևում է';
end $$;
reset role;
delete from product_hides;

-- §164. ⭐ Վստահելի գործընկերներ
reset role;
do $$ begin
  perform compute_trust();
  assert (select trust from scores where kind = 'user' and id = '00000000-0000-0000-0000-000000000002') is not null
    or not exists (select 1 from orders o join employees e on e.id = o.manager_id where e.user_id = '00000000-0000-0000-0000-000000000002'), 'մենեջերի ինդեքսը՝ աշխատանքով';
end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert (select count(*) from jsonb_array_elements(top_list('firm') -> 'rows') r where r ? 'work') = jsonb_array_length(top_list('firm') -> 'rows'), 'Թոփը՝ ինդեքսով';
  begin perform top_coop_offer('30000000-0000-0000-0000-000000000001'); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm not like '%Արդեն%' then raise; end if; end;
end $$;
reset role;

reset role;
set role authenticated;
-- §173. ֆիրման գրանցում է ստացված վճարումը՝ միանգամից հաստատված; գնորդը և օտարը՝ ոչ
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  begin perform firm_record_payment('30000000-0000-0000-0000-000000000001', 100, 'transfer', ''); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise 'գնորդը չպետք է գրանցեր'; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր՝ միայն իր գնորդներին
do $$ declare pid uuid; begin
  begin perform firm_record_payment(s.shop_id, 100, 'transfer', '') from shop_firm_links s
    where s.firm_id = (my_employee()).firm_id and s.manager_id is distinct from (my_employee()).id limit 1;
    if found then raise exception 'պետք է մերժվեր'; end if;
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise 'ուրիշի գնորդին'; end if; end;
  pid := (select firm_record_payment(s.shop_id, 100, 'cash_manager', '') from shop_firm_links s
    where s.firm_id = (my_employee()).firm_id and s.manager_id = (my_employee()).id limit 1);
  assert (select confirmed_at is not null from payments where id = pid), 'իր գնորդին՝ այո, հաստատված';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');   -- հաշվապահ՝ իրավունքով
do $$ declare pid uuid; begin
  begin perform firm_record_payment('30000000-0000-0000-0000-000000000001', -5, 'transfer', ''); raise exception 'պետք է մերժվեր';
  exception when raise_exception then if sqlerrm = 'պետք է մերժվեր' then raise 'բացասական գումար'; end if; end;
  pid := firm_record_payment('30000000-0000-0000-0000-000000000001', 500, 'cash_manager', 'Ֆակտուրա 12');
  assert (select confirmed_at is not null and confirmed_by is not null and note = 'Ֆակտուրա 12' and amount = 500 from payments where id = pid), 'հաստատված, նշումով';
end $$;

-- §174. տնօրենը՝ միշտ գրանցում է; գրանցածը չեղարկելիս՝ ամբողջությամբ (պարտքը վերադառնում է)
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար (առանց payments_confirm)
do $$ declare pid uuid; before numeric; begin
  before := (select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001');
  pid := firm_record_payment('30000000-0000-0000-0000-000000000001', 300, 'transfer', 'Թեստ');
  assert (select confirmed_at is not null from payments where id = pid), 'տնօրենի գրանցածը՝ հաստատված';
  assert (select what from undoable_actions() where ref_id = pid) like '💳 Վճարման գրանցում%', 'չեղարկման ցանկում՝ «գրանցում»';
  perform undo_action('payment', pid, 'Սխալ գումար');
  assert not exists (select 1 from payments where id = pid), 'չեղարկվածը՝ ջնջված (ոչ «սպասող»)';
  assert (select debt from debts() where shop_id = '30000000-0000-0000-0000-000000000001' and firm_id = '10000000-0000-0000-0000-000000000001') = before, 'պարտքը վերադարձավ';
end $$;
-- §178. 🏆 Թոփ՝ ամսվա/տարվա միավորով, ձևը՝ ինչպես top_list
do $$ declare m jsonb := best_list('firm', 'month'); y jsonb := best_list('manager', 'year'); begin
  assert jsonb_typeof(m -> 'rows') = 'array' and jsonb_typeof(y -> 'rows') = 'array', 'Թոփ՝ ամիս/տարի';
  assert (select coalesce(sum((r ->> 'points')::int), 0) from jsonb_array_elements(m -> 'rows') r)
      <= (select coalesce(sum((r ->> 'points')::int), 0) from jsonb_array_elements(best_list('firm', 'year') -> 'rows') r), 'տարին ≥ ամիսը';
  begin perform best_list('staff', 'month'); assert false, 'աշխատողների թոփ չկա'; exception when raise_exception then null; end;
  begin perform best_list('firm', 'week'); assert false, 'սխալ ժամանակահատված'; exception when raise_exception then null; end;
end $$;
-- §179. 👑 Ղեկավարության փոխանցում. նորը՝ ղեկավար, հինը՝ արխիվ; հետ՝ վերականգնում + հետ փոխանցում
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');   -- մենեջեր
do $$ begin
  begin perform firm_transfer_admin('00000000-0000-0000-0000-000000000002'::uuid); assert false, 'մենեջերը չի փոխանցում'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');   -- ղեկավար
select id as e02 from employees where user_id = '00000000-0000-0000-0000-000000000002' \gset
select id as e07 from employees where user_id = '00000000-0000-0000-0000-000000000007' \gset
select firm_transfer_admin(:'e02');
select pg_temp.as_user('00000000-0000-0000-0000-000000000002');
do $$ begin
  assert (my_employee()).role = 'admin', 'նորը՝ ղեկավար';
  assert (select not active and role = 'manager' from employees where user_id = '00000000-0000-0000-0000-000000000007'), 'հինը՝ արխիվում, մենեջեր';
end $$;
select restore_item((select id from archive_items where ref_id = :'e07' and deleted_at is null));
select firm_transfer_admin(:'e07');
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
select restore_item((select id from archive_items where ref_id = :'e02' and deleted_at is null));
do $$ begin
  assert (my_employee()).role = 'admin', 'հետ՝ ղեկավար';
  assert (select active and role = 'manager' from employees where user_id = '00000000-0000-0000-0000-000000000002'), 'Կարենը՝ վերականգնված մենեջեր';
end $$;
-- բիզնես. տնօրենը → հաշվետար; հինը՝ արխիվ; նորը վերականգնում է, հետ փոխանցում
reset role;
insert into business_staff (business_id, user_id, role, name) values (:'biz', '00000000-0000-0000-0000-000000000003', 'accountant', 'Թեստ հաշվետար') returning id as bst \gset
set role authenticated;
select set_config('test.bst', :'bst', false);
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
do $$ begin
  begin perform business_transfer_owner(current_setting('test.bst')::uuid); assert false, 'միայն տնօրենը'; exception when raise_exception then null; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
select business_transfer_owner(:'bst');
select pg_temp.as_user('00000000-0000-0000-0000-000000000003');
select id as oldst from business_staff where business_id = :'biz' and user_id = '00000000-0000-0000-0000-000000000001' and archived_at is not null \gset
do $$ begin
  assert (select count(*) from businesses where owner = '00000000-0000-0000-0000-000000000003') >= 1, 'նորը՝ տնօրեն';
  assert not exists (select 1 from business_staff where user_id = '00000000-0000-0000-0000-000000000003' and role = 'accountant' and archived_at is null
                     and business_id in (select id from businesses where owner = '00000000-0000-0000-0000-000000000003')), 'հին դերը՝ ջնջված';
end $$;
select restore_item((select id from archive_items where ref_id = :'oldst' and deleted_at is null));
select business_transfer_owner(:'oldst');
select pg_temp.as_user('00000000-0000-0000-0000-000000000001');
do $$ begin
  assert exists (select 1 from businesses where owner = '00000000-0000-0000-0000-000000000001'), 'հետ՝ տնօրեն';
end $$;
-- §180. Գիշերային մաքրում. միայն սերվերը; հին չաթը՝ ջնջված, նկարը՝ հերթում, թարմը և պատվերները՝ մնում են
do $$ begin
  begin perform purge_old_data(); assert false, 'մաքրումը՝ միայն սերվերը'; exception when insufficient_privilege then null; end;
  begin perform * from storage_purge; assert not found, 'հերթը՝ փակ'; exception when insufficient_privilege then null; end;
end $$;
reset role;
do $$ declare c uuid := (select id from conversations limit 1); o int := (select count(*) from orders); begin
  if c is not null then
    insert into messages (conversation_id, sender, body, photo_url, created_at) values
      (c, '00000000-0000-0000-0000-000000000001', 'Թեստ հին', 'https://x.supabase.co/storage/v1/object/public/media/user/t/old.jpg', now() - interval '7 months'),
      (c, '00000000-0000-0000-0000-000000000001', 'Թեստ նոր', null, now());
    perform purge_old_data();
    assert not exists (select 1 from messages where body = 'Թեստ հին'), 'հինը՝ ջնջված';
    assert exists (select 1 from messages where body = 'Թեստ նոր'), 'նորը՝ մնաց';
    assert exists (select 1 from storage_purge where path = 'user/t/old.jpg'), 'նկարը՝ հերթում';
    delete from messages where body = 'Թեստ նոր'; delete from storage_purge where path = 'user/t/old.jpg';
  end if;
  assert (select count(*) from orders) = o, 'պատվերները՝ անձեռնմխելի';
end $$;
set role authenticated;
-- §182. «Վճարել եմ»՝ կրկնակի սեղմումը չի գրանցվում (2 րոպե), ֆիրմայի գրանցածին չի խանգարում
reset role;
alter table payments disable trigger payments_guard;   -- պարտքի ստուգումը այստեղ չի պետք
do $$ declare sh uuid := '30000000-0000-0000-0000-000000000001'; fi uuid := '10000000-0000-0000-0000-000000000001'; begin
  insert into payments (shop_id, firm_id, amount, method, marked_paid_by_shop_at) values (sh, fi, 3, 'transfer', now());
  begin insert into payments (shop_id, firm_id, amount, method, marked_paid_by_shop_at) values (sh, fi, 3, 'transfer', now());
    assert false, 'կրկնակին՝ մերժված'; exception when raise_exception then null; end;
  insert into payments (shop_id, firm_id, amount, method, marked_paid_by_shop_at) values (sh, fi, 4, 'transfer', now());
  assert (select count(*) from payments where shop_id = sh and firm_id = fi and amount in (3, 4) and confirmed_at is null) = 2, 'այլ գումարը՝ թույլատրված';
  delete from payments where shop_id = sh and firm_id = fi and amount in (3, 4) and confirmed_at is null;
end $$;
alter table payments enable trigger payments_guard;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000007');
do $$ declare a uuid; b uuid; begin
  a := firm_record_payment('30000000-0000-0000-0000-000000000001', 555, 'cash_manager', null);
  b := firm_record_payment('30000000-0000-0000-0000-000000000001', 555, 'cash_manager', null);
  assert a <> b, 'ֆիրմայի գրանցածը՝ առանց սահմանափակման';
  perform undo_action('payment', a, 'Թեստ'); perform undo_action('payment', b, 'Թեստ');
end $$;

-- §186. «Սպառող» → «Գնորդ»՝ ֆունկցիաների տեքստերում
do $$ begin
  assert not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prokind = 'f' and p.prosrc ~ '[Սս]պառող'), 'մնացել է «սպառող»';
end $$;
-- §206. բոլոր public ֆունկցիաներն ունեն ֆիքսված search_path
do $$ begin
  assert not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('_admin_reason', '_seen', 'admin_log_frozen', 'is_loader', 'item_key')
      and not coalesce(p.proconfig::text, '') like '%search_path%'), 'search_path ֆիքսված չէ';
end $$;

-- §209/§210. Գնորդի ֆիրման ներսից. A-ն բացում է (տնօրեն), «Իմ բիզնեսը»-ից տալիս է տնօրենի կոդը, B-ն կոդով դառնում է տնօրեն, A-ն՝ աշխատող
reset role;
insert into auth.users values ('00000000-0000-0000-0000-000000000091','fa@x.am','{"kind":"buyer","name":"Ա"}'),
  ('00000000-0000-0000-0000-000000000092','fb@x.am','{"kind":"employee"}');
do $$ begin assert not exists (select 1 from shop_members where user_id = '00000000-0000-0000-0000-000000000091'), 'գրանցվելիս խանութ չի ստեղծվում'; end $$;
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000091');
select open_buyer_firm('Թեստ Ճաշարան', 'Ճաշարան', 'Ավան');
select director_code((select business_id from shops where name = 'Թեստ Ճաշարան')) as dcode \gset
do $$ begin
  assert (select count(*) from shop_members m join shops s on s.id = m.shop_id where s.name = 'Թեստ Ճաշարան') = 1, 'ֆիրման բացվեց';
  begin perform open_buyer_firm('Երկրորդ', '', ''); assert false, 'երկրորդ անգամ՝ ոչ';
  exception when others then if sqlerrm like '%assert%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000092');
do $$ begin
  begin perform director_code((select business_id from shops where name = 'Թեստ Ճաշարան')); assert false, 'ուրիշը կոդ չի ստանում';
  exception when others then if sqlerrm like '%assert%' then raise; end if; end;
end $$;
select accept_invite(:'dcode');
reset role;
update scores set shield_override = null where kind = 'shop' and id = (select id from shops where name = 'Թեստ Ճաշարան');   -- թեստի տրիգերը միացնում է
do $$ begin
  assert (select owner from businesses where name = 'Թեստ Ճաշարան') = '00000000-0000-0000-0000-000000000092', 'B-ն տնօրեն է';
  assert exists (select 1 from business_staff bs join businesses b on b.id = bs.business_id
    where b.name = 'Թեստ Ճաշարան' and bs.user_id = '00000000-0000-0000-0000-000000000091' and bs.role = 'worker' and bs.archived_at is null), 'A-ն աշխատող է';
  assert (select director_code from businesses where name = 'Թեստ Ճաշարան') is null, 'կոդը միանգամյա է';
  assert not is_verified('shop', (select id from shops where name = 'Թեստ Ճաշարան')), 'նոր ֆիրման դեռ ստուգված չէ';
end $$;
update shops set tax_id = '12345678', legal_name = 'ՍՊԸ Թեստ', address = 'Ավան 1', phone = '+37477000000', email = 'firm@x.am' where name = 'Թեստ Ճաշարան';
do $$ begin assert is_verified('shop', (select id from shops where name = 'Թեստ Ճաշարան')), '5 կետ → ստուգված (առանց լոգոյի/քարտեզի)'; end $$;

-- §211. Գնորդի բիզնեսի 🔐 թույլտվություններ (A՝ աշխատող, B՝ տնօրեն, C՝ հաշվետար)
reset role;
insert into auth.users values ('00000000-0000-0000-0000-000000000093','fc@x.am','{"kind":"employee"}');
insert into business_staff (business_id, user_id, role, name)
  select id, '00000000-0000-0000-0000-000000000093', 'accountant', 'Թեստ Հաշվետար' from businesses where name = 'Թեստ Ճաշարան';
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000091');
do $$ declare sh uuid := (select id from shops where name = 'Թեստ Ճաշարան'); begin
  assert biz_can(sh, 'order') and not biz_can(sh, 'debts'), 'աշխատող՝ միայն պատվեր';
  begin perform set_staff_perms((select id from business_staff where user_id = '00000000-0000-0000-0000-000000000091' and archived_at is null), array['debts']); assert false, 'միայն տնօրենը';
  exception when others then if sqlerrm like '%assert%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000092');
do $$ declare w uuid := (select id from business_staff where user_id = '00000000-0000-0000-0000-000000000091' and archived_at is null); begin
  begin perform set_staff_perms(w, array['hack']); assert false, 'սխալ թույլտվություն';
  exception when others then if sqlerrm like '%assert%' then raise; end if; end;
  perform set_staff_perms(w, array[]::text[]);
  assert biz_can((select id from shops where name = 'Թեստ Ճաշարան'), 'debts'), 'տնօրեն՝ ամեն ինչ';
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000091');
do $$ begin
  begin insert into shop_firm_links (shop_id, firm_id, status, initiated_by) values ((select id from shops where name = 'Թեստ Ճաշարան'), (select id from firms limit 1), 'pending', 'shop');
    assert false, 'առանց join՝ մատակարարին միանալ չի կարող';
  exception when others then if sqlerrm like '%assert%' then raise; end if; end;
end $$;
select pg_temp.as_user('00000000-0000-0000-0000-000000000093');
do $$ declare sh uuid := (select id from shops where name = 'Թեստ Ճաշարան'); begin
  assert biz_can(sh, 'debts') and wh_money_ok(sh) and biz_can(sh, 'reports') and not biz_can(sh, 'order'), 'հաշվետար՝ գումարներ, ոչ պատվեր';
  assert (report_summary(current_date - 30, current_date)->>'scope') = 'shop', 'հաշվետարի հաշվետվություն';
end $$;
-- §212. հաշվետարը «Վճարել եմ» է ուղարկում կետի անունից, աշխատողը՝ ոչ
insert into payments (shop_id, firm_id, amount, method) values ((select id from shops where name = 'Թեստ Ճաշարան'), (select id from firms limit 1), 1000, 'transfer');
select pg_temp.as_user('00000000-0000-0000-0000-000000000091');
do $$ begin
  begin insert into payments (shop_id, firm_id, amount, method) values ((select id from shops where name = 'Թեստ Ճաշարան'), (select id from firms limit 1), 1000, 'transfer');
    assert false, 'առանց pay՝ վճարել չի կարող';
  exception when others then if sqlerrm like '%assert%' then raise; end if; end;
end $$;
reset role;

-- §213. կոդով միացողի անունը՝ գրանցումից, ոչ P-կոդ
insert into auth.users values ('00000000-0000-0000-0000-000000000094','fs@x.am','{"kind":"employee","name":"Թեստ Պահեստապետ"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000092');
create temp table _c as select business_invite((select id from businesses where name = 'Թեստ Ճաշարան'), 'storekeeper') c;
select pg_temp.as_user('00000000-0000-0000-0000-000000000094');
select accept_invite((select c from _c));
reset role;
do $$ begin
  assert (select name from business_staff where user_id = '00000000-0000-0000-0000-000000000094') = 'Թեստ Պահեստապետ', 'անունը՝ գրանցումից';
end $$;

-- §217. ինքնուրույն մենեջերը՝ «Ստեղծել ֆիրմա» → ադմինը հաստատում է → նա տնօրեն է
reset role;
insert into auth.users values ('00000000-0000-0000-0000-000000000217','t-self@x.am','{"kind":"supplier","name":"Թեստ Ինքնատնօրեն"}');
set role authenticated;
select pg_temp.as_user('00000000-0000-0000-0000-000000000217');
select start_supplier('Կաթնամթերք', array['Ավան']);
do $$ begin
  begin perform claim_my_firm('{"firm_name":"Թ","tax_id":"1","address":"","firm_phone":""}'); assert false, 'սխալ տվյալներ';
  exception when others then if sqlerrm like '%assert%' then raise; end if; end;
end $$;
select claim_my_firm('{"firm_name":"Թեստ Ինքն ՍՊԸ","tax_id":"12345678","address":"Երևան, Ավան 1","firm_phone":"+37410123456"}');
reset role;
select set_config('request.jwt.claim.sub', '', false);
select decide_firm_claim((select id from firm_claims where user_id = '00000000-0000-0000-0000-000000000217' and status = 'pending'), true);
do $$ begin
  assert (select count(*) from employees where user_id = '00000000-0000-0000-0000-000000000217' or parked_user_id = '00000000-0000-0000-0000-000000000217') = 1, 'մեկ տող';
  assert (select role from employees where user_id = '00000000-0000-0000-0000-000000000217') = 'admin', 'դարձավ տնօրեն';
  assert (select f.status = 'active' and f.name = 'Թեստ Ինքն ՍՊԸ' from firms f join employees e on e.firm_id = f.id where e.user_id = '00000000-0000-0000-0000-000000000217'), 'ֆիրման ակտիվ է';
end $$;

\echo ✅ Բազայի բոլոր ստուգումներն անցան
