-- SPEC §67. ↩️ Վերադարձը պահեստում + ✕ խանութը չեղարկում է խնդիրը + ↺ ֆինանսական գործարքի չեղարկում 48 ժամում։
--  • Վարորդի վերցրած ապրանքը (վերադարձ կամ փոխարինում) սպասում է պահեստին. «✓ Ընդունել»՝ մաս-մաս (լավը՝ պահեստ, խոտանը՝ ոչ)։
--    Պարտքը փոխվում է միայն վերադարձից (վարորդի «Վերցրի»), փոխարինումից՝ ոչ։ 24 ժամում չհանձնված → ⚠️ ղեկավարին և մենեջերին։
--  • Խանութը կարող է չեղարկել իր խնդիրը, քանի դեռ մենեջերը չի որոշել։
--  • ↺ Չեղարկել (48 ժամում, միայն ղեկավարը, առանց ղեկավարի՝ ինքնուրույն մենեջերը, պատճառով). վճարման հաստատում, վերադարձի վերցնում,
--    խնդրի որոշում, պահեստի ընդունում, պահեստի շարժ (մուտք, դուրսգրում, գույքագրում)։ Ոչինչ չի ջնջվում՝ գրվում է undo_log-ում և մատյանում։

-- ───────────── 1. Խնդրի նոր վիճակներ և պահեստի դաշտեր ─────────────
alter table order_issues drop constraint if exists order_issues_status_check;
alter table order_issues add constraint order_issues_status_check
  check (status in ('open', 'return', 'rejected', 'picked', 'replace_next', 'replaced', 'resolved', 'cancelled'));
alter table order_issues add column if not exists decided_at timestamptz;      -- մենեջերի որոշման պահը (չեղարկման 48 ժամի համար)
alter table order_issues add column if not exists wh_status text check (wh_status in ('pending', 'done'));
alter table order_issues add column if not exists wh_since timestamptz;        -- երբից է սպասում պահեստին
alter table order_issues add column if not exists wh_good numeric(12, 3);
alter table order_issues add column if not exists wh_bad numeric(12, 3);
alter table order_issues add column if not exists wh_by uuid references employees (id) on delete set null;
alter table order_issues add column if not exists wh_at timestamptz;
alter table order_issues add column if not exists wh_move uuid references stock_moves (id) on delete set null;
alter table order_issues add column if not exists wh_reminded_at timestamptz;
create index if not exists order_issues_wh_idx on order_issues (wh_status) where wh_status = 'pending';
create index if not exists order_issues_wh_by_idx on order_issues (wh_by);
create index if not exists order_issues_wh_move_idx on order_issues (wh_move);

alter table payments add column if not exists undone_at timestamptz;
alter table stock_moves add column if not exists undone_at timestamptz;

-- Որոշման պահը և «տեղում փոխարինված» ապրանքը՝ պահեստին
create or replace function order_issues_track() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.status = 'open' and new.status not in ('open', 'cancelled') then new.decided_at := now(); end if;
  if new.status = 'open' then new.decided_at := null; end if;
  if old.status = 'open' and new.status = 'replaced' and coalesce(new.qty, 0) > 0 and new.wh_status is null then
    new.wh_status := 'pending'; new.wh_since := now();
  end if;
  return new;
end $$;
revoke execute on function order_issues_track() from public, anon, authenticated;
drop trigger if exists order_issues_track on order_issues;
create trigger order_issues_track before update of status on order_issues for each row execute function order_issues_track();

-- Հաջորդ պատվերով փոխարինում. վատ ապրանքը վարորդը բերում է, երբ առաքում է նորը
create or replace function orders_replacement_pickup() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update order_issues set wh_status = 'pending', wh_since = now()
    where replace_order_id = new.id and wh_status is null and coalesce(qty, 0) > 0;
  return null;
end $$;
revoke execute on function orders_replacement_pickup() from public, anon, authenticated;
drop trigger if exists orders_replacement_pickup on orders;
create trigger orders_replacement_pickup after update of status on orders
  for each row when (new.status = 'delivered' and old.status is distinct from 'delivered') execute function orders_replacement_pickup();

