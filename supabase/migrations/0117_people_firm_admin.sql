-- SPEC §120. Դատարկ հաշիվ, ֆիրմայի փակում, մենեջերի խանութների պատմություն, պահեստ՝ ինքը գույքագրում,
-- ղեկավարի «🔒 ինչ կարող եք փակել», ադմին՝ ապրանքի արգելափակում, մատակարարի ժամանակավոր փակում, գրանցման արգելք

-- 1) Ինքը բացած (ղեկավար չունեցող) ֆիրմայի միակ մենեջերը՝ «Դուրս գալ»-ի փոխարեն «Փակել ֆիրման»
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('_leave_firm(uuid)'::regprocedure); d0 := d;
  d := replace(d, $x$  update employees set active = false, left_at = now()$x$,
    $x$  if e.role = 'manager' and (select archived_at from firms where id = e.firm_id) is null
     and not exists (select 1 from employees where firm_id = e.firm_id and active and id <> e.id and role in ('admin', 'manager')) then
    raise exception 'Դուք ֆիրմայի միակ մենեջերն եք. «🗄 Փակել ֆիրման» կամ նախ հրավիրեք ուրիշ մենեջեր';
  end if;
  update employees set active = false, left_at = now()$x$);
  if d = d0 then raise exception '_leave_firm: patch failed'; end if;
  execute d;
end $$;

-- 🗄 Փակել ֆիրման. ղեկավարը կամ ղեկավար չունեցող ֆիրմայի մենեջերը. ֆիրման՝ արխիվ, աշխատողների հաշիվները մնում են (դատարկ)
create or replace function close_my_firm(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); f firms;
begin
  if not check_my_code(p_code) then raise exception 'Կոդը սխալ է'; end if;
  if me.id is null then raise exception 'Դուք ֆիրմայի աշխատող չեք'; end if;
  if not (me.role = 'admin' or (me.role = 'manager' and not firm_has_admin(me.firm_id))) then raise exception 'Ֆիրման փակում է ղեկավարը'; end if;
  select * into f from firms where id = me.firm_id;
  perform push_to_users(array(select m.user_id from shop_members m join shop_firm_links l on l.shop_id = m.shop_id where l.firm_id = f.id and l.archived_at is null),
    f.name, '🗄 Մատակարարը փակվեց. պատմությունն ու պարտքերը մնում են', jsonb_build_object('firmId', f.id));
  perform push_to_users(array(select user_id from employees where firm_id = f.id and active and user_id is not null and id <> me.id),
    f.name, '🗄 Ֆիրման փակվեց. ձեր հաշիվը մնում է', '{}'::jsonb);
  update shop_firm_links set status_before_archive = status, archived_at = now(), status = 'paused' where firm_id = f.id and archived_at is null;
  update products set archived_at = now() where firm_id = f.id and archived_at is null;
  update firms set archived_at = now() where id = f.id;
  update employees set active = false, left_at = now(), former_user_id = user_id, user_id = null where firm_id = f.id and active;
end $$;
revoke execute on function close_my_firm(text) from public, anon;
grant execute on function close_my_firm(text) to authenticated;

-- 2) 🏪 Մենեջերի խանութների պատմություն՝ իրենն է (մնում է ֆիրմայից դուրս գալուց հետո)
create table if not exists manager_shop_history (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  shop_id uuid not null references shops (id) on delete cascade,
  firm_id uuid references firms (id) on delete set null,
  firm_name text not null,
  since timestamptz not null default now(),
  until timestamptz
);
create index if not exists manager_shop_history_user_idx on manager_shop_history (user_id, since desc);
create index if not exists manager_shop_history_shop_idx on manager_shop_history (shop_id);
alter table manager_shop_history enable row level security;
grant select on manager_shop_history to authenticated;
create policy manager_shop_history_read on manager_shop_history for select to authenticated using (user_id = (select auth.uid()));

create or replace function links_manager_history() returns trigger
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  if tg_op = 'UPDATE' and new.manager_id is not distinct from old.manager_id and new.archived_at is not distinct from old.archived_at then return new; end if;
  if tg_op = 'UPDATE' then
    update manager_shop_history set until = now() where shop_id = new.shop_id and firm_id = new.firm_id and until is null
      and (new.manager_id is distinct from old.manager_id or new.archived_at is not null);
  end if;
  if new.manager_id is not null and new.archived_at is null and (tg_op = 'INSERT' or new.manager_id is distinct from old.manager_id) then
    u := (select coalesce(user_id, former_user_id) from employees where id = new.manager_id);
    if u is not null then
      insert into manager_shop_history (user_id, shop_id, firm_id, firm_name) values (u, new.shop_id, new.firm_id, (select name from firms where id = new.firm_id));
    end if;
  end if;
  return new;
