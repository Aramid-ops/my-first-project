-- SPEC §139. Գույքագրման ժամանակացույց՝ ամեն առավոտ 07:05 (Երևան)
select cron.schedule('count-schedule', '5 3 * * *', 'select public.count_schedule_tick()');
