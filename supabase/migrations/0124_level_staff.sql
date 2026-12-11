-- SPEC §125. 2-րդ դիրք աշխատողին՝ առաջին իրական գործը. հաշվապահ՝ գրանցված վճարում, վարորդ՝ առաքում, պահեստ՝ հավաքված պատվեր
create or replace function subject_level(p_kind text, p_id uuid) returns int
language sql stable security definer set search_path = public as $$
  select case
    when not is_verified(p_kind, p_id) then 0
    when coalesce((select gold from scores where kind = p_kind and id = p_id), false) then 3
    when (p_kind = 'shop' and exists (select 1 from orders where shop_id = p_id))
      or (p_kind = 'firm' and exists (select 1 from orders where firm_id = p_id))
      or (p_kind = 'user' and (
            exists (select 1 from score_events where kind = 'user' and subject = p_id
                    and reason not in ('shield', 'up', 'down', 'brought', 'admin', 'reset'))
         or exists (select 1 from employees e where e.user_id = p_id and (
                 exists (select 1 from payments p where p.confirmed_by = e.id and p.undone_at is null)
              or exists (select 1 from orders o where o.status = 'delivered' and (o.driver_id = e.id or e.id = any (o.crew)))
              or exists (select 1 from orders o where o.packed_by = e.id))))) then 2
    else 1 end
$$;
revoke execute on function subject_level(text, uuid) from public, anon, authenticated;