end $$;
revoke execute on function links_manager_history() from public, anon, authenticated;
drop trigger if exists links_manager_history on shop_firm_links;
create trigger links_manager_history after insert or update on shop_firm_links for each row execute function links_manager_history();
-- եղածները
insert into manager_shop_history (user_id, shop_id, firm_id, firm_name, since)
  select e.user_id, l.shop_id, l.firm_id, f.name, l.created_at from shop_firm_links l join employees e on e.id = l.manager_id join firms f on f.id = l.firm_id
  where l.archived_at is null and e.user_id is not null
    and not exists (select 1 from manager_shop_history h where h.user_id = e.user_id and h.shop_id = l.shop_id and h.firm_id = l.firm_id);

-- միայն անուն, կոդ, թաղամաս, ֆիրմա, ամսաթվեր (գներ / պարտքեր՝ ոչ)
create or replace function my_shop_history() returns table (shop_id uuid, name text, code text, district text, firm_name text, since timestamptz, until timestamptz)
language sql stable security definer set search_path = public as $$
  select s.id, s.name, s.code, s.district, h.firm_name, h.since, h.until
  from manager_shop_history h join shops s on s.id = h.shop_id
  where h.user_id = (select auth.uid()) order by h.until is not null, h.since desc
$$;
revoke execute on function my_shop_history() from public, anon;
grant execute on function my_shop_history() to authenticated;

-- 3) Դատարկ հաշիվ՝ «➕ Բացել իմ ֆիրման / խանութը»
create or replace function start_my_place(p_kind text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid(); fid uuid; sid uuid; nm text := trim(p_name);
  person text := coalesce((select name from employees where former_user_id = uid order by left_at desc nulls last limit 1), nm);
begin
  if uid is null or coalesce(nm, '') = '' then raise exception 'Գրեք անունը'; end if;
  if exists (select 1 from employees where user_id = uid and active) or exists (select 1 from shop_members where user_id = uid) then
    raise exception 'Դուք արդեն կցված եք ֆիրմայի կամ խանութի';
  end if;
  if p_kind = 'firm' then
    insert into firms (name, status) values (nm, 'unclaimed') returning id into fid;
    insert into employees (firm_id, user_id, name, role) values (fid, uid, person, 'manager');
  elsif p_kind = 'shop' then
    insert into shops (name, tax_id, city, email) values (nm, '', 'Երևան', (select email from auth.users where id = uid)) returning id into sid;
    insert into shop_members (shop_id, user_id) values (sid, uid);
  else
    raise exception 'Ընտրեք՝ ֆիրմա կամ խանութ';
  end if;
end $$;
revoke execute on function start_my_place(text, text) from public, anon;
grant execute on function start_my_place(text, text) to authenticated;

-- 4) 🔒 Ղեկավար՝ «ինչ կարող եք փակել» (լռելյայն ամեն ինչ բաց է)
alter table firms add column if not exists closed text[] not null default '{}'
  check (closed <@ array['manager_invite', 'warehouse_new_product', 'warehouse_undo', 'warehouse_count']);
create or replace function firm_closed(p_firm uuid, p_key text) returns boolean
language sql stable security definer set search_path = public as $$ select exists (select 1 from firms where id = p_firm and p_key = any(closed)) $$;
grant execute on function firm_closed(uuid, text) to authenticated;
create or replace function set_firm_closed(p_key text, p_closed boolean) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null or me.role <> 'admin' then raise exception 'Միայն ղեկավարը'; end if;
  update firms set closed = case when p_closed then array(select distinct unnest(closed || p_key)) else array_remove(closed, p_key) end where id = me.firm_id;
end $$;
revoke execute on function set_firm_closed(text, boolean) from public, anon;
grant execute on function set_firm_closed(text, boolean) to authenticated;

