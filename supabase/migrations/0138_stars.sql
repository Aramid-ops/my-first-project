-- SPEC §142. ⭐ Աստղեր՝ մնում են միշտ. 🗳 գնորդների քվեարկություն (25-ից ամսվա վերջ), ⭐ առաջադրում ադմինին (գովազդային միավորով),
-- 🏆 Թոփ (ամսվա միավորներով, գովազդ չկա)։ Աստղ = պարգև (rewards) նշանով, որը չեղարկված չէ։

-- 1. Պարգևներ. աղյուսակը 0500-ում է (ադմին). տեղական բազայի համար՝ նույնը, + աղբյուր, ամիս, ձայներ, չեղարկում
create table if not exists rewards (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('shop', 'firm', 'user')),
  subject uuid not null,
  message text not null check (length(trim(message)) between 2 and 300),
  badge text check (length(badge) <= 60),
  badge_until date,
  points int not null default 0 check (points >= 0),
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists rewards_subject on rewards (kind, subject, created_at desc);
alter table rewards enable row level security;
revoke all on rewards from public, anon, authenticated;
grant select on rewards to authenticated;
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'rewards' and policyname = 'rewards_read') then
    create policy rewards_read on rewards for select to authenticated using (
      (kind = 'user' and subject = (select auth.uid()))
      or (kind = 'shop' and subject in (select shop_id from shop_members where user_id = (select auth.uid())))
      or (kind = 'firm' and is_firm_admin(subject))
      or is_platform_admin());
  end if;
end $$;
alter table rewards alter column created_by drop not null;   -- քվեարկության պարգևը՝ համակարգից
alter table rewards add column if not exists source text not null default 'admin' check (source in ('admin', 'vote', 'nomination'));
alter table rewards add column if not exists month date;
alter table rewards add column if not exists votes int;
alter table rewards add column if not exists cancelled_at timestamptz;
alter table rewards add column if not exists cancel_note text;
create index if not exists rewards_stars on rewards (kind, subject) where badge is not null and cancelled_at is null;

-- 2. Կարգավորումներ (ադմինը փոխում է). առաջադրման գինը և նվազագույն ձայները
insert into platform_settings (key, value) values ('stars', '{"nominate_price":1000,"min_votes":10}') on conflict (key) do nothing;
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('admin_set_setting(text, jsonb)'::regprocedure); d0 := d;
  d := replace(d, $x$'ads', 'gold')$x$, $x$'ads', 'gold', 'stars')$x$);
  d := replace(d, $x$  if p_key = 'ads' then$x$, $x$  if p_key = 'stars' and exists (select 1 from jsonb_each_text(p_value) where value !~ '^\d+$' or value::int < 1) then
    raise exception 'Թիվը՝ առնվազն 1';
  end if;
  if p_key = 'ads' then$x$);
  if d = d0 or d !~ '''stars''' or d !~ 'առնվազն 1' then raise exception 'admin_set_setting: patch failed'; end if;
  execute d;
end $$;

-- գովազդային միավորից՝ առաջադրում ('star') և դրա վերադարձ
alter table ad_moves drop constraint if exists ad_moves_reason_check;
alter table ad_moves add constraint ad_moves_reason_check check (reason in ('activation', 'topup', 'ad', 'star'));

-- 3. Անուն (ցանկերի և ադմինի համար)
create or replace function _star_name(p_kind text, p_id uuid) returns text
language sql stable security definer set search_path = public as $$
  select case p_kind
    when 'shop' then (select name from shops where id = p_id)
    when 'firm' then (select name from firms where id = p_id)
    else coalesce((select name from employees where user_id = p_id order by active desc, created_at desc limit 1),
                  (select name from driver_profiles where user_id = p_id)) end
$$;
revoke execute on function _star_name(text, uuid) from public, anon, authenticated;

-- ադմինի մատյան (0500), եթե կա
create or replace function _star_log(p_action text, p_kind text, p_id uuid, p_note text, p_data jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if to_regprocedure('_admin_log(text, text, uuid, text, jsonb)') is not null then
    execute 'select _admin_log($1, $2, $3, $4, $5)' using p_action, p_kind, p_id, p_note, p_data;
  end if;
end $$;
revoke execute on function _star_log(text, text, uuid, text, jsonb) from public, anon, authenticated;

-- 4. Աստղերը՝ բոլորին տեսանելի (քանակը և ցանկը). խոսքը՝ միայն իրեն
create or replace function star_list(p_kind text, p_id uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('badge', r.badge, 'source', r.source, 'month', r.month, 'votes', r.votes, 'at', r.created_at,
      'message', case when can_see_score(p_kind, p_id) then r.message end) order by r.created_at desc), '[]')
  from rewards r where r.kind = p_kind and r.subject = p_id and r.badge is not null and r.cancelled_at is null