-- Վարորդի «Վերցրի». ապրանքը այլևս ինքնաբերաբար պահեստ չի մտնում՝ սպասում է պահեստի «✓ Ընդունել»-ին
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('pick_return(uuid)'::regprocedure); d0 := d;
  d := replace(d, $x$  if exists (select 1 from stock_moves where product_id = i.product_id) then
    insert into stock_moves (firm_id, product_id, qty, kind, order_id, note, employee_id)
      values (o.firm_id, i.product_id, i.qty, 'in', o.id, '↩️ Վերադարձ՝ ' || (select name from shops where id = o.shop_id), me.id);
  end if;$x$, $x$  update order_issues set wh_status = 'pending', wh_since = now() where id = p_issue;$x$);
  if d = d0 then raise exception 'pick_return: patch failed'; end if;
  execute d;
end $$;

-- Պարտքում չեղարկված վճարումները չեն հաշվվում
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('debts()'::regprocedure); d0 := d;
  d := replace(d, $x$    from payments group by 1, 2$x$, $x$    from payments where undone_at is null group by 1, 2$x$);
  if d = d0 then raise exception 'debts: patch failed'; end if;
  execute d;
end $$;

-- ───────────── 2. Խանութը չեղարկում է իր խնդիրը ─────────────
create or replace function cancel_issue(p_issue uuid) returns void
language plpgsql security definer set search_path = public as $$
declare i order_issues := (select i from order_issues i where i.id = p_issue);
  o orders := (select o from orders o where o.id = i.order_id);
begin
  if i.id is null or not exists (select 1 from shop_members where shop_id = o.shop_id and user_id = (select auth.uid())) then raise exception 'Չի գտնվել'; end if;
  if i.status <> 'open' then raise exception 'Մատակարարն արդեն որոշել է'; end if;
  update order_issues set status = 'cancelled', resolved_at = now(), resolved_by = (select name from shops where id = o.shop_id) where id = p_issue;
  perform push_to_users(array(select user_id from employees where id = o.manager_id and user_id is not null),
    (select name from shops where id = o.shop_id), '✕ Խանութը չեղարկեց խնդիրը՝ ' || coalesce((select name from products where id = i.product_id), ''),
    jsonb_build_object('orderId', o.id));
end $$;

-- ───────────── 3. Պահեստը ընդունում է վերադարձը (մաս-մաս) ─────────────
create or replace function pending_returns()
returns table (issue_id uuid, order_id uuid, product_id uuid, product text, unit text, qty numeric, shop text, driver text,
  reason text, note text, is_return boolean, since timestamptz)
language sql stable security definer set search_path = public as $$
  select i.id, o.id, i.product_id, p.name, p.unit::text, i.qty, s.name,
    (select e.name from employees e where e.id = coalesce(i.driver_id, o.driver_id)), i.kind::text, i.note, i.status = 'picked', i.wh_since
  from order_issues i join orders o on o.id = i.order_id join products p on p.id = i.product_id join shops s on s.id = o.shop_id
  where i.wh_status = 'pending' and o.firm_id = (select (my_employee()).firm_id)
    and (select has_perm('stock', o.firm_id))
  order by i.wh_since
$$;

create or replace function receive_return(p_issue uuid, p_good numeric, p_bad numeric) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
  i order_issues := (select i from order_issues i where i.id = p_issue);
  o orders := (select o from orders o where o.id = i.order_id);
  mv uuid;
