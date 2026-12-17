-- SPEC §180. Գիշերային մաքրում՝ որ սերվերը չծանրանա։ Պատվերներն ու վճարումները՝ պահվում են միշտ։
-- Նկարները բազայից ջնջել չի կարելի (storage-ը պաշտպանված է). ուղիները գնում են storage_purge,
-- իսկ «purge-files» ֆունկցիան (Storage API) ջնջում է ֆայլերը։

create table if not exists storage_purge (path text primary key, at timestamptz not null default now());
alter table storage_purge enable row level security;   -- քաղաքականություն չկա. միայն սերվերը
grant select, delete on storage_purge to service_role;  -- purge-files ֆունկցիան

create or replace function _queue_file(p_url text) returns void
language sql security definer set search_path = public as $$
  insert into storage_purge (path) select substring(p_url from '/object/public/media/(.+)$')
  where substring(p_url from '/object/public/media/(.+)$') is not null on conflict do nothing
$$;

create or replace function purge_old_data() returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb := '{}'; n int;
begin
  -- 💬 չաթ՝ 6 ամսից (նկարներով)
  perform _queue_file(photo_url) from messages where created_at < now() - interval '6 months' and photo_url is not null;
  delete from messages where created_at < now() - interval '6 months'; get diagnostics n = row_count; r := r || jsonb_build_object('messages', n);
  -- 🔔 գովազդի դիտումներ/ծանուցումներ, որոնումներ՝ 3 ամսից
  delete from ad_views where day < current_date - 90; get diagnostics n = row_count; r := r || jsonb_build_object('ad_views', n);
  delete from ad_push_log where created_at < now() - interval '3 months'; get diagnostics n = row_count; r := r || jsonb_build_object('ad_push_log', n);
  delete from person_lookups where at < now() - interval '3 months'; get diagnostics n = row_count; r := r || jsonb_build_object('person_lookups', n);
  -- 🚩 լուծված բողոքների նկարները՝ 3 ամսից (բողոքը մնում է)
  perform _queue_file(photo_url) from health_complaints where closed_at < now() - interval '3 months' and photo_url is not null;
  update health_complaints set photo_url = null where closed_at < now() - interval '3 months' and photo_url is not null;
  -- ⏳ ժամկետն անցած կոդեր և չօգտագործված հրավերներ՝ 30 օրից
  delete from director_codes where expires_at < now() - interval '30 days'; get diagnostics n = row_count; r := r || jsonb_build_object('director_codes', n);
  delete from business_staff where user_id is null and archived_at is null and invite_expires_at < now() - interval '30 days';
  get diagnostics n = row_count; r := r || jsonb_build_object('business_invites', n);
  -- ✦ միավորների պատմություն՝ 2 տարուց (Թոփը՝ այս ամիս/տարի)
  delete from score_events where at < now() - interval '2 years'; get diagnostics n = row_count; r := r || jsonb_build_object('score_events', n);
  return r;
end $$;
revoke execute on function purge_old_data() from public, anon, authenticated;
revoke execute on function _queue_file(text) from public, anon, authenticated;

-- 🗄 Արխիվ՝ ինքնաբերաբար 90 օրից (ֆիրմայինն էլ). ձեռքով՝ 30 օրից, ինչպես առաջ
create or replace function purge_archive() returns integer
language plpgsql security definer set search_path = public as $$
declare a archive_items; n int := 0;
begin
  for a in select * from archive_items where deleted_at is null and archived_at < now() - interval '90 days' loop
    perform _purge_item(a); n := n + 1;
  end loop;
  return n;
end $$;
