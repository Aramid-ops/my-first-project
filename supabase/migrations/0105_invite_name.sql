-- SPEC §84. «Ուղարկված է՝ …»՝ դեռ դեր չունեցող մարդու գրանցման անունով (ոչ թե P- կոդով)
create or replace function send_code_invite(p_person text, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := (select auth.uid());
  target uuid;
  info jsonb;
  ok boolean;
begin
  if uid is null then raise exception 'Մուտք գործեք'; end if;
  select user_id into target from user_codes where upper(code) = upper(btrim(p_person));
  if target is null then raise exception 'Այդ կոդով մարդ չկա (կոդը նման է P-12345)'; end if;
  if target = uid then raise exception 'Սա ձեր սեփական կոդն է'; end if;
  ok := exists (select 1 from employees e where e.invite_code = btrim(p_code) and e.user_id is null and has_perm('invite', e.firm_id))
     or exists (select 1 from business_staff bs where bs.invite_code = btrim(p_code) and bs.user_id is null
                and (is_business_owner(bs.business_id) or (business_role(bs.business_id) = 'storekeeper' and bs.role = 'worker')));
  if not ok then raise exception 'Հրավերի կոդը չի գտնվել կամ ձերը չէ'; end if;
  info := _invite_info(p_code);
  if (info->>'expires_at')::timestamptz < now() then raise exception 'Կոդի ժամկետն անցել է. ստացեք նորը'; end if;
  delete from code_invites where user_id = target and invite_code = btrim(p_code) and status = 'pending';
  insert into code_invites (user_id, invite_code, title) values (target, btrim(p_code), info->>'title');
  perform push_to_users(array[target], '📨 Հրավեր', info->>'title', jsonb_build_object('invite', true));
  return coalesce((select name from employees where user_id = target and active limit 1),
                  (select name from freelancers where user_id = target), (select name from driver_profiles where user_id = target),
                  nullif(btrim((select raw_user_meta_data->>'name' from auth.users where id = target)), ''), btrim(p_person));
end $$;
grant execute on function send_code_invite(text, text) to authenticated;
