-- Փուլ 3 (SPEC §45). միավորներ և լևել, 👍/👎 գնահատական, ✓ վահան, ❤ առողջ սնունդ, բողոքներ, ադմինի կարգավորումներ
-- Ենթականեր (kind). 'shop' (shops.id), 'firm' (firms.id), 'user' (auth.users.id՝ մենեջեր, վարորդ, ազատ հաշվետար)
-- Ներքին աշխատողները միավոր չունեն (SPEC §41)։

-- 1. Կարգավորումներ. ադմինը փոխում է բոլոր թվերն ու ցանկերը
create table if not exists platform_settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table platform_settings enable row level security;
drop policy if exists platform_settings_read on platform_settings;
create policy platform_settings_read on platform_settings for select to authenticated using (true);

insert into platform_settings (key, value) values
  ('points', '{"start":1000,"shop_order":10,"shop_payment":5,"shop_late_day":-2,"up":5,"down":-20,"manager_order":10,"manager_new_shop":30,"shield_item":50}'),
  ('levels', '[1500,2500,4000,6000]'),
  ('shield', '{"shop":["phone","logo","gps","tax_id","legal_name"],"firm":["phone","logo","tax_id","legal_name","address","activated"],"manager":["phone","verified_firm"],"driver":["phone","license","vehicle"],"accountant":["phone"]}'),
  ('heart', '{"valid_months":12,"remind_days":30}')
on conflict (key) do nothing;

create or replace function setting_int(p_group text, p_key text) returns int
language sql stable security definer set search_path = public as $$
  select coalesce((select (value ->> p_key)::int from platform_settings where key = p_group), 0)
$$;

