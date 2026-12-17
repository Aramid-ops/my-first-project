-- SPEC §180. Գիշերային մաքրում (տես 0160)
select cron.schedule('purge-old-data', '37 3 * * *', 'select public.purge_old_data()');
select cron.schedule('purge-files', '47 3 * * *',
  $$select net.http_post(url := 'https://wtramatlfdxbxakaoyyq.supabase.co/functions/v1/purge-files', body := '{}'::jsonb)$$);
