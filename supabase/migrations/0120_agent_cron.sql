-- SPEC §122. 🤖 ԱԲ օգնականի push՝ ամեն երեկո 19:07 (Երևան)
select cron.unschedule('agent-push') where exists (select 1 from cron.job where jobname = 'agent-push');
select cron.schedule('agent-push', '7 15 * * *', 'select public.agent_push()');