create or replace function admin_set_setting(p_key text, p_value jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if p_key not in ('points', 'levels', 'shield', 'heart') then raise exception 'Անհայտ կարգավորում'; end if;
  if p_key = 'levels' and jsonb_typeof(p_value) <> 'array' then raise exception 'Լևելները՝ թվերի ցանկ'; end if;
  if p_key <> 'levels' and jsonb_typeof(p_value) <> 'object' then raise exception 'Սխալ ձևաչափ'; end if;
  update platform_settings set value = p_value, updated_at = now() where key = p_key;
end $$;
revoke execute on function admin_set_setting(text, jsonb) from public, anon;
grant execute on function admin_set_setting(text, jsonb) to authenticated;

-- 2. Միավորներ
create table if not exists scores (
  kind text not null check (kind in ('shop', 'firm', 'user')),
  id uuid not null,
  points int not null default 1000,
  up int not null default 0,
  down int not null default 0,
  shield_override boolean,              -- ադմինը կարող է ձեռքով տալ/հանել վահանը
  updated_at timestamptz not null default now(),
  primary key (kind, id)
);
alter table scores enable row level security;
drop policy if exists scores_read on scores;
create policy scores_read on scores for select to authenticated using (true);   -- լևելն ու 👍 %-ը երևում են բոլորին

create table if not exists score_events (
  id bigint generated always as identity primary key,
  kind text not null,
  subject uuid not null,
  delta int not null,
  reason text not null,                 -- shop_order, shop_payment, shop_late_day, up, down, manager_order, manager_new_shop, shield, admin, reset
  ref text,                             -- կրկնությունից պաշտպանություն (պատվեր, օր, կետ)
  by_user uuid,
  note text,
  at timestamptz not null default now()
);
create unique index if not exists score_events_once on score_events (kind, subject, reason, ref) where ref is not null;
create index if not exists score_events_subject on score_events (kind, subject, at desc);
alter table score_events enable row level security;   -- ուղղակի հասանելիություն չկա, միայն ֆունկցիաներով

-- Ավելացնել միավոր (մեկ անգամ ref-ով)։ p_firm՝ աշխատողի միավորը կրկնվում է նաև ֆիրմայի ընդհանուրում
create or replace function add_points(p_kind text, p_subject uuid, p_reason text, p_ref text, p_delta int, p_firm uuid default null, p_by uuid default null, p_note text default null)
returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if p_subject is null or p_delta is null then return false; end if;
  insert into score_events (kind, subject, delta, reason, ref, by_user, note) values (p_kind, p_subject, p_delta, p_reason, p_ref, p_by, p_note)
    on conflict do nothing;
  get diagnostics n = row_count;
  if n = 0 then return false; end if;
  insert into scores (kind, id, points) values (p_kind, p_subject, setting_int('points', 'start') + p_delta)
    on conflict (kind, id) do update set points = scores.points + p_delta, updated_at = now();
  if p_firm is not null and p_kind = 'user' then
    perform add_points('firm', p_firm, p_reason, case when p_ref is null then null else p_subject::text || ':' || p_ref end, p_delta);
  end if;
  return true;
end $$;
revoke execute on function add_points(text, uuid, text, text, int, uuid, uuid, text) from public, anon, authenticated;

create or replace function level_of(p int) returns int
language sql stable security definer set search_path = public as $$
  select 1 + (select count(*)::int from platform_settings s, jsonb_array_elements_text(s.value) t where s.key = 'levels' and p >= t::int)
$$;

-- 3. Ավտոմատ միավորներ
-- Պատվերը առաքվեց. խանութ +10, մենեջեր +10 (նույն խանութից՝ օրը 1 անգամ), նոր խանութի առաջին պատվեր՝ մենեջեր +30
create or replace function orders_score() returns trigger
language plpgsql security definer set search_path = public as $$
declare mu uuid;
begin
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    perform add_points('shop', new.shop_id, 'shop_order', new.id::text, setting_int('points', 'shop_order'));
    select user_id into mu from employees where id = new.manager_id and role in ('manager', 'admin');
    if mu is not null then
      perform add_points('user', mu, 'manager_order', new.shop_id::text || ':' || current_date, setting_int('points', 'manager_order'), new.firm_id);
      if not exists (select 1 from orders o where o.shop_id = new.shop_id and o.firm_id = new.firm_id and o.status = 'delivered' and o.id <> new.id) then
        perform add_points('user', mu, 'manager_new_shop', new.shop_id::text || ':' || new.firm_id, setting_int('points', 'manager_new_shop'), new.firm_id);
      end if;
    end if;
  end if;
  return null;
end $$;
revoke execute on function orders_score() from public, anon, authenticated;
drop trigger if exists orders_score on orders;
create trigger orders_score after update of status on orders for each row execute function orders_score();

-- Վճարումը հաստատվեց (պարտքը նվազեց). խանութ +5
create or replace function payments_score() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.confirmed_at is not null and (tg_op = 'INSERT' or old.confirmed_at is null) then
    perform add_points('shop', new.shop_id, 'shop_payment', new.id::text, setting_int('points', 'shop_payment'));
  end if;
  return null;
end $$;
revoke execute on function payments_score() from public, anon, authenticated;
drop trigger if exists payments_score on payments;
create trigger payments_score after insert or update of confirmed_at on payments for each row execute function payments_score();

-- Օրական. վճարման ուշացում −2/օր (ամեն ֆիրմայի պարտքի համար), ❤ ժամկետի հիշեցում
create or replace function daily_scores() returns void
language plpgsql security definer set search_path = public as $$
declare r record; d int := setting_int('heart', 'remind_days');
begin
  for r in select * from overdue_debts() x where x.overdue > 0 loop
    perform add_points('shop', r.shop_id, 'shop_late_day', r.firm_id::text || ':' || current_date, setting_int('points', 'shop_late_day'));
  end loop;
  for r in select c.firm_id, p.name from health_certs c join products p on p.id = c.product_id
           where c.status = 'approved' and c.valid_until = current_date + d loop
    perform push_to_users(array(select user_id from employees where firm_id = r.firm_id and role = 'admin' and active and user_id is not null),
      '❤ Որակի թղթի ժամկետը լրանում է', r.name || ' · ' || d || ' օրից։ Ներբեռնեք նորը', jsonb_build_object('firmId', r.firm_id));
  end loop;
end $$;
revoke execute on function daily_scores() from public, anon, authenticated;

-- 4. 👍/👎 գնահատական պատվերից հետո
-- Խանութը՝ մենեջերին և վարորդին, մենեջերը (կամ ղեկավարը)՝ խանութին։ Մեկ անգամ, 👎-ի դեպքում պատճառը պարտադիր է
create table if not exists ratings (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  rater uuid not null,
  kind text not null check (kind in ('shop', 'user')),
  subject uuid not null,
  up boolean not null,
  reason text,
  created_at timestamptz not null default now(),
  unique (order_id, rater, kind, subject)
);
alter table ratings enable row level security;
drop policy if exists ratings_own on ratings;
create policy ratings_own on ratings for select to authenticated using (rater = (select auth.uid()));

-- Ում կարող եմ գնահատել այս պատվերի համար
create or replace function order_rating_targets(p_order uuid)
returns table (kind text, subject uuid, label text, voted boolean, up boolean)
language sql stable security definer set search_path = public as $$
  with o as (select * from orders where id = p_order and status = 'delivered'),
  t as (
    -- խանութի անդամ → մենեջեր և վարորդ
    select 'user'::text as kind, e.user_id as subject, '👔 Մենեջեր՝ ' || e.name as label
      from o join employees e on e.id = o.manager_id
      where e.user_id is not null and e.user_id <> (select auth.uid())
        and exists (select 1 from shop_members m where m.shop_id = o.shop_id and m.user_id = (select auth.uid()))
    union all
    select 'user', e.user_id, '🚗 Վարորդ՝ ' || e.name
      from o join employees e on e.id = o.driver_id
      where e.user_id is not null and e.user_id <> (select auth.uid())
        and exists (select 1 from shop_members m where m.shop_id = o.shop_id and m.user_id = (select auth.uid()))
    union all
    -- ֆիրմայի մենեջեր/ղեկավար → խանութ
    select 'shop', o.shop_id, '🏪 Խանութ՝ ' || s.name
      from o join shops s on s.id = o.shop_id
      where exists (select 1 from employees e where e.user_id = (select auth.uid()) and e.firm_id = o.firm_id and e.active and e.role in ('manager', 'admin'))
  )
  select distinct on (t.kind, t.subject) t.kind, t.subject, t.label, r.id is not null, r.up
  from t left join ratings r on r.order_id = p_order and r.rater = (select auth.uid()) and r.kind = t.kind and r.subject = t.subject
$$;
revoke execute on function order_rating_targets(uuid) from public, anon;
grant execute on function order_rating_targets(uuid) to authenticated;

create or replace function rate(p_order uuid, p_kind text, p_subject uuid, p_up boolean, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if not exists (select 1 from order_rating_targets(p_order) t where t.kind = p_kind and t.subject = p_subject) then
    raise exception 'Չեք կարող գնահատել';
  end if;
  if not p_up and coalesce(trim(p_reason), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  insert into ratings (order_id, rater, kind, subject, up, reason) values (p_order, auth.uid(), p_kind, p_subject, p_up, nullif(trim(p_reason), ''))
    on conflict do nothing;
  if not found then raise exception 'Արդեն գնահատել եք'; end if;
  select firm_id into f from orders where id = p_order;
  perform add_points(p_kind, p_subject, case when p_up then 'up' else 'down' end, p_order::text || ':' || auth.uid(),
    setting_int('points', case when p_up then 'up' else 'down' end), case when p_kind = 'user' then f end, auth.uid(), p_reason);
  update scores set up = up + (case when p_up then 1 else 0 end), down = down + (case when p_up then 0 else 1 end) where kind = p_kind and id = p_subject;
  if p_kind = 'user' then
    update scores set up = up + (case when p_up then 1 else 0 end), down = down + (case when p_up then 0 else 1 end) where kind = 'firm' and id = f;
  end if;
end $$;
revoke execute on function rate(uuid, text, uuid, boolean, text) from public, anon;
grant execute on function rate(uuid, text, uuid, boolean, text) to authenticated;

-- 5. ✓ Վահան. ստուգման ցանկ՝ ըստ դերի (ցանկը՝ կարգավորումներում)
create or replace function user_score_role(u uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from employees where user_id = u and active and not pending and role = 'manager') then 'manager'
    when exists (select 1 from employees where user_id = u and active and role = 'driver') or exists (select 1 from driver_profiles where user_id = u) then 'driver'
    when exists (select 1 from freelancers where user_id = u) then 'accountant'
  end
$$;

create or replace function shield_items(p_kind text, p_id uuid) returns table (item text, done boolean)
language plpgsql stable security definer set search_path = public as $$
declare role text := case when p_kind = 'user' then user_score_role(p_id) else p_kind end;
begin
  if role is null then return; end if;
  return query
  select i.item, case i.item
    when 'phone' then case p_kind
      when 'shop' then exists (select 1 from shops where id = p_id and coalesce(phone, '') <> '')
      when 'firm' then exists (select 1 from firms where id = p_id and coalesce(phone, '') <> '')
      else exists (select 1 from employees where user_id = p_id and coalesce(phone, '') <> '')
        or exists (select 1 from driver_profiles where user_id = p_id and coalesce(phone, '') <> '')
        or exists (select 1 from freelancers where user_id = p_id and coalesce(phone, '') <> '') end
    when 'logo' then case p_kind
      when 'shop' then exists (select 1 from shops where id = p_id and coalesce(logo_url, '') <> '')
      else exists (select 1 from firms where id = p_id and coalesce(logo_url, '') <> '') end
    when 'gps' then exists (select 1 from shops where id = p_id and lat is not null)
    when 'tax_id' then case p_kind
      when 'shop' then exists (select 1 from shops where id = p_id and coalesce(tax_id, '') ~ '^\d{8}$' and tax_id <> '00000000')
      else exists (select 1 from firms where id = p_id and coalesce(tax_id, '') ~ '^\d{8}$') end
    when 'legal_name' then case p_kind
      when 'shop' then exists (select 1 from shops where id = p_id and coalesce(legal_name, '') <> '')
      else exists (select 1 from firms where id = p_id and coalesce(legal_name, '') <> '') end
    when 'address' then exists (select 1 from firms where id = p_id and coalesce(base_address, address, '') <> '')
    when 'activated' then exists (select 1 from firms where id = p_id and verified and status is distinct from 'unclaimed')
    when 'verified_firm' then exists (select 1 from employees e join firms f on f.id = e.firm_id where e.user_id = p_id and e.active and not e.pending and f.verified)
    when 'license' then exists (select 1 from driver_profiles where user_id = p_id and verification_status = 'approved')
    when 'vehicle' then exists (select 1 from driver_profiles where user_id = p_id and coalesce(plate, '') <> '')
    else false end
  from (select jsonb_array_elements_text(value -> role) as item from platform_settings where key = 'shield') i;
end $$;
revoke execute on function shield_items(text, uuid) from public, anon, authenticated;

create or replace function has_shield(p_kind text, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select shield_override from scores where kind = p_kind and id = p_id),
    exists (select 1 from shield_items(p_kind, p_id)) and not exists (select 1 from shield_items(p_kind, p_id) where not done))
$$;
revoke execute on function has_shield(text, uuid) from public, anon, authenticated;

-- Ով կարող է տեսնել ենթակայի ամբողջական քարտը (ցանկ, միավորներ)
create or replace function can_see_score(p_kind text, p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_platform_admin() or case p_kind
    when 'user' then p_id = (select auth.uid())
    when 'shop' then exists (select 1 from shop_members where shop_id = p_id and user_id = (select auth.uid()))
    when 'firm' then is_firm_admin(p_id)
    else false end
$$;
revoke execute on function can_see_score(text, uuid) from public, anon, authenticated;

-- Իմ քարտը. միավորներ, լևել, հաջորդ շեմ, 👍/👎, վահան, ցանկ (+50 ամեն կատարված կետի համար՝ մեկ անգամ)
create or replace function score_card(p_kind text, p_id uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare it record; s scores; nxt int;
begin
  if not can_see_score(p_kind, p_id) then raise exception 'Հասանելի չէ'; end if;
  if p_kind = 'user' and user_score_role(p_id) is null then return null; end if;   -- ներքին աշխատող
  for it in select * from shield_items(p_kind, p_id) where done loop
    perform add_points(p_kind, p_id, 'shield', it.item, setting_int('points', 'shield_item'));
  end loop;
  insert into scores (kind, id, points) values (p_kind, p_id, setting_int('points', 'start')) on conflict do nothing;
  select * into s from scores where kind = p_kind and id = p_id;
  select min(t::int) into nxt from platform_settings x, jsonb_array_elements_text(x.value) t where x.key = 'levels' and t::int > s.points;
  return jsonb_build_object(
    'points', s.points, 'level', level_of(s.points), 'next', nxt, 'up', s.up, 'down', s.down,
    'shield', has_shield(p_kind, p_id), 'override', s.shield_override,
    'role', case when p_kind = 'user' then user_score_role(p_id) else p_kind end,
    'items', coalesce((select jsonb_agg(jsonb_build_object('item', item, 'done', done)) from shield_items(p_kind, p_id)), '[]'));
end $$;
revoke execute on function score_card(text, uuid) from public, anon;
grant execute on function score_card(text, uuid) to authenticated;

-- ՀՎՀՀ փոխելիս՝ սկսում է զրոյից (միավորներ և վահան). վերականգնում՝ ադմինով
create or replace function tax_id_reset() returns trigger
language plpgsql security definer set search_path = public as $$
declare k text := case tg_table_name when 'shops' then 'shop' else 'firm' end;
begin
  if coalesce(old.tax_id, '') <> '' and old.tax_id <> '00000000' and new.tax_id is distinct from old.tax_id then
    delete from score_events where kind = k and subject = new.id;
    delete from scores where kind = k and id = new.id;
    insert into score_events (kind, subject, delta, reason, note) values (k, new.id, 0, 'reset', 'ՀՎՀՀ՝ ' || old.tax_id || ' → ' || coalesce(new.tax_id, ''));
  end if;
  return null;
end $$;
revoke execute on function tax_id_reset() from public, anon, authenticated;
drop trigger if exists shops_tax_reset on shops;
create trigger shops_tax_reset after update of tax_id on shops for each row execute function tax_id_reset();
drop trigger if exists firms_tax_reset on firms;
create trigger firms_tax_reset after update of tax_id on firms for each row execute function tax_id_reset();

-- 6. ❤ Առողջ սնունդ. ամեն ապրանքի համար որակի (լաբորատոր) թուղթ, ադմինը հաստատում է, ժամկետ՝ 1 տարի
create table if not exists health_certs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  firm_id uuid not null references firms(id) on delete cascade,
  photo_url text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'revoked')),
  note text,
  valid_until date,
  submitted_by uuid,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists health_certs_product on health_certs (product_id, status);
alter table health_certs enable row level security;
drop policy if exists health_certs_read on health_certs;
create policy health_certs_read on health_certs for select to authenticated using (can_manage_firm(firm_id) or is_platform_admin());

create or replace function submit_health_cert(p_product uuid, p_photo text) returns void
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  select firm_id into f from products where id = p_product;
  if f is null or not can_manage_firm(f) then raise exception 'Չեք կարող'; end if;
  if coalesce(p_photo, '') = '' then raise exception 'Կցեք թուղթը'; end if;
  delete from health_certs where product_id = p_product and status = 'pending';
  insert into health_certs (product_id, firm_id, photo_url, submitted_by) values (p_product, f, p_photo, auth.uid());
end $$;
revoke execute on function submit_health_cert(uuid, text) from public, anon;
grant execute on function submit_health_cert(uuid, text) to authenticated;

create or replace function decide_health_cert(p_cert uuid, p_approve boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare c health_certs;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  update health_certs set status = case when p_approve then 'approved' else 'rejected' end, note = p_note, decided_at = now(),
    valid_until = case when p_approve then (current_date + make_interval(months => greatest(1, setting_int('heart', 'valid_months'))))::date end
    where id = p_cert and status = 'pending' returning * into c;
  if c.id is null then raise exception 'Հայտը չկա'; end if;
  if p_approve then   -- հին հաստատվածները՝ փոխարինված
    update health_certs set status = 'revoked', note = 'փոխարինված նորով' where product_id = c.product_id and status = 'approved' and id <> c.id;
  end if;
  perform push_to_users(array(select user_id from employees where firm_id = c.firm_id and role = 'admin' and active and user_id is not null),
    case when p_approve then '❤ Որակի թուղթը հաստատված է' else '❤ Որակի թուղթը մերժված է' end,
    (select name from products where id = c.product_id) || coalesce(' · ' || p_note, ''), jsonb_build_object('firmId', c.firm_id));
end $$;
revoke execute on function decide_health_cert(uuid, boolean, text) from public, anon;
grant execute on function decide_health_cert(uuid, boolean, text) to authenticated;

-- Բողոքների հիման վրա ❤-ն հանել (նույնիսկ ժամկետից առաջ)
create or replace function revoke_health(p_product uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare f uuid;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  update health_certs set status = 'revoked', note = p_note, decided_at = now() where product_id = p_product and status = 'approved' returning firm_id into f;
  if f is null then raise exception '❤ չունի'; end if;
  perform push_to_users(array(select user_id from employees where firm_id = f and role = 'admin' and active and user_id is not null),
    '❤ Առողջ սնունդ նշանը հանված է', (select name from products where id = p_product) || ' · ' || p_note, jsonb_build_object('firmId', f));
end $$;
revoke execute on function revoke_health(uuid, text) from public, anon;
grant execute on function revoke_health(uuid, text) to authenticated;

create or replace function is_healthy(p_product uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from health_certs where product_id = p_product and status = 'approved' and valid_until >= current_date)
$$;
grant execute on function is_healthy(uuid) to authenticated;

-- ❤ էջ. բոլոր գործող ❤ ապրանքները (բոլորին տեսանելի)
create or replace function healthy_products()
returns table (product_id uuid, name text, sku text, unit text, price numeric, image_url text, firm_id uuid, firm_name text, valid_until date)
language sql stable security definer set search_path = public as $$
  select p.id, p.name, p.sku, p.unit, p.price, p.image_url, f.id, f.name, c.valid_until
  from health_certs c join products p on p.id = c.product_id join firms f on f.id = p.firm_id
  where c.status = 'approved' and c.valid_until >= current_date
  order by f.name, p.name
$$;
revoke execute on function healthy_products() from public, anon;
grant execute on function healthy_products() to authenticated;

-- Ֆիրմայի ապրանքների ❤ վիճակը (ֆիրմայի էջի համար)
create or replace function firm_health(p_firm uuid)
returns table (product_id uuid, status text, valid_until date, note text)
language sql stable security definer set search_path = public as $$
  select distinct on (c.product_id) c.product_id, c.status, c.valid_until, c.note
  from health_certs c where c.firm_id = p_firm and can_manage_firm(p_firm)
  order by c.product_id, c.created_at desc
$$;
revoke execute on function firm_health(uuid) from public, anon;
grant execute on function firm_health(uuid) to authenticated;

-- Բողոք որակից. ապրանքի արտիկուլով + պատճառ, ընթացք է տալիս ադմինը
create table if not exists health_complaints (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  user_id uuid not null default auth.uid(),
  reason text not null,
  photo_url text,
  status text not null default 'open' check (status in ('open', 'closed')),
  admin_note text,
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
alter table health_complaints enable row level security;
drop policy if exists health_complaints_read on health_complaints;
create policy health_complaints_read on health_complaints for select to authenticated using (user_id = (select auth.uid()) or is_platform_admin());

create or replace function submit_health_complaint(p_sku text, p_reason text, p_photo text default null) returns text
language plpgsql security definer set search_path = public as $$
declare p products;
begin
  if auth.uid() is null then raise exception 'Մուտք գործեք'; end if;
  if coalesce(trim(p_reason), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  if (select count(*) from health_complaints where user_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Օրական առավելագույնը 5 բողոք';
  end if;
  select * into p from products where sku = upper(trim(p_sku));
  if p.id is null then raise exception 'Այդ արտիկուլով ապրանք չկա'; end if;
  insert into health_complaints (product_id, reason, photo_url) values (p.id, trim(p_reason), nullif(p_photo, ''));
  perform push_to_users(array(select user_id from platform_admins), '⚠️ Բողոք որակից', p.name || ' (' || p.sku || ')', '{}'::jsonb);
  return p.name;
end $$;
revoke execute on function submit_health_complaint(text, text, text) from public, anon;
grant execute on function submit_health_complaint(text, text, text) to authenticated;

create or replace function close_health_complaint(p_id uuid, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  update health_complaints set status = 'closed', admin_note = p_note, closed_at = now() where id = p_id;
end $$;
revoke execute on function close_health_complaint(uuid, text) from public, anon;
grant execute on function close_health_complaint(uuid, text) to authenticated;

-- Ադմինի ցանկ. սպասող թղթեր և բաց բողոքներ
create or replace function admin_health_queue() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when is_platform_admin() then jsonb_build_object(
    'certs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'product_id', p.id, 'product', p.name, 'sku', p.sku, 'firm', f.name, 'photo', c.photo_url, 'at', c.created_at) order by c.created_at)
      from health_certs c join products p on p.id = c.product_id join firms f on f.id = c.firm_id where c.status = 'pending'), '[]'),
    'complaints', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'product_id', p.id, 'product', p.name, 'sku', p.sku, 'firm', f.name, 'reason', h.reason,
        'photo', h.photo_url, 'at', h.created_at, 'healthy', is_healthy(p.id),
        'count', (select count(*) from health_complaints x where x.product_id = p.id)) order by h.created_at)
      from health_complaints h join products p on p.id = h.product_id join firms f on f.id = p.firm_id where h.status = 'open'), '[]'))
  end
$$;
revoke execute on function admin_health_queue() from public, anon;
grant execute on function admin_health_queue() to authenticated;

-- 7. Բոլորին տեսանելի նշաններ. «Լևել 4 · 👍 97% · ✓ · ❤»
create or replace function public_badges(p_kind text, p_ids uuid[])
returns table (id uuid, level int, up int, down int, shield boolean, heart boolean)
language sql stable security definer set search_path = public as $$
  select x.id, level_of(coalesce(s.points, setting_int('points', 'start'))), coalesce(s.up, 0), coalesce(s.down, 0),
    has_shield(p_kind, x.id),
    p_kind = 'firm' and exists (select 1 from health_certs c where c.firm_id = x.id and c.status = 'approved' and c.valid_until >= current_date)
  from unnest(p_ids[1:200]) as x(id)
  left join scores s on s.kind = p_kind and s.id = x.id
  where p_kind in ('shop', 'firm', 'user') and (p_kind <> 'user' or user_score_role(x.id) is not null)
$$;
revoke execute on function public_badges(text, uuid[]) from public, anon;
grant execute on function public_badges(text, uuid[]) to authenticated;

-- 8. Ադմին. գտնել կոդով (P-/S-/F-), փոխել միավորները, տալ/հանել վահանը
create or replace function admin_find(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare c text := upper(trim(p_code)); k text; i uuid; n text; ev jsonb;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if c like 'S-%' then select 'shop', id, name into k, i, n from shops where code = c;
  elsif c like 'F-%' then select 'firm', id, name into k, i, n from firms where code = c;
  elsif c like 'P-%' then
    select 'user', u.user_id, coalesce((select name from employees where user_id = u.user_id order by created_at limit 1),
      (select name from driver_profiles where user_id = u.user_id), (select name from freelancers where user_id = u.user_id), c)
      into k, i, n from user_codes u where u.code = c;
  end if;
  if i is null then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('delta', delta, 'reason', reason, 'note', note, 'at', at) order by at desc), '[]') into ev
    from (select * from score_events where kind = k and subject = i order by at desc limit 30) e;
  return jsonb_build_object('kind', k, 'id', i, 'name', n, 'card', score_card(k, i), 'events', ev);
end $$;
revoke execute on function admin_find(text) from public, anon;
grant execute on function admin_find(text) to authenticated;

create or replace function admin_adjust_points(p_kind text, p_id uuid, p_delta int, p_note text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  perform add_points(p_kind, p_id, 'admin', null, p_delta, null, auth.uid(), p_note);
end $$;
revoke execute on function admin_adjust_points(text, uuid, int, text) from public, anon;
grant execute on function admin_adjust_points(text, uuid, int, text) to authenticated;

-- p_value. true՝ տալ, false՝ հանել, null՝ ավտոմատ (ըստ ցանկի)
create or replace function admin_set_shield(p_kind text, p_id uuid, p_value boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  insert into scores (kind, id, points, shield_override) values (p_kind, p_id, setting_int('points', 'start'), p_value)
    on conflict (kind, id) do update set shield_override = p_value, updated_at = now();
  insert into score_events (kind, subject, delta, reason, by_user, note)
    values (p_kind, p_id, 0, 'admin', auth.uid(), 'Վահան՝ ' || coalesce(case when p_value then 'տրված' else 'հանված' end, 'ավտոմատ'));
end $$;
revoke execute on function admin_set_shield(text, uuid, boolean) from public, anon;
grant execute on function admin_set_shield(text, uuid, boolean) to authenticated;

-- Կարդալու իրավունք (տողերը՝ RLS-ով). գրելը՝ միայն ֆունկցիաներով
grant select on platform_settings, scores, ratings, health_certs, health_complaints to authenticated;
revoke insert, update, delete on platform_settings, scores, score_events, ratings, health_certs, health_complaints from anon, authenticated;
revoke select on score_events from anon, authenticated;
