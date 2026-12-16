-- SPEC §170. 🚩 Բողոք / 📱 ծրագրի խնդիր. նույն «Բողոքներ»-ը, ապրանքը՝ ոչ պարտադիր, գրում է ցանկացած դեր.
-- գնում է միայն հարթակի ադմինին (admin_health_queue → 'issues'), մատակարարը չի տեսնում։
alter table health_complaints alter column product_id drop not null;
alter table health_complaints add column if not exists place text;

-- նկարը՝ media/user/<uid>/… (ոչ խանութի և ոչ ֆիրմայի ղեկավարի համար)
drop policy if exists media_user_write on storage.objects;
create policy media_user_write on storage.objects for insert to authenticated
  with check (bucket_id = 'media' and (storage.foldername(name))[1] = 'user' and (storage.foldername(name))[2] = (select auth.uid())::text);

create or replace function submit_app_issue(p_text text, p_photo text, p_place text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Մուտք գործեք'; end if;
  if coalesce(trim(p_text), '') = '' then raise exception 'Գրեք խնդիրը'; end if;
  if (select count(*) from health_complaints where user_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Օրական առավելագույնը 5 բողոք';
  end if;
  insert into health_complaints (product_id, shop_id, reason, photo_url, place)
  values (null, (select shop_id from shop_members where user_id = auth.uid() limit 1), left(trim(p_text), 2000), nullif(trim(p_photo), ''), left(p_place, 200));
  perform push_to_users(array(select user_id from platform_admins), '📱 Խնդիր ծրագրից', left(trim(p_text), 120), '{}'::jsonb);
end $$;
revoke execute on function submit_app_issue(text, text, text) from public, anon;
grant execute on function submit_app_issue(text, text, text) to authenticated;

-- ադմինի ցանկում՝ առանձին 'issues' (ապրանք չունեցողները), ով է գրել
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('admin_health_queue()'::regprocedure); d0 := d;
  d := replace(d, '''blocked'', coalesce(', '''issues'', coalesce((select jsonb_agg(jsonb_build_object(''id'', h.id, ''reason'', h.reason, ''photo'', h.photo_url, ''at'', h.created_at, ''place'', h.place,
        ''who'', coalesce((select raw_user_meta_data->>''name'' from auth.users where id = h.user_id), ''''), ''email'', (select email from auth.users where id = h.user_id),
        ''shop'', (select name from shops where id = h.shop_id)) order by h.created_at)
      from health_complaints h where h.product_id is null and h.status = ''open''), ''[]''),
    ''blocked'', coalesce(');
  if d = d0 then raise exception 'admin_health_queue: patch failed'; end if;
  execute d;
end $$;
