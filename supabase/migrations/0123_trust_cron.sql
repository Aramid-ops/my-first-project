-- SPEC §125. Վստահության ինդեքս և 🥇 Ոսկե՝ ամեն օր 03:17 Երևան (23:17 UTC)
select cron.schedule('trust-daily', '17 23 * * *', 'select public.compute_trust()');
