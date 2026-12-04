-- SPEC §68. Ավտոմատ պատվերներ՝ ամեն 5 րոպե (հիշեցում 30 րոպե առաջ, ուղարկում՝ վերջնաժամին)
select cron.schedule('auto-orders', '*/5 * * * *', 'select public.auto_orders_tick()');