$$;
revoke execute on function star_list(text, uuid) from public, anon;
grant execute on function star_list(text, uuid) to authenticated;

-- նշանները ցանկերում՝ + աստղերի քանակը
drop function if exists public_badges(text, uuid[]);
create function public_badges(p_kind text, p_ids uuid[])
returns table (id uuid, level int, up int, down int, shield boolean, heart boolean, stars int)
language sql stable security definer set search_path = public as $$
  select x.id, subject_level(p_kind, x.id),
    coalesce(s.up, 0), coalesce(s.down, 0),
    is_verified(p_kind, x.id),
    p_kind = 'firm' and exists (select 1 from health_certs c where c.firm_id = x.id and c.status = 'approved' and c.valid_until >= current_date),
    (select count(*)::int from rewards r where r.kind = p_kind and r.subject = x.id and r.badge is not null and r.cancelled_at is null)
  from unnest(p_ids[1:200]) as x(id)
  left join scores s on s.kind = p_kind and s.id = x.id
  where p_kind in ('shop', 'firm', 'user') and (p_kind <> 'user' or user_score_role(x.id) is not null)
$$;
revoke execute on function public_badges(text, uuid[]) from public, anon;
grant execute on function public_badges(text, uuid[]) to authenticated;

-- թիմի ցանկ. employee_id → աստղեր + վերջին նշանը
drop function if exists team_badges();
create function team_badges() returns table (employee_id uuid, stars int, badge text)
language plpgsql stable security definer set search_path = public as $$
begin
  return query
    select e.id, count(*)::int, (array_agg(r.badge order by r.created_at desc))[1]
    from employees e join rewards r on r.kind = 'user' and r.subject = e.user_id and r.badge is not null and r.cancelled_at is null
    where e.firm_id = (my_employee()).firm_id and e.user_id is not null
    group by e.id;
end $$;
revoke execute on function team_badges() from public, anon;
grant execute on function team_badges() to authenticated;

-- իմ պարգևները. նշանը մնում է միշտ (վերջինը) + աստղերի քանակը
create or replace function my_rewards() returns jsonb
language sql stable security definer set search_path = public as $$
  with mine as (
    select r.* from rewards r where r.cancelled_at is null and (
      (r.kind = 'user' and r.subject = (select auth.uid()))
      or (r.kind = 'shop' and r.subject in (select shop_id from shop_members where user_id = (select auth.uid())))
      or (r.kind = 'firm' and r.subject = (my_employee()).firm_id and is_firm_admin(r.subject)))
  )
  select jsonb_build_object(
    'new', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'message', message, 'badge', badge, 'points', points) order by created_at) from mine where seen_at is null), '[]'),
    'badge', (select badge from mine where badge is not null order by created_at desc limit 1),
    'stars', (select count(*)::int from mine where badge is not null))
$$;
revoke execute on function my_rewards() from public, anon;
grant execute on function my_rewards() to authenticated;

create or replace function reward_seen(p_id uuid) returns void
language sql security definer set search_path = public as $$
  update rewards r set seen_at = now() where r.id = p_id and r.seen_at is null and (
    (r.kind = 'user' and r.subject = (select auth.uid()))
    or (r.kind = 'shop' and r.subject in (select shop_id from shop_members where user_id = (select auth.uid())))
    or (r.kind = 'firm' and is_firm_admin(r.subject)))
$$;
revoke execute on function reward_seen(uuid) from public, anon;
grant execute on function reward_seen(uuid) to authenticated;