do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('invite_user(uuid, employee_role, text)'::regprocedure); d0 := d;
  d := replace(d, $x$  if p_role = 'admin' then raise exception$x$,
    $x$  if me.role = 'manager' and firm_closed(me.firm_id, 'manager_invite') then raise exception 'Ղեկավարը փակել է մենեջերի հրավերները'; end if;
  if p_role = 'admin' then raise exception$x$);
  if d = d0 then raise exception 'invite_user: patch failed'; end if;
  execute d;
  d := pg_get_functiondef('warehouse_new_product(text, text, numeric, numeric, text)'::regprocedure); d0 := d;
  d := replace(d, $x$  if coalesce(trim(p_name), '') = ''$x$,
    $x$  if firm_closed(me.firm_id, 'warehouse_new_product') and me.role = 'staff' then raise exception 'Ղեկավարը փակել է. նոր ապրանքը՝ մենեջերի միջոցով'; end if;
  if coalesce(trim(p_name), '') = ''$x$);
  if d = d0 then raise exception 'warehouse_new_product: patch failed'; end if;
  execute d;
  d := pg_get_functiondef('undo_stock_move(uuid)'::regprocedure); d0 := d;
  d := replace(d, $x$  if m.kind not in ('in', 'writeoff')$x$,
    $x$  if firm_closed(me.firm_id, 'warehouse_undo') and me.role = 'staff' then raise exception 'Ղեկավարը փակել է չեղարկումը'; end if;
  if m.kind not in ('in', 'writeoff')$x$);
  if d = d0 then raise exception 'undo_stock_move: patch failed'; end if;
  execute d;
  -- 📋 պահեստը ինքն էլ է սկսում գույքագրում («📦 Պահեստ» իրավունքով), եթե ղեկավարը չի փակել
  d := pg_get_functiondef('request_stock_count(text)'::regprocedure); d0 := d;
  d := replace(d, $x$if not can_request_count(me) then$x$,
    $x$if not (can_request_count(me) or (has_perm('stock', me.firm_id) and not firm_closed(me.firm_id, 'warehouse_count'))) then$x$);
  if d = d0 then raise exception 'request_stock_count: patch failed'; end if;
  execute d;
end $$;

-- 5) Ադմին. ⛔ ապրանքի արգելափակում (խանութները չեն տեսնում, ֆիրման չի կարող միացնել)
alter table products add column if not exists blocked_at timestamptz;
alter table products add column if not exists blocked_note text;
create or replace function products_zz_blocked() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.blocked_at is not null then new.in_stock := false; end if;
  return new;
end $$;
drop trigger if exists products_zz_blocked on products;
create trigger products_zz_blocked before insert or update on products for each row execute function products_zz_blocked();

create or replace function admin_block_product(p_product uuid, p_block boolean, p_note text default null) returns void
language plpgsql security definer set search_path = public as $$
declare p products := (select p from products p where p.id = p_product);
begin
  if not is_platform_admin() then raise exception 'Միայն ադմինը'; end if;
  if p_block and coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  update products set blocked_at = case when p_block then now() end, blocked_note = case when p_block then trim(p_note) end,
    in_stock = case when p_block then false else in_stock end where id = p_product;
  perform push_to_users(array(select user_id from employees where firm_id = p.firm_id and role in ('admin', 'manager') and active and user_id is not null),
    case when p_block then '⛔ Ապրանքը արգելափակված է' else '✓ Ապրանքը վերականգնված է' end, p.name || coalesce(' · ' || trim(p_note), ''), jsonb_build_object('productId', p.id));
end $$;
revoke execute on function admin_block_product(uuid, boolean, text) from public, anon;
grant execute on function admin_block_product(uuid, boolean, text) to authenticated;

-- ⏸ մատակարարի ժամանակավոր փակում (պատվեր չի ընդունում) և 🚫 նորից գրանցվելու արգելք
alter table firms add column if not exists suspended_until timestamptz;
alter table firms add column if not exists suspended_note text;
create table if not exists signup_blocks (
  id bigint generated always as identity primary key,
  tax_id text,
  email text,
  until timestamptz not null,
  note text,
  created_at timestamptz not null default now()
);
alter table signup_blocks enable row level security;
grant select on signup_blocks to authenticated;
create policy signup_blocks_admin on signup_blocks for select to authenticated using (is_platform_admin());

