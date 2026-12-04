-- §74 code-review ուղղումներ
-- 1. Արխիվից վերականգնելիս կապը վերադառնում է իր նախկին կարգավիճակին (pending-ը չի դառնում active՝ առանց մատակարարի ընդունման)
alter table shop_firm_links add column if not exists status_before_archive link_status;

create or replace function links_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); r shop_firm_links;
begin
  new.shop_id := old.shop_id;
  new.firm_id := old.firm_id;
  new.initiated_by := old.initiated_by;
  if current_setting('app.partnership', true) = 'on' or (select auth.uid()) is null then return new; end if;
  new.status_before_archive := old.status_before_archive;
  if new.archived_at is distinct from old.archived_at and is_shop_member(old.shop_id) then
    r := old;
    r.archived_at := new.archived_at;
    if new.archived_at is not null then
      if old.archived_at is null then r.status_before_archive := old.status; end if;
      r.status := 'paused';
    else
      r.status := case when old.status = 'paused' then coalesce(old.status_before_archive, 'active') else old.status end;
      r.status_before_archive := null;
    end if;
    return r;
  end if;
  if me.id is null then return old; end if;
  if old.initiated_by = 'firm' and old.status = 'pending' and new.status <> old.status then
    new.status := old.status;
  end if;
  if not is_firm_admin(old.firm_id) then
    if not (old.status = 'pending' and new.status = 'active' and has_perm('shops_new', old.firm_id)
            and (new.manager_id = me.id or me.role <> 'manager')) then
      new.status := old.status;
      new.manager_id := old.manager_id;
    end if;
    if not has_perm('shop_terms', old.firm_id) then
      new.discount_pct := old.discount_pct;
      new.credit_limit := old.credit_limit;
      new.payment_days := old.payment_days;
    end if;
    if not has_perm('blacklist', old.firm_id) then
      new.blocked := old.blocked;
    end if;
    if not has_perm('lines', old.firm_id) and not has_perm('shop_terms', old.firm_id) then
      new.line_id := old.line_id;
    end if;
  end if;
  if new.line_id is not null and not exists (select 1 from lines where id = new.line_id and firm_id = old.firm_id) then
    raise exception 'Գիծը չի պատկանում այս ֆիրմային';
  end if;
  return new;
end $$;

-- 2. 🙈 Թաքնված հարցմանը մատակարարը կարող է առաջարկ անել (հում աղյուսակից այն չի երևում, ստուգումը՝ ֆունկցիայով)
create or replace function _request_open(p_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from supply_requests where id = p_id and status = 'open')
$$;
revoke execute on function _request_open(uuid) from public, anon;
grant execute on function _request_open(uuid) to authenticated;

drop policy if exists supply_offers_write on supply_offers;
create policy supply_offers_write on supply_offers for insert to authenticated with check (
  firm_id = (select (my_employee()).firm_id) and employee_id = (select (my_employee()).id)
  and _request_open(request_id));
