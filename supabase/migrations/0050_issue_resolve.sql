-- ⚠️ Խնդիր → «✓ Լուծված է» (մենեջեր / ֆիրմայի աշխատող). խանութը տեսնում է «✓ Մատակարարը լուծեց»
alter table order_issues add column if not exists resolved_at timestamptz;
alter table order_issues add column if not exists resolved_by text;

create or replace function resolve_issue(p_issue uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  me employees := my_employee();
  i order_issues := (select i from order_issues i where i.id = p_issue);
  o orders := (select o from orders o where o.id = i.order_id);
begin
  if i.id is null or me.id is null or o.firm_id <> me.firm_id then raise exception 'Չի գտնվել'; end if;
  if me.role = 'manager' and o.manager_id <> me.id and firm_has_admin(o.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  update order_issues set resolved_at = now(), resolved_by = me.name where id = p_issue and resolved_at is null;
  perform push_to_users(array(select user_id from shop_members where shop_id = o.shop_id),
    (select name from firms where id = o.firm_id), '✓ Խնդիրը լուծված է', jsonb_build_object('orderId', o.id));
end $$;
revoke execute on function resolve_issue(uuid) from public, anon;
grant execute on function resolve_issue(uuid) to authenticated;