begin
  if i.id is null or me.id is null or o.firm_id <> me.firm_id or not has_perm('stock', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  if i.wh_status is distinct from 'pending' then raise exception 'Արդեն ընդունված է'; end if;
  if coalesce(p_good, -1) < 0 or coalesce(p_bad, -1) < 0 or p_good + p_bad <> i.qty then
    raise exception 'Լավը + խոտանը պետք է լինի %', trim_scale(i.qty);
  end if;
  -- լավը՝ պահեստ (եթե ապրանքը հաշվառվում է), խոտանը՝ պահեստ չի մտնում
  if p_good > 0 and exists (select 1 from stock_moves where product_id = i.product_id) then
    insert into stock_moves (firm_id, product_id, qty, kind, order_id, note, employee_id)
      values (o.firm_id, i.product_id, p_good, 'in', o.id, '↩️ Վերադարձ՝ ' || (select name from shops where id = o.shop_id), me.id)
      returning id into mv;
  end if;
  update order_issues set wh_status = 'done', wh_good = p_good, wh_bad = p_bad, wh_by = me.id, wh_at = now(), wh_move = mv where id = p_issue;
  insert into order_events (order_id, actor_user, actor_name, text) values (o.id, auth.uid(), me.name,
    '📦 Պահեստը ընդունեց վերադարձը՝ ' || (select name from products where id = i.product_id) || ' · ✓ ' || trim_scale(p_good)::text
    || case when p_bad > 0 then ' · 🗑 խոտան ' || trim_scale(p_bad)::text else '' end);
  perform push_to_users(array(select user_id from employees where id = o.manager_id and user_id is not null and id <> me.id),
    '📦 Վերադարձը պահեստում է', (select name from products where id = i.product_id) || ' · ✓ ' || trim_scale(p_good)::text
    || case when p_bad > 0 then ' · 🗑 ' || trim_scale(p_bad)::text else '' end, jsonb_build_object('orderId', o.id));
end $$;

-- 24 ժամում պահեստ չհանձնված → ⚠️ ղեկավարին և մենեջերին (cron՝ ամեն ժամ)
create or replace function remind_returns() returns void
language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in select i.id, o.firm_id, o.manager_id, p.name pname, s.name sname, i.qty,
             (select e.name from employees e where e.id = coalesce(i.driver_id, o.driver_id)) dname
           from order_issues i join orders o on o.id = i.order_id join products p on p.id = i.product_id join shops s on s.id = o.shop_id
           where i.wh_status = 'pending' and i.wh_reminded_at is null and i.wh_since < now() - interval '24 hours' loop
    perform push_to_users(
      array(select distinct e.user_id from employees e where e.firm_id = r.firm_id and e.active and e.user_id is not null
              and (e.role = 'admin' or e.id = r.manager_id)),
      '⚠️ Վերադարձը պահեստ չի հասել', r.pname || ' × ' || trim_scale(r.qty)::text || ' · ' || r.sname || coalesce(' · վարորդ՝ ' || r.dname, '') || ' · 24 ժամ',
      jsonb_build_object('url', '/firm/stock'));
    update order_issues set wh_reminded_at = now() where id = r.id;
  end loop;
end $$;
revoke execute on function remind_returns() from public, anon, authenticated;

-- ───────────── 4. ↺ Չեղարկում 48 ժամում ─────────────
create table if not exists undo_log (
  id uuid primary key default gen_random_uuid(),
  firm_id uuid not null references firms (id) on delete cascade,
  kind text not null check (kind in ('payment', 'pick', 'decision', 'receive', 'stock')),
  ref_id uuid not null,
  summary text not null,
  reason text not null check (length(reason) between 3 and 300),
  employee_id uuid references employees (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists undo_log_firm_idx on undo_log (firm_id, created_at desc);
create index if not exists undo_log_employee_idx on undo_log (employee_id);
alter table undo_log enable row level security;
drop policy if exists undo_log_read on undo_log;
create policy undo_log_read on undo_log for select to authenticated
  using (firm_id = (select (my_employee()).firm_id) and (select can_request_count(my_employee())));
grant select on undo_log to authenticated;

-- Ինչ կարելի է չեղարկել հիմա (միայն ղեկավարին)
create or replace function undoable_actions()
returns table (kind text, ref_id uuid, at timestamptz, what text, who text)
language sql stable security definer set search_path = public as $$
  with me as (select e from (select my_employee() e) x where can_request_count(x.e)),
  f as (select (e).firm_id id from me),
  lim as (select now() - interval '48 hours' t)
  select 'payment', p.id, p.confirmed_at,
    '💳 Վճարման հաստատում · ' || s.name || ' · ' || trim_scale(round(p.amount))::text || ' ֏',
    (select x.name from employees x where x.id = p.confirmed_by)
    from payments p join shops s on s.id = p.shop_id, lim
    where p.firm_id = (select id from f) and p.confirmed_at > lim.t and p.undone_at is null
  union all
  select 'pick', i.id, i.picked_at,
    '↩️ Վերադարձ վերցված · ' || s.name || ' · ' || pr.name || ' × ' || trim_scale(i.qty)::text || ' · −' || trim_scale(round(coalesce(i.amount, 0)))::text || ' ֏',
    i.resolved_by
    from order_issues i join orders o on o.id = i.order_id join shops s on s.id = o.shop_id join products pr on pr.id = i.product_id, lim
    where o.firm_id = (select id from f) and i.status = 'picked' and i.picked_at > lim.t and i.wh_status is distinct from 'done'
  union all
  select 'decision', i.id, i.decided_at,
    '⚠️ Խնդրի որոշում · ' || s.name || ' · ' || pr.name || ' · ' ||
      case i.status when 'return' then '↩️ վերադարձ' when 'rejected' then '✕ մերժված' when 'replace_next' then '🔄 հաջորդ պատվերին'
                    when 'replaced' then '🔄 տեղում' else '✓ լուծված' end,
    i.resolved_by
    from order_issues i join orders o on o.id = i.order_id join shops s on s.id = o.shop_id join products pr on pr.id = i.product_id, lim
    where o.firm_id = (select id from f) and i.decided_at > lim.t
      and i.status in ('return', 'rejected', 'replace_next', 'replaced', 'resolved') and i.replace_order_id is null and i.wh_status is distinct from 'done'
  union all
  select 'receive', i.id, i.wh_at,
    '📦 Վերադարձի ընդունում · ' || pr.name || ' · ✓ ' || trim_scale(i.wh_good)::text || coalesce(' · 🗑 ' || nullif(trim_scale(i.wh_bad), 0)::text, ''),
    (select x.name from employees x where x.id = i.wh_by)
    from order_issues i join orders o on o.id = i.order_id join products pr on pr.id = i.product_id, lim
    where o.firm_id = (select id from f) and i.wh_status = 'done' and i.wh_at > lim.t
  union all
  select 'stock', m.id, m.created_at,
    case m.kind when 'in' then '📥 Մուտք' when 'writeoff' then '🗑 Դուրսգրում' else '📝 Գույքագրում' end || ' · ' || pr.name || ' · '
      || case when m.qty > 0 then '+' else '' end || trim_scale(m.qty)::text,
    (select x.name from employees x where x.id = m.employee_id)
    from stock_moves m join products pr on pr.id = m.product_id, lim
    where m.firm_id = (select id from f) and m.created_at > lim.t and m.undone_at is null
      and m.kind in ('in', 'writeoff', 'adjust') and m.order_id is null and m.note is distinct from '↺ Չեղարկում'
  order by 3 desc
$$;

create or replace function undo_action(p_kind text, p_id uuid, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee();
  lim timestamptz := now() - interval '48 hours';
  why text := btrim(coalesce(p_reason, ''));
  what text;
  i order_issues; o orders; p payments; m stock_moves;
begin
  if not can_request_count(me) then raise exception 'Չեղարկել կարող է միայն ղեկավարը'; end if;
  if length(why) < 3 then raise exception 'Գրեք պատճառը'; end if;
  select x.what into what from undoable_actions() x where x.kind = p_kind and x.ref_id = p_id;
  if what is null then raise exception 'Չեղարկել հնարավոր չէ (48 ժամն անցել է, արդեն չեղարկված է կամ կախված է հաջորդ քայլից)'; end if;

  if p_kind = 'payment' then
    select * into p from payments where id = p_id;
    update payments set confirmed_at = null, confirmed_by = null, undone_at = now() where id = p_id;
    perform push_to_users(array(select user_id from shop_members where shop_id = p.shop_id), (select name from firms where id = p.firm_id),
      '↺ Վճարման հաստատումը չեղարկվեց · ' || trim_scale(round(p.amount))::text || ' ֏ · ' || why, jsonb_build_object('firmId', p.firm_id));
  elsif p_kind in ('pick', 'decision', 'receive') then
    select * into i from order_issues where id = p_id;
    select * into o from orders where id = i.order_id;
    if p_kind = 'pick' then
      update order_issues set status = 'return', amount = null, picked_at = null, resolved_at = null, wh_status = null, wh_since = null, wh_reminded_at = null
        where id = p_id;
      perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id), (select name from firms where id = o.firm_id),
        '↺ Վերադարձի վերցնումը չեղարկվեց, պարտքը վերականգնվեց · ' || why, jsonb_build_object('orderId', o.id));
    elsif p_kind = 'decision' then
      update order_issues set status = 'open', driver_id = null, reject_reason = null, resolved_at = null, resolved_by = null,
        wh_status = null, wh_since = null, wh_reminded_at = null where id = p_id;
      perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id), (select name from firms where id = o.firm_id),
        '↺ Խնդրի որոշումը չեղարկվեց, խնդիրը նորից բաց է', jsonb_build_object('orderId', o.id));
    else
      if i.wh_move is not null then
        insert into stock_moves (firm_id, product_id, qty, kind, note, employee_id)
          select firm_id, product_id, -qty, 'adjust', '↺ Չեղարկում', me.id from stock_moves where id = i.wh_move;
        update stock_moves set undone_at = now() where id = i.wh_move;
      end if;
      update order_issues set wh_status = 'pending', wh_good = null, wh_bad = null, wh_by = null, wh_at = null, wh_move = null where id = p_id;
    end if;
    insert into order_events (order_id, actor_user, actor_name, text) values (o.id, auth.uid(), me.name, '↺ Չեղարկեց՝ ' || what || ' · ' || why);
  else
    select * into m from stock_moves where id = p_id;
    insert into stock_moves (firm_id, product_id, qty, kind, note, employee_id) values (m.firm_id, m.product_id, -m.qty, 'adjust', '↺ Չեղարկում', me.id);
    update stock_moves set undone_at = now() where id = p_id;
  end if;

  insert into undo_log (firm_id, kind, ref_id, summary, reason, employee_id) values (me.firm_id, p_kind, p_id, what, why, me.id);
