-- SPEC §140. Խանութների հետաքրքրությունները՝ ամեն գիշեր 03:40 (Երևան)
select cron.schedule('ad-interests', '40 23 * * *', 'select public.ad_interests_refresh()');