create or replace function admin_suspend_firm(p_firm uuid, p_days int, p_note text default null, p_block_signup boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare f firms := (select f from firms f where f.id = p_firm);
begin
  if not is_platform_admin() then raise exception 'Միայն ադմինը'; end if;
  if f.id is null then raise exception 'Ֆիրման չգտնվեց'; end if;
  if p_days > 0 and coalesce(trim(p_note), '') = '' then raise exception 'Գրեք պատճառը'; end if;
  update firms set suspended_until = case when p_days > 0 then now() + make_interval(days => p_days) end,
    suspended_note = case when p_days > 0 then trim(p_note) end where id = f.id;
  if p_days > 0 and p_block_signup then
    insert into signup_blocks (tax_id, email, until, note)
      select nullif(f.tax_id, ''), null, now() + make_interval(days => p_days), trim(p_note)
      union all
      select null, u.email, now() + make_interval(days => p_days), trim(p_note)
      from employees e join auth.users u on u.id = e.user_id where e.firm_id = f.id and e.active;
  elsif p_days <= 0 then
    delete from signup_blocks where tax_id = nullif(f.tax_id, '')
      or email in (select u.email from employees e join auth.users u on u.id = e.user_id where e.firm_id = f.id);
  end if;
  perform push_to_users(array(select user_id from employees where firm_id = f.id and active and user_id is not null),
    case when p_days > 0 then '⏸ Ֆիրման ժամանակավոր փակված է' else '✓ Ֆիրման նորից բաց է' end, coalesce(trim(p_note), ''), '{}'::jsonb);
end $$;
revoke execute on function admin_suspend_firm(uuid, int, text, boolean) from public, anon;
grant execute on function admin_suspend_firm(uuid, int, text, boolean) to authenticated;

do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('place_order(uuid, uuid, date, jsonb)'::regprocedure); d0 := d;
  d := replace(d, $x$  if l.shop_id is null then raise exception 'Դուք կապված չեք այս մատակարարին'; end if;$x$,
    $x$  if l.shop_id is null then raise exception 'Դուք կապված չեք այս մատակարարին'; end if;
  if (select suspended_until from firms where id = p_firm) > now() then raise exception 'Մատակարարը ժամանակավոր փակ է'; end if;$x$);
  if d = d0 then raise exception 'place_order: patch failed'; end if;
  execute d;
  d := pg_get_functiondef('handle_new_user()'::regprocedure); d0 := d;
  d := replace(d, $x$begin
  if k = 'shop'$x$, $x$begin
  if exists (select 1 from signup_blocks b where b.until > now() and (lower(b.email) = lower(new.email) or (b.tax_id is not null and b.tax_id = m->>'tax_id'))) then
    raise exception 'Գրանցումը ժամանակավոր արգելված է';
  end if;
  if k = 'shop'$x$);
  if d = d0 then raise exception 'handle_new_user: patch failed'; end if;
  execute d;
end $$;

-- ադմինի ցուցակ. բողոքներ՝ ֆիրմայով (firm_id, blocked), արգելափակված ապրանքներ, փակված ֆիրմաներ
create or replace function admin_health_queue() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when is_platform_admin() then jsonb_build_object(
    'certs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'product_id', p.id, 'product', p.name, 'sku', p.sku, 'firm', f.name, 'photo', c.photo_url, 'at', c.created_at) order by c.created_at)
      from health_certs c join products p on p.id = c.product_id join firms f on f.id = c.firm_id where c.status = 'pending'), '[]'),
    'complaints', coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'product_id', p.id, 'product', p.name, 'sku', p.sku, 'firm', f.name, 'firm_id', f.id, 'reason', h.reason, 'shop', (select name from shops where id = h.shop_id),
        'photo', h.photo_url, 'at', h.created_at, 'healthy', is_healthy(p.id), 'blocked', p.blocked_at is not null,
        'count', (select count(*) from health_complaints x where x.product_id = p.id)) order by f.name, h.created_at)
      from health_complaints h join products p on p.id = h.product_id join firms f on f.id = p.firm_id where h.status = 'open'), '[]'),
    'blocked', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'product', p.name, 'firm', f.name, 'note', p.blocked_note, 'at', p.blocked_at) order by p.blocked_at desc)
      from products p join firms f on f.id = p.firm_id where p.blocked_at is not null), '[]'),
    'suspended', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'firm', f.name, 'note', f.suspended_note, 'until', f.suspended_until) order by f.suspended_until)
      from firms f where f.suspended_until > now()), '[]'))
  end
$$;