end $$;

revoke execute on function cancel_issue(uuid), pending_returns(), receive_return(uuid, numeric, numeric), undoable_actions(),
  undo_action(text, uuid, text) from public, anon;
grant execute on function cancel_issue(uuid), pending_returns(), receive_return(uuid, numeric, numeric), undoable_actions(),
  undo_action(text, uuid, text) to authenticated;

-- ───────────── 5. Մատյանում՝ պահեստի ընդունում և չեղարկումներ ─────────────
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('activity_log(timestamptz, timestamptz)'::regprocedure); d0 := d;
  -- (հեռակա բազայում մեկնաբանությունները չկան՝ փնտրում ենք կոդի տողը)
  d := replace(d, $x$  union all select a.archived_at, 'archive'$x$, $x$  union all select i.wh_at, 'issue', '📦', coalesce((select x.name from employees x where x.id = i.wh_by), f.name),
      'պահեստը ընդունեց վերադարձը · ✓ ' || trim_scale(i.wh_good)::text || coalesce(' · 🗑 ' || nullif(trim_scale(i.wh_bad), 0)::text, ''), s.name, f.name, v.id
    from vis v join order_issues i on i.order_id = v.id join shops s on s.id = v.shop_id join firms f on f.id = v.firm_id where i.wh_at between p_from and p_to
  union all select u.created_at, 'pay', '↺', coalesce((select x.name from employees x where x.id = u.employee_id), f.name),
      'չեղարկեց՝ ' || u.summary || ' · ' || u.reason, null, f.name, null
    from undo_log u join firms f on f.id = u.firm_id, e
    where u.firm_id = e.firm_id and (e.role = 'admin' or (e.role = 'manager' and not firm_has_admin(e.firm_id))) and u.created_at between p_from and p_to
  union all select a.archived_at, 'archive'$x$);
  if d = d0 then raise exception 'activity_log: patch failed'; end if;
  execute d;
end $$;
