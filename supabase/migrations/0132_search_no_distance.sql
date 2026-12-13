-- SPEC §138. Խանութը մատակարարի հեռավորությունը (կմ) չի տեսնում։ «Իմ թաղամասում»՝ միայն ըստ սպասարկվող թաղամասի։
-- Պահեստի տեղը մնում է վարորդի կիլոմետրերի և երթուղու համար։
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('market_search(text, text, integer)'::regprocedure); d0 := d;
  d := replace(d, ', serves_district boolean, distance_km numeric)', ', serves_district boolean)');
  d := replace(d, E'      km_between(me.lat, me.lng, h.base_lat, h.base_lng) as km,\n', '');
  d := replace(d, 'e.name, e.phone, r.serves, round(r.km::numeric, 1)', 'e.name, e.phone, r.serves');
  d := replace(d, E'    case when p_sort = ''near'' then r.km end asc nulls last,\n', '');
  if d = d0 or d like '%r.km%' or d like '%distance_km%' then raise exception 'market_search patch failed'; end if;
  drop function market_search(text, text, integer);
  execute d;
end $$;
revoke execute on function market_search(text, text, integer) from public, anon;
grant execute on function market_search(text, text, integer) to authenticated;
