-- §186. «Սպառող» → «Գնորդ» բազայի բոլոր ֆունկցիաների գրություններում (հոլովները՝ նույն վերջավորությամբ)
do $$
declare f record;
begin
  for f in select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' and p.prosrc ~ '[Սս]պառող'
  loop
    execute replace(replace(pg_get_functiondef(f.oid), 'Սպառող', 'Գնորդ'), 'սպառող', 'գնորդ');
  end loop;
end $$;