-- ադմին. չեղարկել ցանկացած աստղ (օր.՝ արհեստական ձայներ)
create or replace function admin_cancel_reward(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = public as $$
declare r rewards;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if coalesce(length(trim(p_note)), 0) < 2 then raise exception 'Գրեք պատճառը'; end if;
  update rewards set cancelled_at = now(), cancel_note = trim(p_note) where id = p_id and cancelled_at is null returning * into r;
  if r.id is null then raise exception 'Չգտնվեց'; end if;
  perform _star_log('reward_cancel', r.kind, r.subject, p_note, jsonb_build_object('reward', p_id, 'badge', r.badge));
end $$;
revoke execute on function admin_cancel_reward(uuid, text) from public, anon;
grant execute on function admin_cancel_reward(uuid, text) to authenticated;

-- 5. 🗳 Քվեարկություն. խանութը (ցանկացած գնորդ) ամիսը մեկ անգամ՝ իր մատակարարին կամ նրա մենեջերին
create table if not exists star_votes (
  month date not null,
  shop_id uuid not null references shops (id) on delete cascade,
  kind text not null check (kind in ('firm', 'user')),
  subject uuid not null,
  firm_id uuid not null references firms (id) on delete cascade,
  by_user uuid default auth.uid(),
  at timestamptz not null default now(),
  primary key (month, shop_id)
);
create index if not exists star_votes_subject on star_votes (month, kind, subject);
alter table star_votes enable row level security;
revoke all on star_votes from public, anon, authenticated;
grant select on star_votes to authenticated;
drop policy if exists star_votes_read on star_votes;
create policy star_votes_read on star_votes for select to authenticated using (is_shop_member(shop_id) or is_platform_admin());

create table if not exists star_months (month date primary key, closed_at timestamptz not null default now());
alter table star_months enable row level security;
revoke all on star_months from public, anon, authenticated;

create or replace function _vote_open() returns boolean
language sql stable set search_path = public as $$ select extract(day from am_today()) >= 25 $$;

-- ընտրության պատուհան. բաց է՞, քվեարկե՞լ է, թեկնածուներ (ակտիվ կապով ֆիրմաներ + իմ մենեջերը)
create or replace function vote_candidates(p_shop uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m date := date_trunc('month', am_today())::date;
begin
  if not is_shop_member(p_shop) then raise exception 'Հասանելի չէ'; end if;
  return jsonb_build_object(
    'open', _vote_open(),
    'until', (m + interval '1 month' - interval '1 day')::date,
    'voted', (select jsonb_build_object('kind', v.kind, 'subject', v.subject, 'name', _star_name(v.kind, v.subject)) from star_votes v where v.month = m and v.shop_id = p_shop),
    'firms', coalesce((select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.name, 'logo', f.logo_url,
        'manager', case when e.user_id is not null and e.active then jsonb_build_object('id', e.user_id, 'name', e.name) end) order by f.name)
      from shop_firm_links l join firms f on f.id = l.firm_id left join employees e on e.id = l.manager_id
      where l.shop_id = p_shop and l.status = 'active'), '[]'));
end $$;
revoke execute on function vote_candidates(uuid) from public, anon;
grant execute on function vote_candidates(uuid) to authenticated;

create or replace function cast_vote(p_shop uuid, p_kind text, p_subject uuid) returns void
language plpgsql security definer set search_path = public as $$
declare m date := date_trunc('month', am_today())::date; f uuid;
begin
  if not is_shop_member(p_shop) then raise exception 'Հասանելի չէ'; end if;
  if not _vote_open() then raise exception 'Քվեարկությունը բաց է ամեն ամսի 25-ից մինչև ամսվա վերջ'; end if;
  if p_kind = 'firm' then
    select l.firm_id into f from shop_firm_links l where l.shop_id = p_shop and l.firm_id = p_subject and l.status = 'active';
  elsif p_kind = 'user' then
    select l.firm_id into f from shop_firm_links l join employees e on e.id = l.manager_id
      where l.shop_id = p_shop and l.status = 'active' and e.user_id = p_subject and e.active;
  end if;
  if f is null then raise exception 'Կարող եք ընտրել միայն ձեր մատակարարին կամ նրա մենեջերին'; end if;
  insert into star_votes (month, shop_id, kind, subject, firm_id) values (m, p_shop, p_kind, p_subject, f) on conflict do nothing;
  if not found then raise exception 'Այս ամիս արդեն քվեարկել եք'; end if;
end $$;
revoke execute on function cast_vote(uuid, text, uuid) from public, anon;
grant execute on function cast_vote(uuid, text, uuid) to authenticated;

