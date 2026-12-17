-- SPEC §137 (ադմին). «Ամենաշատ վաճառվող ապրանքները»՝ 3 դասավորություն.
-- top_products (ըստ գումարի) + նոր top_products_n (ըստ պատվերների քանակի) և top_products_qty (ըստ քանակի), ամեն մեկը՝ իր առաջին 10-ը; ամեն տողում n՝ պատվերների թիվը։
do $$
declare d text; d0 text; old_top text; new_top text;
begin
  d := replace(pg_get_functiondef('admin_overview()'::regprocedure), E'\r\n', E'\n'); d0 := d;  -- SQL Editor-ով գրվածը՝ CRLF
  d := replace(d, 'select i.product_id, o.firm_id, o.created_at,', 'select i.product_id, o.id order_id, o.firm_id, o.created_at,');
  old_top := $q$'top_products', (select coalesce(jsonb_agg(x order by x.sum desc), '[]') from (
        select p.id, p.name, f.name firm, p.unit, round(sum(i.amt)) sum, sum(i.q) qty
        from _i i join products p on p.id = i.product_id join firms f on f.id = p.firm_id
        where i.created_at >= m30 group by p.id, f.name order by 5 desc limit 10) x),$q$;
  new_top := '';
  for k in 1..3 loop
    new_top := new_top || format($q$'%s', (select coalesce(jsonb_agg(x order by x.%s desc), '[]') from (
        select p.id, p.name, f.name firm, p.unit, round(sum(i.amt)) sum, sum(i.q) qty, count(distinct i.order_id) n
        from _i i join products p on p.id = i.product_id join firms f on f.id = p.firm_id
        where i.created_at >= m30 group by p.id, f.name order by %s desc, 5 desc limit 10) x),
    $q$, (array['top_products', 'top_products_n', 'top_products_qty'])[k], (array['sum', 'n', 'qty'])[k], (array['5', '7', '6'])[k]);
  end loop;
  old_top := replace(old_top, E'\r\n', E'\n'); new_top := replace(new_top, E'\r\n', E'\n');  -- Windows-ից տեղադրելիս ֆայլն էլ է CRLF
  if position(old_top in d) = 0 or d = d0 then raise exception 'admin_overview: patch failed'; end if;
  d := replace(d, old_top, rtrim(new_top, E' \n'));
  execute d;
end $$;

do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    insert into supabase_migrations.schema_migrations (version, name) values ('0505', 'admin_top_sort') on conflict do nothing;
  end if;
end $$;
