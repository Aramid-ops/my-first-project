-- SPEC §105. 🎯 Պլանը՝ «👤 Ես» → առանձին էջ (Հաշվետվությունից հանված). մենեջերների տողում՝ id (էջը համադրում է պլանի հետ)
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('_report(uuid, date, date)'::regprocedure); d0 := d;
  d := replace(d, 'select jsonb_build_object(''name'', coalesce(m.name, ''Առանց մենեջերի''),',
                  'select jsonb_build_object(''id'', m.id, ''name'', coalesce(m.name, ''Առանց մենեջերի''),');
  if d = d0 then raise exception '_report: patch failed'; end if;
  execute d;
end $$;
revoke execute on function _report(uuid, date, date) from public, anon, authenticated;
