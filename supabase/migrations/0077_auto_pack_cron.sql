-- SPEC §70. Չնշված 📦 → ինքնաբերաբար՝ գծի վերջնաժամին առաքման նախորդ օրը (ամեն 15 րոպե)
select cron.schedule('auto-pack', '*/15 * * * *', 'select public.orders_auto_pack()');
