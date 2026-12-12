-- SPEC §139. 📋 Գույքագրման ժամանակացույց. ղեկավարը (առանց ղեկավարի՝ մենեջերը) ընտրում է.
--   month — ամեն ամսի day-ին (կարճ ամսում՝ վերջին օրը), every — ամեն every օրը մեկ՝ start-ից սկսած։
-- Նշված օրը count_schedule_tick-ը բացում է գույքագրումը (եթե բաց չկա) և push ուղարկում պահեստին։

create table if not exists count_schedules (
  firm_id uuid primary key references firms (id) on delete cascade,
  mode text not null check (mode in ('month', 'every')),
  day smallint check (day between 1 and 31),
  every smallint check (every between 1 and 365),
  start date,
  next_date date not null,
  updated_by uuid references employees (id) on delete set null,
  updated_at timestamptz not null default now(),
  check ((mode = 'month' and day is not null) or (mode = 'every' and every is not null and start is not null))
);
create index if not exists count_schedules_next_idx on count_schedules (next_date);
create index if not exists count_schedules_updated_by_idx on count_schedules (updated_by);
alter table count_schedules enable row level security;
drop policy if exists count_schedules_read on count_schedules;
create policy count_schedules_read on count_schedules for select to authenticated using (firm_id = (select (my_employee()).firm_id));
grant select on count_schedules to authenticated;   -- գրում՝ միայն ֆունկցիայով

-- Հաջորդ օրը՝ p_from-ից (ներառյալ) սկսած
create or replace function count_next(s count_schedules, p_from date) returns date
language plpgsql immutable set search_path = public as $$
declare m date; d date;
begin
  if s.mode = 'month' then
    m := date_trunc('month', p_from)::date;
    d := m + (least(s.day, extract(day from (m + interval '1 month - 1 day'))::int) - 1);
    if d < p_from then
      m := (m + interval '1 month')::date;
      d := m + (least(s.day, extract(day from (m + interval '1 month - 1 day'))::int) - 1);
    end if;
    return d;
  end if;
  if s.start >= p_from then return s.start; end if;
  return s.start + ((p_from - s.start + s.every - 1) / s.every) * s.every;
end $$;
revoke execute on function count_next(count_schedules, date) from public, anon;

create or replace function am_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'Asia/Yerevan')::date $$;

-- p_mode = null՝ անջատել (ձեռքով)
create or replace function set_count_schedule(p_mode text, p_day int default null, p_every int default null, p_start date default null)
returns date
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); s count_schedules;
begin
  if not can_request_count(me) then raise exception 'Ժամանակացույցը դնում է միայն ղեկավարը'; end if;
  if p_mode is null then delete from count_schedules where firm_id = me.firm_id; return null; end if;
  if p_mode = 'month' and (p_day is null or p_day not between 1 and 31) then raise exception 'Գրեք ամսվա օրը (1–31)'; end if;
  if p_mode = 'every' and (p_every is null or p_every not between 1 and 365) then raise exception 'Գրեք օրերի թիվը (1–365)'; end if;
  if p_mode = 'every' and p_start is null then raise exception 'Նշեք առաջին գույքագրման օրը'; end if;
  if p_mode = 'every' and p_start < am_today() then raise exception 'Առաջին օրը չի կարող անցած լինել'; end if;
  s := row(me.firm_id, p_mode, case when p_mode = 'month' then p_day end, case when p_mode = 'every' then p_every end,
           case when p_mode = 'every' then p_start end, am_today(), me.id, now())::count_schedules;
  s.next_date := count_next(s, am_today());
  insert into count_schedules values (s.*)
    on conflict (firm_id) do update set mode = excluded.mode, day = excluded.day, every = excluded.every, start = excluded.start,
      next_date = excluded.next_date, updated_by = excluded.updated_by, updated_at = now();
  return s.next_date;
end $$;
revoke execute on function set_count_schedule(text, int, int, date) from public, anon;
grant execute on function set_count_schedule(text, int, int, date) to authenticated;

-- Ամեն առավոտ (cron). նշված օրը՝ բացում է գույքագրումը, հետո հաշվում հաջորդ օրը
create or replace function count_schedule_tick() returns int
language plpgsql security definer set search_path = public as $$
declare s count_schedules; n int := 0; today date := am_today();
begin
  for s in select * from count_schedules where next_date <= today for update skip locked loop
    if not exists (select 1 from inventory_counts where firm_id = s.firm_id and status = 'open') then
      insert into inventory_counts (firm_id, note) values (s.firm_id, 'Ըստ ժամանակացույցի');
      perform push_to_users(
        array(select e.user_id from employees e where e.firm_id = s.firm_id and e.active and e.user_id is not null and emp_has_perm(e.id, 'stock')),
        '📋 Գույքագրում', 'Այսօր գույքագրման օր է. հաշվեք պահեստը, երբ հարմար լինի', jsonb_build_object('url', '/firm/count'));
      n := n + 1;
    end if;
    update count_schedules set next_date = count_next(s, today + 1) where firm_id = s.firm_id;
  end loop;
  return n;
end $$;
revoke execute on function count_schedule_tick() from public, anon, authenticated;
