-- SPEC §141. Ադմինի պարգևը հավելվածում + գովազդային ծանուցումների առանձին խումբ
-- (rewards, my_rewards, reward_seen՝ ադմինի 0500-ից)

-- 1. ⭐ Իմ ֆիրմայի աշխատողների գործող նշանները (թիմի ցուցակի համար)
create or replace function team_badges() returns table (employee_id uuid, badge text)
language plpgsql stable security definer set search_path = public as $$
declare me employees := my_employee();
begin
  if me.id is null then return; end if;
  return query
    select distinct on (e.id) e.id, r.badge from employees e join rewards r on r.kind = 'user' and r.subject = e.user_id
    where e.firm_id = me.firm_id and e.active and r.badge is not null and r.badge_until >= am_today()
    order by e.id, r.created_at desc;
end $$;
revoke execute on function team_badges() from public, anon;
grant execute on function team_badges() to authenticated;

-- 2. 📣 Գովազդային ծանուցումները՝ Android-ի «ads» խմբով (անջատվում է հեռախոսի կարգավորումներում), հավելվածի անջատիչը՝ հանված
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('push_to_users(uuid[], text, text, jsonb)'::regprocedure); d0 := d;
  d := replace(d, $x$'data', payload, 'sound', 'default'))$x$,
    $x$'data', payload, 'sound', 'default', 'channelId', coalesce(payload ->> 'channel', 'default')))$x$);
  if d = d0 then raise exception 'push_to_users: patch failed'; end if;
  execute d;
  d := pg_get_functiondef('send_push_ad(text, text, uuid, text, integer)'::regprocedure); d0 := d;
  d := replace(d, $x$jsonb_build_object('url', case$x$, $x$jsonb_build_object('channel', 'ads', 'url', case$x$);
  if d = d0 then raise exception 'send_push_ad: patch failed'; end if;
  execute d;
  d := pg_get_functiondef('ad_push_targets(uuid, text, text, uuid)'::regprocedure); d0 := d;
  d := replace(d, 'where not s.ad_push_off and s.archived_at is null', 'where s.archived_at is null');
  if d = d0 then raise exception 'ad_push_targets: patch failed'; end if;
  execute d;
end $$;
alter table shops drop column if exists ad_push_off;
