-- §162. Անվտանգություն և արագություն.
-- 1) Առանց մուտքի (anon) կանչվող SECURITY DEFINER ֆունկցիաներ. թողնում ենք միայն գրանցման էջի 4-ը
--    (invite_preview, check_invite_code, director_code_firm, public_firms)։ Մնացածը՝ միայն մուտք գործածին։
-- 2) Կրկնակի RLS կանոններ՝ միավորված (իմաստը նույնն է). employees, shops, payments INSERT, categories, category_keywords։
--    Ֆիրմայի «_write ALL + _read» զույգերը չենք միավորում. has_perm/is_firm_admin-ը ⇄ ճյուղերի դեպքում
--    ավելի լայն է, քան my_employee()-ը (իմաստը կփոխվեր)։
-- 3) Ինդեքսներ՝ պատվերների մեծ աղյուսակների FK-ներին։
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.prosecdef and has_function_privilege('anon', p.oid, 'execute')
      and p.proname not in ('invite_preview', 'check_invite_code', 'director_code_firm', 'public_firms')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    execute format('grant execute on function %s to authenticated', r.sig);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function %s to service_role', r.sig);
    end if;
  end loop;
end $$;

drop policy if exists employees_own on public.employees;
drop policy if exists employees_read on public.employees;
create policy employees_read on public.employees for select to authenticated using (
  user_id = (select auth.uid())
  or firm_id = (my_employee()).firm_id
  or exists (select 1 from shop_firm_links l where l.manager_id = employees.id and is_shop_member(l.shop_id))
);

drop policy if exists shops_business_read on public.shops;
drop policy if exists shops_read on public.shops;
create policy shops_read on public.shops for select to authenticated using (
  is_shop_member(id)
  or exists (select 1 from shop_firm_links l where l.shop_id = shops.id and l.firm_id = (my_employee()).firm_id)
  or (business_id is not null and business_role(business_id) is not null)
);

drop policy if exists payments_firm_insert on public.payments;
drop policy if exists payments_shop_mark on public.payments;
create policy payments_insert on public.payments for insert to authenticated with check (
  (firm_id = (my_employee()).firm_id and (my_employee()).role = any (array['admin'::employee_role, 'staff'::employee_role]))
  or (wh_money_ok(shop_id) and confirmed_at is null)
);

drop policy if exists categories_admin on public.categories;
create policy categories_ins on public.categories for insert to authenticated with check (is_platform_admin());
create policy categories_upd on public.categories for update to authenticated using (is_platform_admin()) with check (is_platform_admin());
create policy categories_del on public.categories for delete to authenticated using (is_platform_admin());

drop policy if exists category_keywords_admin on public.category_keywords;
create policy category_keywords_ins on public.category_keywords for insert to authenticated with check (is_platform_admin());
create policy category_keywords_upd on public.category_keywords for update to authenticated using (is_platform_admin()) with check (is_platform_admin());
create policy category_keywords_del on public.category_keywords for delete to authenticated using (is_platform_admin());

create index if not exists messages_order_id_idx on public.messages (order_id) where order_id is not null;
create index if not exists order_items_replacement_of_idx on public.order_items (replacement_of) where replacement_of is not null;
create index if not exists order_issues_product_id_idx on public.order_issues (product_id);
