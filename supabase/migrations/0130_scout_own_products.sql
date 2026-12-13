-- SPEC §136. Հետախույզ. մատակարարը կարող է փնտրել միայն իր ապրանքները
-- Փնտրած բառը պետք է լինի իր (չջնջված) ապրանքի կատեգորիան կամ անվան ամբողջական բառ(եր)։
-- Այլապես՝ ոչ մի տող (ուրիշի բիզնեսի տեղեկությունը չի բացվում)։
do $$
declare def text; patched text;
begin
  def := pg_get_functiondef('shop_demand(text)'::regprocedure);
  patched := replace(def, 'where s.listed and length((select key from k)) >= 2',
    'where s.listed and length((select key from k)) >= 2
    and exists (select 1 from products op cross join k ok where op.firm_id = f.id and op.deleted_at is null
      and (op.category = ok.raw or '' '' || op.search_key || '' '' like ''% '' || ok.key || '' %''))');
  if patched = def then raise exception 'patch failed: shop_demand'; end if;
  execute patched;
end $$;