-- ամսվա փակում (ամեն գիշեր). նախորդ ամիսները՝ min_votes և ավելի ձայն ստացածները ստանում են ⭐
create or replace function star_votes_close() returns int
language plpgsql security definer set search_path = public as $$
declare mo record; w record; n int := 0; need int := greatest(setting_int('stars', 'min_votes'), 1);
  names text[] := array['հունվար', 'փետրվար', 'մարտ', 'ապրիլ', 'մայիս', 'հունիս', 'հուլիս', 'օգոստոս', 'սեպտեմբեր', 'հոկտեմբեր', 'նոյեմբեր', 'դեկտեմբեր'];
begin
  for mo in select distinct v.month from star_votes v where v.month < date_trunc('month', am_today())::date
             and not exists (select 1 from star_months s where s.month = v.month) order by 1 loop
    for w in select v.kind, v.subject, count(*)::int c from star_votes v where v.month = mo.month group by 1, 2 having count(*) >= need loop
      insert into rewards (kind, subject, message, badge, source, month, votes, created_by)
      values (w.kind, w.subject,
        format('Գնորդները ձեզ ընտրեցին %s ամսվա լավագույն %s. %s ձայն։ Շնորհակալություն։', names[extract(month from mo.month)::int],
          case w.kind when 'firm' then 'մատակարար' else 'մենեջեր' end, w.c),
        case w.kind when 'firm' then 'Ամսվա լավագույն մատակարար' else 'Ամսվա լավագույն մենեջեր' end,
        'vote', mo.month, w.c, null);
      n := n + 1;
    end loop;
    insert into star_months (month) values (mo.month);
  end loop;
  return n;
end $$;
revoke execute on function star_votes_close() from public, anon, authenticated;

-- 25-ին հիշեցում բոլոր գնորդներին
create or replace function star_vote_remind() returns void
language plpgsql security definer set search_path = public as $$
begin
  perform push_to_users(array(select distinct m.user_id from shop_members m
      where exists (select 1 from shop_firm_links l where l.shop_id = m.shop_id and l.status = 'active')),
    '🗳 Ընտրեք ամսվա լավագույնին',
    'Ձայն տվեք ձեր լավագույն մատակարարին կամ մենեջերին՝ մինչև ամսվա վերջ',
    jsonb_build_object('url', '/shop'));
end $$;
revoke execute on function star_vote_remind() from public, anon, authenticated;

