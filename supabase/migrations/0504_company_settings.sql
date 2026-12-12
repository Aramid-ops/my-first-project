-- SPEC §137. «Մատակարար»-ի ռեկվիզիտները (ակտիվացման և գովազդի լիցքավորման փոխանցման համար)՝ բազայում, փոխում է ադմինը
insert into platform_settings (key, value) values
  ('company', '{"name":"«Մատակարար» ՍՊԸ","tax_id":"","bank":"","account":"","phone":"","email":""}')
on conflict (key) do nothing;

do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('admin_set_setting(text, jsonb)'::regprocedure); d0 := d;
  d := replace(d, $x$'stars', 'photo')$x$, $x$'stars', 'photo', 'company')$x$);
  if d = d0 then raise exception 'admin_set_setting patch failed'; end if;
  execute d;
end $$;

-- Ամփոփից՝ հերթերը հանել (թվերը հիմա admin_badges-ից են)
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('admin_overview()'::regprocedure); d0 := d;
  d := replace(d, $x$,
      'topups_pending', (select count(*) from ad_topups where status = 'pending')),$x$, $x$),$x$);
  d := regexp_replace(d, $x$\s*'queues', jsonb_build_object\(.*?'stars', \(select count\(\*\) from nominations where status = 'pending'\)\),$x$, '');
  if position('queues' in d) > 0 or position('topups_pending' in d) > 0 then raise exception 'admin_overview patch failed'; end if;
  execute d;
end $$;

-- «տեսած» պահը. սխալ արժեքի դեպքում՝ հիմա (նոր չկա)
create or replace function _seen(p jsonb, k text) returns timestamptz language plpgsql stable as $$
begin
  return coalesce((p ->> k)::timestamptz, now());
exception when others then return now();
end $$;
revoke execute on function _seen(jsonb, text) from public, anon, authenticated;

-- p_seen = {"shops": "2026-12-12T10:00:00Z", …}՝ ամեն բաժնի վերջին բացումը (ադմինի դիտարկիչում)
create or replace function admin_badges(p_seen jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  s_home timestamptz := _seen(p_seen, '');
  s_ads timestamptz := _seen(p_seen, 'ads');
  s_checks timestamptz := _seen(p_seen, 'checks');
  s_firms timestamptz := _seen(p_seen, 'firms');
  s_heart timestamptz := _seen(p_seen, 'heart');
  s_journal timestamptz := _seen(p_seen, 'journal');
  s_orders timestamptz := _seen(p_seen, 'orders');
  s_people timestamptz := _seen(p_seen, 'people');
  s_products timestamptz := _seen(p_seen, 'products');
  s_shops timestamptz := _seen(p_seen, 'shops');
  s_stars timestamptz := _seen(p_seen, 'stars');
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  return jsonb_build_object(
    'now', now(),   -- «տեսա» պահը՝ սերվերի ժամով
    -- 🟠 սպասող հայտեր (մինչև որոշելը)
    'pending', jsonb_build_object(
      'checks', (select count(*) from driver_profiles where verification_status = 'pending')
              + (select count(*) from firm_claims where status = 'pending')
              + (select count(*) from firms where not verified and verification_paid_at is not null and archived_at is null),
      'heart', (select count(*) from health_certs where status = 'pending') + (select count(*) from health_complaints where status = 'open'),
      'ads', (select count(*) from ad_topups where status = 'pending'),
      'stars', (select count(*) from nominations where status = 'pending')),
    -- 🟢 նոր՝ վերջին բացումից հետո
    'new', jsonb_build_object(
      '', (select count(*) from payments where undone_at is null and method <> 'admin'
             and coalesce(confirmed_at, marked_paid_by_shop_at) > s_home),
      'shops', (select count(*) from shops where not coalesce(is_warehouse, false) and created_at > s_shops),
      'firms', (select count(*) from firms where created_at > s_firms),
      'people', (select count(*) from auth.users where created_at > s_people),
      'orders', (select count(*) from orders where created_at > s_orders),
      'products', (select count(*) from products where created_at > s_products),
      'ads', (select count(*) from ad_campaigns where created_at > s_ads)
           + (select count(*) from ad_topups where created_at > s_ads),
      'checks', (select count(*) from driver_profiles where verification_submitted_at > s_checks)
              + (select count(*) from firm_claims where created_at > s_checks)
              + (select count(*) from firms where verification_paid_at > s_checks),
      'heart', (select count(*) from health_complaints where created_at > s_heart)
             + (select count(*) from health_certs where created_at > s_heart),
      'stars', (select count(*) from nominations where created_at > s_stars)
             + (select count(*) from star_votes where at > s_stars),
      'journal', (select count(*) from admin_log where at > s_journal
             and admin_id is distinct from (select auth.uid()))));
end $$;
revoke execute on function admin_badges(jsonb) from public, anon;
grant execute on function admin_badges(jsonb) to authenticated;

-- ադմինի միգրացիաները՝ Supabase-ի պատմության մեջ (աշխատեցվել են SQL Editor-ով). տարբերակը՝ ֆայլի համարով, ինչպես CLI-ն
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    insert into supabase_migrations.schema_migrations (version, name) values
      ('0500', 'admin_app'), ('0501', 'reward_no_push'), ('0502', 'admin_ad_adjust'), ('0503', 'admin_badges'), ('0504', 'company_settings')
    on conflict do nothing;
  end if;
end $$;
