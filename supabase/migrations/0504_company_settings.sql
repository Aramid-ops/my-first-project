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

-- ադմինի միգրացիաները՝ Supabase-ի պատմության մեջ (աշխատեցվել են SQL Editor-ով)
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    insert into supabase_migrations.schema_migrations (version, name) values
      ('20261212121200', '0500_admin_app'), ('20261212123400', '0501_reward_no_push'),
      ('20261212145700', '0502_admin_ad_adjust'), ('20261212153400', '0503_admin_badges'),
      (to_char(now() at time zone 'utc', 'YYYYMMDDHH24MISS'), '0504_company_settings')
    on conflict do nothing;
  end if;
end $$;
