-- SPEC §137. Պարգևը push-ով չի գնում. մարդը տեսնում է հավելվածում՝ անիմացիայով (my_rewards → reward_seen)
create or replace function admin_reward(p_kind text, p_id uuid, p_message text, p_badge text default null, p_points int default 0) returns uuid
language plpgsql security definer set search_path = public as $$
declare rid uuid; nm text := _admin_name(p_kind, p_id);
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if p_kind not in ('shop', 'firm', 'user') or nm is null then raise exception 'Չգտնվեց'; end if;
  if coalesce(length(trim(p_message)), 0) < 2 then raise exception 'Գրեք խոսքը'; end if;
  if coalesce(p_points, 0) < 0 then raise exception 'Միավորը՝ միայն ավելացնել'; end if;
  insert into rewards (kind, subject, message, badge, badge_until, points)
    values (p_kind, p_id, trim(p_message), nullif(trim(p_badge), ''), case when nullif(trim(p_badge), '') is not null then am_today() + 30 end, coalesce(p_points, 0))
    returning id into rid;
  if coalesce(p_points, 0) > 0 then
    insert into scores (kind, id, points) values (p_kind, p_id, setting_int('points', 'start')) on conflict do nothing;
    update scores set points = points + p_points, updated_at = now() where kind = p_kind and id = p_id;
    insert into score_events (kind, subject, delta, reason, ref, by_user, note) values (p_kind, p_id, p_points, 'admin', 'reward:' || rid, auth.uid(), trim(p_message));
  end if;
  perform _admin_log('reward', p_kind, p_id, p_message, jsonb_build_object('badge', p_badge, 'points', p_points));
  return rid;
end $$;
revoke execute on function admin_reward(text, uuid, text, text, int) from public, anon;
grant execute on function admin_reward(text, uuid, text, text, int) to authenticated;
