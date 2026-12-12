-- §145. ⏰ Ամեն ժամ. «apply» ժամին (18:00 Երևան)՝ նոր գներ + 💲 ծանուցում
select cron.schedule('price-tick', '0 * * * *', 'select price_tick()');
