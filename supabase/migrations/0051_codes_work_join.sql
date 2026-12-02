-- Փուլ 1 (SPEC §39–41). Նույնականացման կոդեր, «Աշխատանք» որոնում և չաթ, մենեջերի միանալու հայտ,
-- 48 ժամ գրանցման հրավեր, ազատ հաշվետար, խանութի տեսակ։

-- ───────────── 1. Կոդեր՝ P- մարդ, S- խանութ, F- ֆիրմա ─────────────
create table if not exists user_codes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  code text not null unique,
  created_at timestamptz not null default now()
);
alter table user_codes enable row level security;
drop policy if exists user_codes_own on user_codes;
create policy user_codes_own on user_codes for select to authenticated using (user_id = auth.uid());
grant select on user_codes to authenticated;

alter table shops add column if not exists code text unique;
alter table firms add column if not exists code text unique;

-- Եզակի կոդ՝ «X-12345» (բոլոր տեսակների մեջ եզակի)
create or replace function gen_public_code(p_prefix text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  c text;
begin
  loop
    c := p_prefix || '-' || lpad((10000 + floor(random() * 90000))::int::text, 5, '0');
    exit when not exists (select 1 from user_codes where code = c)
      and not exists (select 1 from shops where code = c)
      and not exists (select 1 from firms where code = c);
  end loop;
  return c;
end $$;
revoke execute on function gen_public_code(text) from public, anon, authenticated;

create or replace function set_entity_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.code is null then
    new.code := gen_public_code(case tg_table_name when 'shops' then 'S' else 'F' end);
  end if;
  return new;
end $$;
drop trigger if exists shops_code on shops;
create trigger shops_code before insert on shops for each row execute function set_entity_code();
drop trigger if exists firms_code on firms;
create trigger firms_code before insert on firms for each row execute function set_entity_code();

create or replace function set_user_code() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  for i in 1..5 loop
    begin
      insert into user_codes (user_id, code) values (new.id, gen_public_code('P')) on conflict (user_id) do nothing;
      exit;
    exception when unique_violation then null;   -- միաժամանակ գրանցում՝ նույն կոդ, կրկին փորձ
    end;
  end loop;
  return new;
end $$;
drop trigger if exists on_auth_user_code on auth.users;
create trigger on_auth_user_code after insert on auth.users for each row execute function set_user_code();

-- եղածներին՝ կոդեր (տող առ տող, որ ամեն կանչը տեսնի նախորդ կոդերը)
do $$ declare r record; begin
  for r in select id from shops where code is null loop update shops set code = gen_public_code('S') where id = r.id; end loop;
  for r in select id from firms where code is null loop update firms set code = gen_public_code('F') where id = r.id; end loop;
  for r in select id from auth.users u where not exists (select 1 from user_codes c where c.user_id = u.id) loop
    insert into user_codes (user_id, code) values (r.id, gen_public_code('P'));
  end loop;
end $$;

-- ───────────── 2. Խանութի տեսակ ─────────────
alter table shops add column if not exists kind text;   -- Խանութ, Սրճարան, Ռեստորան, Սուպերմարկետ, Այլ

-- ───────────── 3. Ազատ հաշվետար (աշխատավայր դեռ չունի) ─────────────
create table if not exists freelancers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  kind text not null default 'accountant' check (kind in ('accountant')),
  name text not null,
  phone text,
  created_at timestamptz not null default now()
);
alter table freelancers enable row level security;
drop policy if exists freelancers_own on freelancers;
create policy freelancers_own on freelancers for select to authenticated using (user_id = auth.uid());
grant select on freelancers to authenticated;

-- ───────────── 4. Մենեջերի միանալու հայտ, 48 ժամ հրավեր ─────────────
alter table employees add column if not exists pending boolean not null default false;   -- սպասում է ղեկավարի հաստատմանը
alter table employees add column if not exists invite_expires_at timestamptz;
-- սեփական տողը (նաև սպասող հայտը) միշտ տեսանելի է իրեն
drop policy if exists employees_own on employees;
create policy employees_own on employees for select to authenticated using (user_id = auth.uid());
-- եղած (դեռ չօգտագործված) կոդերը՝ 48 ժամ այսօրվանից
update employees set invite_expires_at = now() + interval '48 hours' where invite_code is not null and invite_expires_at is null;