-- ադմին. ով ում ձայն տվեց (արհեստական ձայները նկատելու համար)
create or replace function admin_votes(p_month date default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare m date := coalesce(date_trunc('month', p_month)::date, date_trunc('month', am_today())::date);
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  return jsonb_build_object('month', m, 'min_votes', setting_int('stars', 'min_votes'),
    'totals', coalesce((select jsonb_agg(x order by x.votes desc) from (
        select v.kind, v.subject, _star_name(v.kind, v.subject) as name, (select name from firms where id = (array_agg(v.firm_id))[1]) as firm, count(*)::int as votes,
          (select r.id from rewards r where r.source = 'vote' and r.month = m and r.kind = v.kind and r.subject = v.subject and r.cancelled_at is null) as reward_id
        from star_votes v where v.month = m group by v.kind, v.subject) x), '[]'),
    'votes', coalesce((select jsonb_agg(jsonb_build_object('shop', s.name, 'shop_id', v.shop_id, 'kind', v.kind, 'subject', _star_name(v.kind, v.subject),
        'firm', f.name, 'at', v.at) order by v.at desc)
      from star_votes v join shops s on s.id = v.shop_id join firms f on f.id = v.firm_id where v.month = m), '[]'));
end $$;
revoke execute on function admin_votes(date) from public, anon;
grant execute on function admin_votes(date) to authenticated;

-- 6. ⭐ Առաջադրում ադմինին. տնօրենը՝ իր աշխատողին, ֆիրման՝ իր խանութին. գինը՝ գովազդային միավորից
create table if not exists nominations (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms (id) on delete cascade,
  kind text not null check (kind in ('user', 'shop')),
  subject uuid not null,
  note text check (length(note) <= 300),
  price int not null check (price >= 0),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  decide_note text,
  refunded boolean not null default false,
  reward_id uuid references rewards (id) on delete set null,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index if not exists nominations_firm on nominations (firm_id, created_at desc);
create unique index if not exists nominations_one_pending on nominations (kind, subject) where status = 'pending';
alter table nominations enable row level security;
revoke all on nominations from public, anon, authenticated;
grant select on nominations to authenticated;
drop policy if exists nominations_read on nominations;
create policy nominations_read on nominations for select to authenticated using (can_ads(firm_id) or is_platform_admin());

-- p_subject՝ խանութ (shops.id) կամ աշխատող (employees.id)
create or replace function nominate(p_kind text, p_subject uuid, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); price int := setting_int('stars', 'nominate_price'); bal numeric; nid uuid;
begin
  if me.id is null or not can_ads(me.firm_id) then raise exception 'Առաջադրում է ղեկավարը (ղեկավար չունեցող ֆիրմայում՝ մենեջերը)'; end if;
  if p_kind = 'user' then   -- p_subject՝ աշխատողի id (employees) → user_id
    p_subject := (select user_id from employees where id = p_subject and firm_id = me.firm_id and active and not pending and user_id <> (select auth.uid()));
    if p_subject is null then raise exception 'Կարող եք առաջադրել միայն ձեր աշխատողին (հավելվածում գրանցված)'; end if;
  elsif p_kind = 'shop' then
    if not exists (select 1 from shop_firm_links where firm_id = me.firm_id and shop_id = p_subject and status = 'active') then
      raise exception 'Կարող եք առաջադրել միայն ձեր խանութին';
    end if;
  else raise exception 'Սխալ ընտրություն';
  end if;
  if exists (select 1 from nominations where kind = p_kind and subject = p_subject and status = 'pending') then
    raise exception 'Արդեն առաջադրված է, սպասում է ադմինի որոշմանը';
  end if;
  perform 1 from firms where id = me.firm_id for update;   -- միաժամանակյա ծախս չլինի
  bal := coalesce((select sum(delta) from ad_moves where firm_id = me.firm_id), 0);
  if bal < price then raise exception 'Գովազդային միավորները չեն բավարարում. պետք է %, կա %', price, bal; end if;
  insert into nominations (firm_id, kind, subject, note, price) values (me.firm_id, p_kind, p_subject, nullif(trim(p_note), ''), price) returning id into nid;
  if price > 0 then insert into ad_moves (firm_id, delta, reason) values (me.firm_id, -price, 'star'); end if;
  return nid;
end $$;
revoke execute on function nominate(text, uuid, text) from public, anon;
grant execute on function nominate(text, uuid, text) to authenticated;

-- իմ ֆիրմայի առաջադրումները՝ անուններով
create or replace function my_nominations() returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'name', _star_name(n.kind, n.subject), 'note', n.note, 'price', n.price,
      'status', n.status, 'decide_note', n.decide_note, 'refunded', n.refunded, 'created_at', n.created_at) order by n.created_at desc), '[]')
  from (select * from nominations where firm_id = (my_employee()).firm_id and can_ads(firm_id) order by created_at desc limit 50) n
$$;
revoke execute on function my_nominations() from public, anon;
grant execute on function my_nominations() to authenticated;

-- ադմին. սպասող (և վերջին) առաջադրումները
create or replace function admin_nominations(p_status text default 'pending') returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'kind', n.kind, 'subject', n.subject, 'name', _star_name(n.kind, n.subject),
      'firm_id', n.firm_id, 'firm', f.name, 'note', n.note, 'price', n.price, 'status', n.status, 'decide_note', n.decide_note,
      'refunded', n.refunded, 'created_at', n.created_at, 'decided_at', n.decided_at,
      'stars', (select count(*) from rewards r where r.kind = n.kind and r.subject = n.subject and r.badge is not null and r.cancelled_at is null)) order by n.created_at desc)
    from (select * from nominations where p_status is null or status = p_status order by created_at desc limit 200) n join firms f on f.id = n.firm_id), '[]');
end $$;
revoke execute on function admin_nominations(text) from public, anon;
grant execute on function admin_nominations(text) to authenticated;

