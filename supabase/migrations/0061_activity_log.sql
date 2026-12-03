-- SPEC §56. «📒 Մատյան». մեկ ժապավեն՝ պատվերներ, վճարումներ, խնդիրներ, արխիվ, աշխատողներ, պահեստի պատվերներ։
-- Միայն կարդալու։ Ով ինչ է տեսնում.
--   ֆիրմայի ղեկավար՝ ամբողջ ֆիրման (նաև աշխատողների մուտք/ելք, արխիվ); մենեջեր՝ իր խանութները; ներքին աշխատող՝ իրեն փոխանցվածն ու իր արածը;
--   վարորդ՝ իր առաքումները; խանութ՝ իրենը; բիզնեսի տնօրեն՝ բոլոր իր խանութներն ու պահեստը։
create or replace function activity_log(p_from timestamptz, p_to timestamptz default now())
returns table (at timestamptz, kind text, icon text, who text, what text, shop text, firm text, order_id uuid)
language sql stable security definer set search_path = public as $$
  with e as (select * from employees where user_id = (select auth.uid()) and active limit 1),
  my_shops as (
    select shop_id as id from shop_members where user_id = (select auth.uid())
    union select s.id from shops s where s.business_id is not null and is_business_owner(s.business_id)),
  vis as (
    select o.* from orders o where o.shop_id in (select id from my_shops)
    union select o.* from orders o, e where o.firm_id = e.firm_id and (
      e.role = 'admin' or (e.role = 'manager' and o.manager_id = e.id) or (e.role = 'driver' and o.driver_id = e.id)
      or (e.role = 'staff' and (o.assignee_id = e.id or exists (select 1 from order_events x where x.order_id = o.id and x.actor_user = (select auth.uid())))))),
  pays as (
    select p.* from payments p where p.shop_id in (select id from my_shops)
    union select p.* from payments p, e where p.firm_id = e.firm_id and (
      e.role = 'admin' or (e.role = 'manager' and exists (select 1 from shop_firm_links l where l.shop_id = p.shop_id and l.firm_id = p.firm_id and l.manager_id = e.id))
      or (e.role = 'staff' and has_perm('payments_view', e.firm_id)))),
  arch as (
    select a.* from archive_items a where a.shop_id in (select id from my_shops)
      or (a.business_id is not null and is_business_owner(a.business_id))
      or exists (select 1 from e where e.role = 'admin' and e.firm_id = a.firm_id))
  -- պատվերների պատմություն
  select ev.at, 'order', '🧾', coalesce(nullif(ev.actor_name, ''), s.name), ev.text, s.name, f.name, v.id
    from vis v join order_events ev on ev.order_id = v.id join shops s on s.id = v.shop_id join firms f on f.id = v.firm_id
    where ev.at between p_from and p_to
  -- վճարումներ
  union all select p.marked_paid_by_shop_at, 'pay', '💳', s.name, 'նշեց վճարում · ' || round(p.amount)::text || ' ֏', s.name, f.name, null
    from pays p join shops s on s.id = p.shop_id join firms f on f.id = p.firm_id where p.marked_paid_by_shop_at between p_from and p_to
  union all select p.confirmed_at, 'pay', '✔️', coalesce((select x.name from employees x where x.id = p.confirmed_by or x.user_id = p.confirmed_by limit 1), f.name),
      'հաստատեց վճարումը · ' || s.name || ' · ' || round(p.amount)::text || ' ֏', s.name, f.name, null
    from pays p join shops s on s.id = p.shop_id join firms f on f.id = p.firm_id where p.confirmed_at between p_from and p_to
  -- խնդիրներ
  union all select i.created_at, 'issue', '⚠️', s.name, 'խնդիր՝ ' || i.kind || coalesce(' · ' || i.qty::text, ''), s.name, f.name, v.id
    from vis v join order_issues i on i.order_id = v.id join shops s on s.id = v.shop_id join firms f on f.id = v.firm_id where i.created_at between p_from and p_to
  union all select i.resolved_at, 'issue', '✔️', coalesce(nullif(i.resolved_by, ''), f.name), 'լուծեց խնդիրը · ' || s.name, s.name, f.name, v.id
    from vis v join order_issues i on i.order_id = v.id join shops s on s.id = v.shop_id join firms f on f.id = v.firm_id where i.resolved_at between p_from and p_to
  -- արխիվ
  union all select a.archived_at, 'archive', '🗄',
      coalesce((select x.name from employees x where x.user_id = a.archived_by or x.former_user_id = a.archived_by limit 1), (select s.name from shops s where s.id = a.shop_id), 'Տնօրեն'),
      'արխիվացրեց «' || a.label || '»', (select s.name from shops s where s.id = a.shop_id), (select f.name from firms f where f.id = a.firm_id), null
    from arch a where a.archived_at between p_from and p_to
  union all select a.deleted_at, 'archive', '🗑', 'Համակարգ', 'ջնջվեց «' || a.label || '»', null, null, null
    from arch a where a.deleted_at between p_from and p_to
  -- աշխատողներ (միայն ղեկավարին)
  union all select x.left_at, 'staff', '🚪', x.name, 'դուրս եկավ ֆիրմայից', null, null, null
    from employees x, e where e.role = 'admin' and x.firm_id = e.firm_id and x.left_at between p_from and p_to
  union all select x.created_at, 'staff', '👋', x.name, 'միացավ ֆիրմային', null, null, null
    from employees x, e where e.role = 'admin' and x.firm_id = e.firm_id and x.invite_code is null and not x.pending and x.created_at between p_from and p_to
  -- պահեստի (ներքին) պատվերներ
  union all select io.created_at, 'order', '📦', s.name, 'պատվիրեց պահեստից · ' || jsonb_array_length(io.items)::text || ' ապրանք', s.name, null, null
    from internal_orders io join shops s on s.id = io.shop_id where io.shop_id in (select id from my_shops) and io.created_at between p_from and p_to
  union all select io.issued_at, 'order', '📦', 'Պահեստ', 'տվեց պատվերը · ' || s.name, s.name, null, null
    from internal_orders io join shops s on s.id = io.shop_id where io.shop_id in (select id from my_shops) and io.issued_at between p_from and p_to
  order by 1 desc
  limit 1000
$$;
revoke execute on function activity_log(timestamptz, timestamptz) from public, anon;
grant execute on function activity_log(timestamptz, timestamptz) to authenticated;
