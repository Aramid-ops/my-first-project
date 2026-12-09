-- SPEC §89. AI Հետախույզ. Claude-ի հարցումների օրական սահմանը (ծախսը վերահսկելու համար)
create table ai_scout_runs (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null default (now() at time zone 'Asia/Yerevan')::date,
  n int not null default 0,
  primary key (user_id, day)
);
-- RLS առանց քաղաքականության. ուղիղ կարդալ/գրել չի կարելի, միայն ai_scout_take()-ով
alter table ai_scout_runs enable row level security;
revoke all on ai_scout_runs from anon, authenticated;

-- Թույլ է տալիս մեկ հարցում և վերադարձնում մնացածը. միայն «Նոր խանութներ» թույլտվությամբ
create or replace function ai_scout_take() returns int
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); used int;
begin
  if me.id is null or not has_perm('shops_new', me.firm_id) then raise exception 'Թույլտվություն չունեք'; end if;
  insert into ai_scout_runs (user_id) values (auth.uid())
    on conflict (user_id, day) do update set n = ai_scout_runs.n + 1
    returning n into used;
  if used >= 20 then raise exception 'Այսօրվա AI հարցումները վերջացան. շարունակեք վաղը'; end if;
  return 19 - used;
end $$;
revoke execute on function ai_scout_take() from public, anon;
grant execute on function ai_scout_take() to authenticated;
