-- §71 ուղղում (code-review). վերադարձած աշխատողի բերածը և 1 տարվա ժամկետը՝ նորից (առանց այստեղ վաստակածի); սպասող աշխատողը միավոր չի ստանում
create or replace function employees_brought() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.user_id is not null and (tg_op = 'INSERT' or old.user_id is distinct from new.user_id or (new.active and not old.active)) then
    -- բերածը՝ առանց այն միավորների, որ նա արդեն վաստակել էր այս ֆիրմայում (ֆիրմայի պատճենի ref-ը՝ «user:…»)
    new.brought_points := greatest(0, coalesce((select points from scores where kind = 'user' and id = new.user_id), setting_int('points', 'start')) - setting_int('points', 'start')
      - coalesce((select sum(delta) from score_events where kind = 'firm' and subject = new.firm_id and ref like new.user_id::text || ':%'), 0));
    new.brought_at := now();
    new.brought_fixed := false;
  end if;
  return new;
end $$;
drop trigger if exists employees_brought on employees;
create trigger employees_brought before insert or update of user_id, active on employees for each row execute function employees_brought();

create or replace function score_action(p_reason text, p_ref text, p_firm uuid) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid := auth.uid();
begin
  if u is null or p_firm is null then return; end if;
  if not exists (select 1 from employees where user_id = u and firm_id = p_firm and active and not pending) then return; end if;
  perform add_points('user', u, p_reason, p_ref, setting_int('points', p_reason), p_firm);
end $$;
