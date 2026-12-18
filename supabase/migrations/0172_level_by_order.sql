-- §216. Մենեջերի 2-րդ դիրքը (բորդո քարտ)՝ միայն պատվերից (ընդունել/ուղարկել), ոչ նոր գնորդ ավելացնելուց
do $m$ declare src text := pg_get_functiondef('public.subject_level(text,uuid)'::regprocedure); begin
  src := replace(src, $o$'brought', 'admin', 'reset')$o$, $n$'brought', 'admin', 'reset', 'manager_new_shop')$n$);
  if src not like '%manager_new_shop%' then raise exception 'subject_level patch failed'; end if;
  execute src;
end $m$;
