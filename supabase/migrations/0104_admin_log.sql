-- SPEC §90. 📜 Ադմինի մատյան՝ ով և ում (անուններով)
create or replace function admin_log()
returns table (id bigint, at timestamptz, action text, admin text, target text, note text)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
begin
  perform _admin_only();
  return query
  select a.id, a.at, a.action,
    (select u.email::text from auth.users u where u.id = a.admin_id),
    coalesce((select s.name from shops s where s.id = a.target),
             (select coalesce(u.raw_user_meta_data->>'name', u.email)::text from auth.users u where u.id = a.target)),
    a.note
  from admin_actions a
  order by a.at desc
  limit 200;
end $$;
revoke execute on function admin_log() from public, anon;
grant execute on function admin_log() to authenticated;
