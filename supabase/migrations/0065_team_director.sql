-- SPEC §63. 👥 Իմ թիմը և 👑 Տնօրենի կոդ (§62 քայլ 2)
-- Ինքնուրույն մենեջերը (ֆիրմայում ստուգված ղեկավար չկա) տալիս է «տնօրենի կոդ»։ Տնօրենը (կամ անմիջական ղեկավարը)
-- կոդով ուղարկում է ֆիրմայի տվյալները (անուն, ՀՎՀՀ, հասցե, ֆիրմային պատկանող հեռախոս) → firm_claims →
-- մեր ադմինը ստուգում է (/platform) → ֆիրման «✓ Ստուգված» է, տնօրենը՝ ղեկավար։
-- Եթե տնօրենն արդեն ունի ֆիրմա, մենեջերի ֆիրման նրա մոտ դառնում է նոր ճյուղ (կայանված տող, §62)։

-- 1. Կոդերը՝ առանձին աղյուսակում (firms-ը բոլորին տեսանելի է, կոդը՝ ոչ). մուտք՝ միայն ֆունկցիաներով
create table if not exists director_codes (
  firm_id uuid primary key references firms(id) on delete cascade,
  code text not null unique,
  expires_at timestamptz not null,
  created_by uuid references employees(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table director_codes enable row level security;
revoke all on director_codes from anon, authenticated;

-- Մենեջերը ստանում է իր ֆիրմայի տնօրենի կոդը (8 նշան, 7 օր)
create or replace function director_code() returns text
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  c text;
  abc text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
begin
  if me.id is null or me.role <> 'manager' or firm_has_admin(me.firm_id) then
    raise exception 'Տնօրենի կոդ տալիս է միայն ինքնուրույն մենեջերը';
  end if;
  if (select status from firms where id = me.firm_id) <> 'unclaimed' then raise exception 'Ֆիրման արդեն ունի տնօրեն'; end if;
  select code into c from director_codes where firm_id = me.firm_id and expires_at > now();
  if c is not null then return c; end if;
  loop
    c := (select string_agg(substr(abc, 1 + floor(random() * length(abc))::int, 1), '') from generate_series(1, 8));
    exit when not exists (select 1 from director_codes where code = c);
  end loop;
  insert into director_codes (firm_id, code, expires_at, created_by) values (me.firm_id, c, now() + interval '7 days', me.id)
    on conflict (firm_id) do update set code = excluded.code, expires_at = excluded.expires_at, created_by = excluded.created_by, created_at = now();
  return c;
end $$;
revoke execute on function director_code() from public, anon;
grant execute on function director_code() to authenticated;

-- Կոդով՝ ֆիրմայի անունը (գրանցման էջի համար, նաև առանց մուտքի)
create or replace function director_code_firm(p_code text)
returns table (firm_id uuid, name text)
language sql stable security definer set search_path = public as $$
  select f.id, f.name from director_codes d join firms f on f.id = d.firm_id
  where d.code = upper(btrim(p_code)) and d.expires_at > now() and f.status = 'unclaimed'
$$;
revoke execute on function director_code_firm(text) from public;
grant execute on function director_code_firm(text) to anon, authenticated;

-- 2. Տնօրենը (արդեն մուտք գործած) ուղարկում է հայտը կոդով
create or replace function claim_by_director_code(p_code text, p_data jsonb) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := (select auth.uid());
  fid uuid;
  d jsonb;
begin
  if uid is null then raise exception 'Մուտք գործեք'; end if;
  select x.firm_id into fid from director_code_firm(p_code) x;
  if fid is null then raise exception 'Կոդը սխալ է կամ ժամկետն անցել է'; end if;
  if exists (select 1 from employees where firm_id = fid and (user_id = uid or parked_user_id = uid)) then
    raise exception 'Դուք արդեն այս ֆիրմայում եք';
  end if;
  d := jsonb_build_object(
    'firm_name', btrim(coalesce(p_data->>'firm_name', '')), 'legal_name', btrim(coalesce(p_data->>'firm_name', '')),
    'tax_id', regexp_replace(coalesce(p_data->>'tax_id', ''), '\D', '', 'g'), 'address', btrim(coalesce(p_data->>'address', '')),
    'firm_phone', btrim(coalesce(p_data->>'firm_phone', '')), 'name', btrim(coalesce(p_data->>'name', '')),
    'phone', btrim(coalesce(p_data->>'phone', '')), 'via', 'director_code');
  if length(d->>'firm_name') < 2 then raise exception 'Գրեք ֆիրմայի անունը'; end if;
  if length(d->>'tax_id') <> 8 then raise exception 'ՀՎՀՀ-ն՝ 8 թիվ'; end if;
  if length(d->>'address') < 3 then raise exception 'Գրեք ֆիրմայի հասցեն'; end if;
  if length(regexp_replace(d->>'firm_phone', '\D', '', 'g')) < 8 then raise exception 'Գրեք ֆիրմային պատկանող հեռախոսը'; end if;
  if length(d->>'name') < 2 then raise exception 'Գրեք ձեր անունը'; end if;
  delete from firm_claims where firm_id = fid and user_id = uid and status = 'pending';
  insert into firm_claims (firm_id, user_id, data) values (fid, uid, d);
  return (select name from firms where id = fid);
end $$;
revoke execute on function claim_by_director_code(text, jsonb) from public, anon;
grant execute on function claim_by_director_code(text, jsonb) to authenticated;

-- Մենեջերը տեսնում է իր ֆիրմայի վերջին հայտի վիճակը
create or replace function my_firm_claim()
returns table (status text, name text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select c.status, c.data->>'name', c.created_at from firm_claims c
  where c.firm_id = (select (my_employee()).firm_id) and (select (my_employee()).role) = 'manager'
  order by c.created_at desc limit 1
$$;
revoke execute on function my_firm_claim() from public, anon;
grant execute on function my_firm_claim() to authenticated;

-- Նոր հայտ → մենեջերին ծանուցում
create or replace function firm_claims_notify() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform push_to_users(
    array(select coalesce(user_id, parked_user_id) from employees where firm_id = new.firm_id and role = 'manager' and active
            and coalesce(user_id, parked_user_id) is not null),
    '👑 Տնօրենը ուղարկեց հայտը', coalesce(new.data->>'name', '') || ' · ստուգում ենք 24 ժամում', '{}'::jsonb);
  return new;
end $$;
drop trigger if exists firm_claims_notify on firm_claims;
create trigger firm_claims_notify after insert on firm_claims for each row execute function firm_claims_notify();

-- 3. Հաստատում. ֆիրման՝ ստուգված, տվյալները՝ հայտից, տնօրենը՝ ղեկավար (եթե արդեն այլ ֆիրմայում է՝ որպես նոր ճյուղ)
create or replace function decide_firm_claim(p_claim uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = public as $$
declare
  c firm_claims;
  busy boolean;
begin
  if auth.uid() is not null and not exists (select 1 from platform_admins where user_id = auth.uid()) then
    raise exception 'Միայն հարթակի ադմինը';
  end if;
  select * into c from firm_claims where id = p_claim and status = 'pending';
  if c.id is null then raise exception 'Հայտը չի գտնվել'; end if;
  if p_approve then
    update firms set status = 'active', verified = true,
      name = coalesce(nullif(c.data->>'firm_name', ''), name), legal_name = coalesce(nullif(c.data->>'legal_name', ''), legal_name),
      tax_id = coalesce(nullif(c.data->>'tax_id', ''), tax_id), address = coalesce(nullif(c.data->>'address', ''), address),
      phone = coalesce(nullif(c.data->>'firm_phone', ''), phone), category = coalesce(c.data->>'category', category)
      where id = c.firm_id;
    busy := exists (select 1 from employees where user_id = c.user_id);
    insert into employees (firm_id, user_id, parked_user_id, name, role, phone)
      values (c.firm_id, case when busy then null else c.user_id end, case when busy then c.user_id end,
              coalesce(nullif(c.data->>'name', ''), 'Ղեկավար'), 'admin', c.data->>'phone');
    update firm_claims set status = 'rejected', decided_at = now() where firm_id = c.firm_id and status = 'pending' and id <> c.id;
    delete from director_codes where firm_id = c.firm_id;
    perform push_to_users(
      array(select coalesce(user_id, parked_user_id) from employees where firm_id = c.firm_id and role = 'manager' and active
              and coalesce(user_id, parked_user_id) is not null) || c.user_id,
      '✓ Ֆիրման ստուգված է', (select name from firms where id = c.firm_id) || ' · տնօրենը հաստատված է', '{}'::jsonb);
  end if;
  update firm_claims set status = case when p_approve then 'approved' else 'rejected' end, decided_at = now() where id = c.id;
end $$;
revoke execute on function decide_firm_claim(uuid, boolean) from public, anon;
grant execute on function decide_firm_claim(uuid, boolean) to authenticated;

-- 4. Ղեկավարը հաշվվում է, նույնիսկ եթե նա հիմա իր մյուս ճյուղում է (կայանված տող)
create or replace function firm_has_admin(f uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from employees e join firms x on x.id = e.firm_id
                 where e.firm_id = f and e.role = 'admin' and e.active and coalesce(e.user_id, e.parked_user_id) is not null and x.verified)
$$;
