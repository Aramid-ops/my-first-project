-- SPEC §67. Ամեն ժամ՝ պահեստ չհանձնված վերադարձների ⚠️ հիշեցում (24 ժամից հետո)
select cron.schedule('remind-returns', '20 * * * *', 'select public.remind_returns()');