create or replace function invite_employee(p_name text, p_role employee_role, p_department text default null, p_phone text default null)
returns text language plpgsql security definer set search_path = public as $$
declare
  me employees := (select e from employees e where e.user_id = auth.uid() and e.active limit 1);
  code text;
begin
  if me.id is null or not has_perm('invite', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if p_role = 'admin' then raise exception 'Ղեկավար ավելացնել հնարավոր չէ այստեղից'; end if;
  loop
    code := lpad((floor(random() * 1000000))::int::text, 6, '0');
    exit when not exists (select 1 from employees where invite_code = code);
  end loop;
  insert into employees (firm_id, name, role, department, phone, invite_code, invite_expires_at)
    values (me.firm_id, p_name, p_role, nullif(p_department, ''), nullif(p_phone, ''), code, now() + interval '48 hours');
  return code;
end $$;

-- Կոդով միանալ (արդեն գրանցված օգտատեր)
create or replace function accept_invite(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  e employees;
  fname text;
begin
  if auth.uid() is null then raise exception 'Մուտք գործեք'; end if;
  if exists (select 1 from employees where user_id = auth.uid() and active) then
    raise exception 'Դուք արդեն ֆիրմայի աշխատող եք';
  end if;
  select * into e from employees where invite_code = trim(p_code) and user_id is null;
  if e.id is null then raise exception 'Կոդը սխալ է կամ արդեն օգտագործված'; end if;
  if e.invite_expires_at is not null and e.invite_expires_at < now() then raise exception 'Հրավերի ժամկետը (48 ժամ) անցել է. խնդրեք նորը'; end if;
  update employees set user_id = auth.uid(), invite_code = null, invite_expires_at = null,
    name = coalesce((select name from driver_profiles where user_id = auth.uid()), (select name from freelancers where user_id = auth.uid()), name),
    phone = coalesce(phone, (select phone from driver_profiles where user_id = auth.uid()), (select phone from freelancers where user_id = auth.uid()))
    where id = e.id;
  delete from freelancers where user_id = auth.uid();
  delete from employees where user_id = auth.uid() and pending;   -- այլ ֆիրմայի սպասող հայտը
  select name into fname from firms where id = e.firm_id;
  return fname;
end $$;
grant execute on function accept_invite(text) to authenticated;

-- Գրանցում (SPEC §39–41)
create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  k text := m->>'kind';
  sid uuid;
  fid uuid;
  ds text[] := coalesce(array(select jsonb_array_elements_text(m->'districts')), '{}');
begin
  if k = 'shop' and (coalesce(m->>'name', '') <> '' or coalesce(m->>'legal_name', '') <> '') then
    insert into shops (name, kind, legal_name, tax_id, city, district, address, phone, email, contact_person, lat, lng)
    values (coalesce(nullif(m->>'name', ''), m->>'legal_name'), nullif(m->>'shop_kind', ''), m->>'legal_name', coalesce(m->>'tax_id', ''),
            coalesce(nullif(m->>'city', ''), 'Երևան'), m->>'district', m->>'address', m->>'phone', coalesce(m->>'email', new.email),
            m->>'contact_person', nullif(m->>'lat', '')::double precision, nullif(m->>'lng', '')::double precision)
    returning id into sid;
    insert into shop_members (shop_id, user_id) values (sid, new.id);

  elsif k = 'manager' and coalesce(m->>'name', '') <> '' then
    fid := nullif(m->>'firm_id', '')::uuid;
    if fid is not null and exists (select 1 from firms where id = fid and status <> 'unclaimed') then
      -- գործող ֆիրմա → հայտ, ղեկավարը հաստատում է
      insert into employees (firm_id, user_id, name, role, phone, districts, active, pending)
        values (fid, new.id, m->>'name', 'manager', m->>'phone', ds, false, true);
      perform push_to_users(array(select user_id from employees where firm_id = fid and role = 'admin' and active and user_id is not null),
        m->>'name', '🤝 Ուզում է միանալ որպես մենեջեր', '{}'::jsonb);
    else
      if fid is null or not exists (select 1 from firms where id = fid) then
        -- նոր ֆիրմա կամ «ինքնուրույն եմ» (անունը՝ մենեջերի անունով)
        insert into firms (name, category, status) values (coalesce(nullif(m->>'firm_name', ''), m->>'name'), m->>'category', 'unclaimed')
        returning id into fid;
      end if;
      insert into employees (firm_id, user_id, name, role, phone, districts) values (fid, new.id, m->>'name', 'manager', m->>'phone', ds);
    end if;

  elsif k = 'firm' and coalesce(m->>'firm_name', '') <> '' then
    fid := nullif(m->>'firm_id', '')::uuid;
    if fid is not null and exists (select 1 from firms where id = fid and status = 'unclaimed') then
      insert into firm_claims (firm_id, user_id, data) values (fid, new.id, m);
    else
      insert into firms (name, legal_name, tax_id, address, category, status, verified)
      values (m->>'firm_name', m->>'legal_name', m->>'tax_id', m->>'address', m->>'category', 'active', false)
      returning id into fid;
      insert into employees (firm_id, user_id, name, role, phone) values (fid, new.id, coalesce(m->>'name', 'Ղեկավար'), 'admin', m->>'phone');
    end if;

  elsif k = 'driver' and coalesce(m->>'name', '') <> '' then
    insert into driver_profiles (user_id, name, phone, address, license_categories, vehicle_type, vehicle_model, plate, capacity_kg, refrigerated)
    values (new.id, m->>'name', m->>'phone', m->>'address',
            coalesce(array(select jsonb_array_elements_text(m->'license_categories')), '{}'),
            m->>'vehicle_type', m->>'vehicle_model', m->>'plate', nullif(m->>'capacity_kg', '')::numeric,
            coalesce((m->>'refrigerated')::boolean, false));

  elsif k = 'accountant' and coalesce(m->>'name', '') <> '' then
    insert into freelancers (user_id, kind, name, phone) values (new.id, 'accountant', m->>'name', m->>'phone');

  elsif k = 'employee' and coalesce(m->>'code', '') <> '' then
    update employees set user_id = new.id, invite_code = null, invite_expires_at = null,
      name = coalesce(nullif(m->>'name', ''), name), phone = coalesce(phone, m->>'phone')
      where invite_code = m->>'code' and user_id is null and (invite_expires_at is null or invite_expires_at > now());
    if not found then raise exception 'Հրավերի կոդը սխալ է կամ ժամկետն անցել է (48 ժամ)'; end if;
  end if;
  return new;
end $$;

-- Գրանցումից առաջ՝ կոդը գործո՞ւմ է (միայն այո/ոչ)
create or replace function check_invite_code(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees where invite_code = trim(p_code) and user_id is null and (invite_expires_at is null or invite_expires_at > now()))
$$;
grant execute on function check_invite_code(text) to anon, authenticated;

-- Ղեկավարը հաստատում / մերժում է մենեջերի հայտը
create or replace function answer_join_request(p_employee uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  e employees;
begin
  select * into e from employees where id = p_employee and pending;
  if e.id is null then raise exception 'Հայտը չի գտնվել'; end if;
  if not is_firm_admin(e.firm_id) then raise exception 'Միայն ղեկավարը'; end if;
  if p_accept and exists (select 1 from employees where user_id = e.user_id and active) then
    delete from employees where id = e.id;
    raise exception 'Այս մարդն արդեն այլ ֆիրմայի աշխատող է. հայտը հանվեց';
  end if;
  if p_accept then
    update employees set pending = false, active = true where id = e.id;
  else
    delete from employees where id = e.id;
  end if;
  if e.user_id is not null then
    perform push_to_users(array[e.user_id], (select name from firms where id = e.firm_id),
      case when p_accept then '✅ Ձեզ ընդունեցին ֆիրմա' else 'Հայտը մերժվեց' end, '{}'::jsonb);
  end if;
end $$;
grant execute on function answer_join_request(uuid, boolean) to authenticated;

-- Իմ սպասող հայտը (մենեջեր)
create or replace function my_join_request() returns table (firm_name text)
language sql stable security definer set search_path = public as $$
  select f.name from employees e join firms f on f.id = e.firm_id where e.user_id = auth.uid() and e.pending limit 1
$$;
grant execute on function my_join_request() to authenticated;

-- ───────────── 5. «Աշխատանք». որոնում և չաթ ─────────────
-- Մարդու որոնումներ (կոդով)՝ սահմանափակ (ժամում 30), որ կոդերը հնարավոր չլինի «թերթել»
create table if not exists person_lookups (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  at timestamptz not null default now()
);
create index if not exists person_lookups_user_at on person_lookups (user_id, at);
alter table person_lookups enable row level security;   -- միայն ֆունկցիաներից
-- Խանութ/ֆիրմա՝ անունով կամ կոդով; մարդ՝ միայն ճշգրիտ P- կոդով
create or replace function work_search(q text)
returns table (kind text, id uuid, name text, subtitle text, code text)
language plpgsql volatile security definer set search_path = public as $$
#variable_conflict use_column
declare
  t text := trim(coalesce(q, ''));
  u uuid;
begin
  if auth.uid() is null or length(t) < 2 then return; end if;
  if upper(t) ~ '^P-\d{5}$' then
    if (select count(*) from person_lookups pl where pl.user_id = auth.uid() and pl.at > now() - interval '1 hour') >= 30 then
      raise exception 'Չափից շատ որոնումներ. փորձեք մեկ ժամից';
    end if;
    insert into person_lookups (user_id) values (auth.uid());
    select uc.user_id into u from user_codes uc where uc.code = upper(t);
    if u is null or u = auth.uid() then return; end if;
    return query select 'person'::text, u,
      coalesce((select e.name from employees e where e.user_id = u and e.active limit 1),
               (select d.name from driver_profiles d where d.user_id = u),
               (select fl.name from freelancers fl where fl.user_id = u),
               (select s.contact_person from shop_members sm join shops s on s.id = sm.shop_id where sm.user_id = u limit 1),
               'Օգտատեր'),
      coalesce((select case e.role when 'admin' then 'ղեկավար' when 'manager' then 'մենեջեր' when 'driver' then 'վարորդ' else coalesce(e.department, 'աշխատող') end || ' · ' || f.name
                from employees e join firms f on f.id = e.firm_id where e.user_id = u and e.active limit 1),
               (select 'վարորդ · աշխատավայր չունի' from driver_profiles where user_id = u),
               (select 'հաշվետար · աշխատավայր չունի' from freelancers where user_id = u),
               'խանութ'),
      upper(t);
    return;
  end if;
  return query
    select 'shop'::text, s.id, s.name,
           concat_ws(' · ', lower(coalesce(s.kind, 'խանութ')), coalesce(nullif(s.district, ''), s.city)), s.code
      from shops s
      where s.code = upper(t) or s.name ilike '%' || t || '%'
    union all
    select 'firm'::text, f.id, f.name, 'մատակարար', f.code
      from firms f
      where f.status <> 'unclaimed' and (f.code = upper(t) or f.name ilike '%' || t || '%')
    limit 30;
end $$;
grant execute on function work_search(text) to authenticated;

-- «Աշխատանք»-ից բացված կապեր (կարող են գրել միմյանց)
create table if not exists work_contacts (
  a uuid not null references auth.users(id) on delete cascade,   -- ով բացեց
  b uuid not null references auth.users(id) on delete cascade,   -- ում
  b_name text,
  created_at timestamptz not null default now(),
  primary key (a, b)
);
alter table work_contacts enable row level security;
drop policy if exists work_contacts_read on work_contacts;
create policy work_contacts_read on work_contacts for select to authenticated using (a = auth.uid() or b = auth.uid());
grant select on work_contacts to authenticated;

-- Բացում է չաթը գտնված խանութի (առաջին անդամ), ֆիրմայի (ղեկավար) կամ մարդու հետ
create or replace function work_open_chat(p_kind text, p_id uuid, p_code text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  u uuid;
  nm text;
begin
  if auth.uid() is null then raise exception 'Մուտք գործեք'; end if;
  if p_kind = 'shop' then
    select sm.user_id, s.name into u, nm from shop_members sm join shops s on s.id = sm.shop_id where sm.shop_id = p_id order by sm.user_id limit 1;
  elsif p_kind = 'firm' then
    select e.user_id, f.name || ' · ղեկավար' into u, nm from employees e join firms f on f.id = e.firm_id
      where e.firm_id = p_id and e.role = 'admin' and e.active and e.user_id is not null limit 1;
  elsif p_kind = 'person' then
    -- մարդուն՝ միայն իր կոդով (ոչ թե id-ով)
    select uc.user_id into u from user_codes uc where uc.code = upper(trim(coalesce(p_code, '')));
    if u is not null then
      select ws.name || ' · ' || ws.subtitle into nm from work_search(upper(trim(p_code))) ws limit 1;
    end if;
  end if;
  if u is null then raise exception 'Չի գտնվել'; end if;
  if u = auth.uid() then raise exception 'Չի կարելի գրել ինքներդ ձեզ'; end if;
  insert into work_contacts (a, b, b_name) values (auth.uid(), u, nm) on conflict (a, b) do update set b_name = excluded.b_name;
  return open_chat(u);
end $$;
grant execute on function work_open_chat(text, uuid, text) to authenticated;

create or replace function can_chat(other uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from my_contacts() c where c.user_id = other)
    or exists (select 1 from available_drivers() d where d.user_id = other)
    or exists (select 1 from work_contacts w where (w.a = auth.uid() and w.b = other) or (w.b = auth.uid() and w.a = other))
$$;

create or replace function my_display_name() returns text
language sql stable security definer set search_path = public as $$
  select coalesce(
    (select e.name || ' · ' || f.name from employees e join firms f on f.id = e.firm_id where e.user_id = auth.uid() and e.active limit 1),
    (select s.name from shop_members m join shops s on s.id = m.shop_id where m.user_id = auth.uid() limit 1),
    (select name || ' · վարորդ' from driver_profiles where user_id = auth.uid()),
    (select name || ' · հաշվետար' from freelancers where user_id = auth.uid()),
    (select email from auth.users where id = auth.uid()))
$$;

create or replace function open_chat(other uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  x uuid := least(auth.uid(), other);
  y uuid := greatest(auth.uid(), other);
  cid uuid;
  other_name text;
begin
  if other = auth.uid() then raise exception 'Չի կարելի գրել ինքներդ ձեզ'; end if;
  select id into cid from conversations where a = x and b = y;
  if cid is not null then return cid; end if;
  if not can_chat(other) then raise exception 'Դուք կապ չունեք այս մարդու հետ'; end if;
  select coalesce((select c.name || coalesce(' · ' || c.subtitle, '') from my_contacts() c where c.user_id = other limit 1),
                  (select b_name from work_contacts where a = auth.uid() and b = other),
                  (select name || ' · վարորդ' from driver_profiles where user_id = other),
                  (select name || ' · հաշվետար' from freelancers where user_id = other)) into other_name;
  insert into conversations (a, b, a_name, b_name)
    values (x, y,
            case when x = auth.uid() then my_display_name() else other_name end,
            case when y = auth.uid() then my_display_name() else other_name end)
    returning id into cid;
  return cid;
end $$;

-- ───────────── 6. Աշխատանքի առաջարկ չաթում (job_invites) ─────────────
-- Առաջարկել կարող է ղեկավարը (ցանկացած դեր) կամ մենեջերը (միայն վարորդ); մեկ անգամյա
create or replace function invite_user(p_user uuid, p_role employee_role, p_department text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  me employees := (select e from employees e where e.user_id = auth.uid() and e.active limit 1);
begin
  if me.id is null or me.role not in ('admin', 'manager') then raise exception 'Միայն ղեկավարը կամ մենեջերը'; end if;
  if p_role = 'admin' then raise exception 'Ղեկավար հրավիրել հնարավոր չէ'; end if;
  if me.role = 'manager' and p_role <> 'driver' then raise exception 'Մենեջերը կարող է հրավիրել միայն վարորդ'; end if;
  if exists (select 1 from employees where user_id = p_user and active) then raise exception 'Այս մարդը արդեն ֆիրմայի աշխատող է'; end if;
  if exists (select 1 from shop_members where user_id = p_user) then raise exception 'Սա խանութի հաշիվ է. աշխատանք կարելի է առաջարկել միայն մարդուն (P- կոդով)'; end if;
  if exists (select 1 from job_invites where firm_id = me.firm_id and user_id = p_user and status = 'pending') then raise exception 'Առաջարկն արդեն ուղարկված է'; end if;
  insert into job_invites (firm_id, user_id, role, department, invited_by) values (me.firm_id, p_user, p_role, nullif(p_department, ''), me.id);
  perform push_to_users(array[p_user], (select name from firms where id = me.firm_id), '💼 Առաջարկ աշխատանքի', jsonb_build_object('jobInvite', true));
end $$;
grant execute on function invite_user(uuid, employee_role, text) to authenticated;

create or replace function answer_job_invite(p_invite uuid, p_accept boolean) returns text
language plpgsql security definer set search_path = public as $$
declare
  j job_invites;
  dname text;
  dphone text;
begin
  select * into j from job_invites where id = p_invite and user_id = auth.uid() and status = 'pending';
  if j.id is null then raise exception 'Առաջարկը չի գտնվել'; end if;
  if p_accept then
    if exists (select 1 from employees where user_id = auth.uid() and active) then raise exception 'Դուք արդեն ֆիրմայի աշխատող եք'; end if;
    select coalesce((select name from driver_profiles where user_id = auth.uid()), (select name from freelancers where user_id = auth.uid())),
           coalesce((select phone from driver_profiles where user_id = auth.uid()), (select phone from freelancers where user_id = auth.uid()))
      into dname, dphone;
    insert into employees (firm_id, user_id, name, role, department, phone)
      values (j.firm_id, auth.uid(), coalesce(dname, 'Աշխատող'), j.role, j.department, dphone);
    update job_invites set status = 'declined' where user_id = auth.uid() and status = 'pending' and id <> j.id;
    delete from freelancers where user_id = auth.uid();
    delete from employees where user_id = auth.uid() and pending;
  end if;
  update job_invites set status = case when p_accept then 'accepted' else 'declined' end where id = j.id;
  perform push_to_users(array(select user_id from employees where id = j.invited_by and user_id is not null),
    coalesce(dname, 'Աշխատող'), case when p_accept then '✅ Ընդունեց առաջարկը' else 'Մերժեց առաջարկը' end, '{}'::jsonb);
  return (select name from firms where id = j.firm_id);
end $$;
grant execute on function answer_job_invite(uuid, boolean) to authenticated;

-- Չաթում՝ իմ և այս մարդու միջև առաջարկները (ուղարկված կամ ստացված)
create or replace function chat_job_offers(other uuid)
returns table (id uuid, firm_name text, role employee_role, department text, status text, mine boolean, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select j.id, f.name, j.role, j.department, j.status, false, j.created_at
    from job_invites j join firms f on f.id = j.firm_id join employees e on e.id = j.invited_by
    where j.user_id = auth.uid() and e.user_id = other
  union all
  select j.id, f.name, j.role, j.department, j.status, true, j.created_at
    from job_invites j join firms f on f.id = j.firm_id
    where j.user_id = other and j.firm_id = (my_employee()).firm_id
  order by created_at
$$;
grant execute on function chat_job_offers(uuid) to authenticated;
