-- SPEC §76 ուղղումներ (code-review).
-- 1) Խանութը վերականգնելիս՝ «listed»-ը վերադառնում է արխիվից առաջվա արժեքին (թաքցվածը մնում է թաքցված)։
-- 2) Աշխատողին հեռացնելիս ճյուղի անդամությունը ջնջվում է միայն եթե այն ստեղծվել է հրավերով։
alter table shops add column if not exists listed_before_archive boolean;
alter table business_staff add column if not exists added_member boolean not null default false;

create or replace function _worker_membership(bs business_staff, p_on boolean) returns void
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if bs.role <> 'worker' or bs.user_id is null or bs.place_id is null then return; end if;
  if p_on then
    insert into shop_members (shop_id, user_id) values (bs.place_id, bs.user_id) on conflict do nothing;
    get diagnostics n = row_count;
    if n > 0 then update business_staff set added_member = true where id = bs.id; end if;
  elsif bs.added_member then
    delete from shop_members where shop_id = bs.place_id and user_id = bs.user_id;
    update business_staff set added_member = false where id = bs.id;
  end if;
end $$;
revoke execute on function _worker_membership(business_staff, boolean) from public, anon, authenticated;

create or replace function _shop_archived() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.archived_at is not null and old.archived_at is null then
    new.listed_before_archive := old.listed; new.listed := false;
  elsif new.archived_at is null and old.archived_at is not null and old.listed_before_archive is not null then
    new.listed := old.listed_before_archive; new.listed_before_archive := null;
  end if;
  return new;
end $$;
drop trigger if exists shops_archived on shops;
create trigger shops_archived before update of archived_at on shops for each row execute function _shop_archived();

create or replace function restore_item(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a archive_items; bs business_staff;
begin
  select * into a from archive_items where id = p_id and deleted_at is null;
  if a.id is null then raise exception 'Չի գտնվել'; end if;
  if not coalesce(_archive_allowed(a.kind, a.ref_id, a.shop_id), false) then raise exception 'Թույլտվություն չունեք'; end if;
  if a.kind = 'product' then update products set archived_at = null where id = a.ref_id;
  elsif a.kind = 'link' then update shop_firm_links set archived_at = null, status = 'active' where shop_id = a.shop_id and firm_id = a.ref_id;
  elsif a.kind = 'staff' then
    update business_staff set archived_at = null where id = a.ref_id returning * into bs;
    perform _worker_membership(bs, true);
  else update shops set archived_at = null where id = a.ref_id;
  end if;
  delete from archive_items where id = p_id;
end $$;