-- ադմին. հաստատել (→ ⭐ + 🏆 անիմացիա) կամ մերժել պատճառով. միավորի վերադարձը՝ ադմինի որոշմամբ
create or replace function admin_decide_nomination(p_id uuid, p_approve boolean, p_note text default null, p_refund boolean default false) returns void
language plpgsql security definer set search_path = public as $$
declare n nominations; rid uuid; fname text;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  select * into n from nominations where id = p_id and status = 'pending' for update;
  if n.id is null then raise exception 'Չգտնվեց կամ արդեն որոշված է'; end if;
  fname := (select name from firms where id = n.firm_id);
  if p_approve then
    insert into rewards (kind, subject, message, badge, source, month)
    values (n.kind, n.subject,
      left(format('«%s»-ը ձեզ առաջադրեց, «Մատակարար»-ը հաստատեց։%s', fname, coalesce(' ' || n.note, '')), 300),
      case n.kind when 'user' then 'Ամսվա լավագույն աշխատող' else 'Ամսվա լավագույն խանութ' end,
      'nomination', date_trunc('month', am_today())::date)
    returning id into rid;
    update nominations set status = 'approved', reward_id = rid, decide_note = nullif(trim(p_note), ''), decided_at = now() where id = p_id;
  else
    if coalesce(length(trim(p_note)), 0) < 2 then raise exception 'Գրեք մերժման պատճառը'; end if;
    if p_refund and n.price > 0 then insert into ad_moves (firm_id, delta, reason) values (n.firm_id, n.price, 'star'); end if;
    update nominations set status = 'rejected', decide_note = trim(p_note), refunded = p_refund and n.price > 0, decided_at = now() where id = p_id;
  end if;
  perform _star_log(case when p_approve then 'nomination_approve' else 'nomination_reject' end, n.kind, n.subject, p_note,
    jsonb_build_object('nomination', p_id, 'firm', n.firm_id, 'refund', p_refund));
end $$;
revoke execute on function admin_decide_nomination(uuid, boolean, text, boolean) from public, anon;
grant execute on function admin_decide_nomination(uuid, boolean, text, boolean) to authenticated;

-- 7. 🏆 Թոփ. ամսվա միավորներով առաջին 30-ը + «Դուք՝ N-րդ» (գովազդը չի ազդում)
create index if not exists score_events_kind_at on score_events (kind, at);

create or replace function top_list(p_tab text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  k text := case p_tab when 'shop' then 'shop' when 'firm' then 'firm' when 'manager' then 'user' when 'staff' then 'user' end;
  since timestamptz := date_trunc('month', am_today())::timestamp at time zone 'Asia/Yerevan';
  me_id uuid; rows jsonb; my_place int; my_points int; last int; total int;
begin
  if k is null then raise exception 'Սխալ բաժին'; end if;
  me_id := case p_tab
    when 'shop' then (select m.shop_id from shop_members m where m.user_id = (select auth.uid()) order by
                       (select coalesce(sum(e.delta), 0) from score_events e where e.kind = 'shop' and e.subject = m.shop_id and e.at >= since) desc limit 1)
    when 'firm' then (my_employee()).firm_id
    else (select auth.uid()) end;
  if k = 'user' and (case p_tab when 'manager' then user_score_role(me_id) = 'manager'
                      else user_score_role(me_id) in ('driver', 'staff', 'accountant') end) is not true then me_id := null; end if;
  with t as (
    select x.subject as id, x.p as points, rank() over (order by x.p desc)::int as place from (
      select e.subject, sum(e.delta)::int p from score_events e
      where e.kind = k and e.at >= since and e.reason not in ('shield', 'reset', 'brought')
      group by e.subject having sum(e.delta) > 0) x
    where is_verified(k, x.subject)
      and (k <> 'user' or case p_tab when 'manager' then user_score_role(x.subject) = 'manager'
                                     else user_score_role(x.subject) in ('driver', 'staff', 'accountant') end)
  ), top as (select * from t order by place, points desc limit 30)
  select
    (select coalesce(jsonb_agg(jsonb_build_object('id', top.id, 'place', top.place, 'points', top.points, 'name', _star_name(k, top.id),
        'sub', case when k = 'user' then (select f.name from employees e join firms f on f.id = e.firm_id where e.user_id = top.id and e.active order by e.created_at desc limit 1) end,
        'stars', (select count(*)::int from rewards r where r.kind = k and r.subject = top.id and r.badge is not null and r.cancelled_at is null),
        'me', top.id = me_id) order by top.place, top.points desc), '[]') from top),
    (select place from t where id = me_id), (select points from t where id = me_id),
    (select min(points) from top), (select count(*)::int from t)
    into rows, my_place, my_points, last, total;
  return jsonb_build_object('rows', rows, 'me', case when me_id is not null then
    jsonb_build_object('name', _star_name(k, me_id), 'place', my_place, 'points', coalesce(my_points, 0),
      'need', case when my_place <= 30 then 0 when total < 30 then 1 - least(coalesce(my_points, 0), 0)
                   else last - coalesce(my_points, 0) + 1 end) end);
end $$;
revoke execute on function top_list(text) from public, anon;
grant execute on function top_list(text) to authenticated;
