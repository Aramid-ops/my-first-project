-- SPEC §71. Բերած դիրքը 1 տարուց հետո ամրագրվում է ֆիրմային (օրը մեկ, 03:10)
select cron.schedule('fix-brought-points', '10 3 * * *', 'select public.fix_brought_points()');
