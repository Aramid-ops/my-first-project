-- SPEC §65. Հաշվետվությունների ինքնաշխատ ուղարկում՝ ամեն ժամ (ում ժամն է՝ send_reports-ն է որոշում)
select cron.schedule('send-reports', '5 * * * *', 'select public.send_reports()');
