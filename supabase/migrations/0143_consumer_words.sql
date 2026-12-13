-- §147. «Խանութ» → «Սպառող». խանութ, ռեստորան, սրճարան, ճաշարան, ընկերություն… բոլորը սպառող են։
-- Փոխում ենք միայն տեքստերը (ծանուցում, սխալ, պիտակ) ֆունկցիաներում. աղյուսակների/սյուների անունները (shops…) մնում են։
-- Բիզնեսի սեփական տեղերը՝ «կետ»։
do $$
declare
  r record;
  d text;
  n int := 0;
begin
  for r in
    select p.oid from pg_proc p join pg_namespace s on s.oid = p.pronamespace
    where s.nspname = 'public' and p.prokind = 'f' and pg_get_functiondef(p.oid) ~ '[Խխ]անութ'
  loop
    d := pg_get_functiondef(r.oid);
    d := replace(d, 'ձեր միակ խանութն է', 'ձեր միակ կետն է');
    d := replace(d, 'ձեր խանութը իր բիզնեսին', 'ձեր կետը իր բիզնեսին');
    d := replace(replace(d, 'խանութ', 'սպառող'), 'Խանութ', 'Սպառող');
    execute d;
    n := n + 1;
  end loop;
  raise notice 'սպառող. % ֆունկցիա', n;
end $$;
