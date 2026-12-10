-- SPEC §118. ⏰ ամեն առավոտ 09:07 (Երևան)՝ «Վաղը պատվիրելու / մուտքի օրն է»
select cron.unschedule('stale-reminders') where exists (select 1 from cron.job where jobname = 'stale-reminders');
select cron.schedule('stale-reminders', '7 5 * * *', 'select public.stale_reminders()');   -- 09:07 Երևան
