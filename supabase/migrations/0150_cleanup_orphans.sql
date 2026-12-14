-- §161. Մաքրում.
-- 1) Հին, թողնված տարբերակի մնացորդներ (կոդով հրավերներ, AI հետախույզ). ոչ հավելվածը, ոչ ադմինը,
--    ոչ էլ մյուս ֆունկցիաները դրանք չեն կանչում, աղյուսակները դատարկ են։
-- 2) 4 RLS կանոն՝ (select auth.uid()), որ ամեն տողի համար նորից չհաշվվի։
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in
      ('join_by_code', '_invite_info', 'send_code_invite', 'answer_code_invite', 'my_code_invites',
       'my_sent_invites', 'my_places', 'ai_scout_take')
  loop
    execute format('drop function %s', r.sig);
  end loop;
end $$;

drop table if exists public.code_invites;
drop table if exists public.ai_scout_runs;

alter policy employees_own on public.employees using (user_id = (select auth.uid()));
alter policy user_codes_own on public.user_codes using (user_id = (select auth.uid()));
alter policy freelancers_own on public.freelancers using (user_id = (select auth.uid()));
alter policy work_contacts_read on public.work_contacts using (a = (select auth.uid()) or b = (select auth.uid()));
