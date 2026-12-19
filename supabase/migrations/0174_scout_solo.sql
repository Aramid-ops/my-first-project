-- §220. Հետախույզը (նոր գնորդների ցանկ)՝ նաև տնօրեն չունեցող (միայնակ) մենեջերին
do $$
declare fn text;
begin
  foreach fn in array array['public.shop_directory()', 'public.shop_demand(text)'] loop
    execute replace(pg_get_functiondef(fn::regprocedure), ' and firm_has_director(e.firm_id)', '');
  end loop;
end $$;
