-- §127. Առաքման թեստի հաշիվներ (գաղտնաբառը՝ Test-12345x). մաքրում՝ cleanup.sql
-- t-boss (տնօրեն), t-mgr (մենեջեր), t-wh (պահեստ), t-drv (վարորդ), t-cour (առաքիչ), t-load (բանվոր), t-shop (խանութ)
do $$
declare
  em text; uid uuid; f uuid; sh uuid; ln uuid; mgr uuid; drv uuid; ld uuid; wh uuid;
  emails text[] := array['t-boss','t-mgr','t-wh','t-drv','t-cour','t-load','t-shop'];
begin
  foreach em in array emails loop
    if not exists (select 1 from auth.users where email = em || '@demo.matakarar.com') then
      uid := gen_random_uuid();
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
        created_at, updated_at, confirmation_token, recovery_token, email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', uid, 'authenticated', 'authenticated', em || '@demo.matakarar.com',
        extensions.crypt('Test-12345x', extensions.gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}', '{}', now(), now(), '', '', '', '', '', '', '', '');
      insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (uid::text, uid, jsonb_build_object('sub', uid::text, 'email', em || '@demo.matakarar.com', 'email_verified', true), 'email', now(), now(), now());
    end if;
  end loop;

  insert into firms (name) values ('Թեստ Ֆիրմա') returning id into f;
  insert into employees (firm_id, user_id, name, role) select f, id, 'Թեստ Տնօրեն', 'admin' from auth.users where email = 't-boss@demo.matakarar.com';
  insert into employees (firm_id, user_id, name, role) select f, id, 'Թեստ Մենեջեր', 'manager' from auth.users where email = 't-mgr@demo.matakarar.com' returning id into mgr;
  insert into employees (firm_id, user_id, name, role, department) select f, id, 'Թեստ Պահեստ', 'staff', 'Պահեստ' from auth.users where email = 't-wh@demo.matakarar.com' returning id into wh;
  insert into employees (firm_id, user_id, name, role) select f, id, 'Թեստ Վարորդ', 'driver' from auth.users where email = 't-drv@demo.matakarar.com' returning id into drv;
  insert into employees (firm_id, user_id, name, role, department) select f, id, 'Թեստ Առաքիչ', 'driver', 'Առաքիչ' from auth.users where email = 't-cour@demo.matakarar.com';
  insert into employees (firm_id, user_id, name, role, department) select f, id, 'Թեստ Բանվոր', 'driver', 'Բանվոր' from auth.users where email = 't-load@demo.matakarar.com' returning id into ld;

  insert into products (firm_id, name, unit, price) values (f, 'Թեստ Կաթ', 'հատ', 450), (f, 'Թեստ Հաց', 'հատ', 250), (f, 'Թեստ Պանիր', 'կգ', 3200);
  insert into shops (name, tax_id, city, address) values ('Թեստ խանութ 1', '00000001', 'Երևան', 'Թեստ փողոց 1') returning id into sh;
  insert into shop_members (shop_id, user_id) select sh, id from auth.users where email = 't-shop@demo.matakarar.com';

  -- գիծ՝ վարորդ + բանվոր (առաքիչը՝ առանձին, փոխանցելու համար)
  insert into lines (firm_id, name, driver_id) values (f, 'Թեստ գիծ', drv) returning id into ln;
  insert into line_crew (line_id, employee_id) values (ln, ld);
  insert into shop_firm_links (shop_id, firm_id, manager_id, status, line_id) values (sh, f, mgr, 'active', ln);

  -- ստուգված (§125), որ կարողանան պատվիրել
  insert into scores (kind, id, points, shield_override) values ('shop', sh, 1000, true), ('firm', f, 1000, true)
    on conflict (kind, id) do update set shield_override = true;
end $$;
