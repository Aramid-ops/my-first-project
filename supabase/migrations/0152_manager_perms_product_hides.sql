-- §163. 1) Մենեջերի իրավունքները՝ սկզբից բոլորը բաց (բացի վճարման հաստատումից). տնօրենը կփակի։
--       Վճարումը հաստատում է նա, ում տնօրենը տվել է այդ իրավունքը. այդպիսին չլինելու դեպքում՝ սպառողի մենեջերը։
--       2) Ապրանքը փակել կոնկրետ սպառողի համար (ֆիրմա, by_firm) կամ թաքցնել իր ցանկից (սպառող, not by_firm)։
create or replace function default_perm(r employee_role, p text) returns boolean
language sql immutable set search_path = public as $$
  select case r
    when 'manager' then p <> 'payments_confirm'
    when 'staff' then p in ('shops_new', 'shop_terms', 'lines', 'products', 'payments_view', 'stock', 'order_edit')
    else false end
$$;

create or replace function can_confirm_payment(f uuid, s uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select has_perm('payments_confirm', f) or exists (
    select 1 from employees e
    where e.user_id = (select auth.uid()) and e.active and e.firm_id = f and e.role = 'manager'
      and exists (select 1 from shop_firm_links l where l.shop_id = s and l.firm_id = f and l.manager_id = e.id)
      and (not firm_has_admin(f)
           or not exists (select 1 from employees x where x.firm_id = f and x.active and emp_has_perm(x.id, 'payments_confirm'))))
$$;

create table if not exists product_hides (
  shop_id uuid not null references shops on delete cascade,
  product_id uuid not null references products on delete cascade,
  by_firm boolean not null,
  created_at timestamptz not null default now(),
  primary key (shop_id, product_id, by_firm)
);
create index if not exists product_hides_product_idx on product_hides (product_id);
alter table product_hides enable row level security;
grant select, insert, delete on product_hides to authenticated;

-- սպառողը՝ իր կետի տողերը; ֆիրման՝ միայն իր փակածները (սպառողի անձնական թաքցրածը՝ ոչ)
create policy product_hides_read on product_hides for select to authenticated using (
  is_shop_member(shop_id)
  or (by_firm and exists (select 1 from products p where p.id = product_id and p.firm_id = (my_employee()).firm_id)));
create policy product_hides_shop_ins on product_hides for insert to authenticated with check (not by_firm and is_shop_member(shop_id));
create policy product_hides_shop_del on product_hides for delete to authenticated using (not by_firm and is_shop_member(shop_id));
create policy product_hides_firm_ins on product_hides for insert to authenticated with check (
  by_firm and exists (select 1 from products p join shop_firm_links l on l.firm_id = p.firm_id and l.shop_id = product_hides.shop_id
                      where p.id = product_id and has_perm('products', p.firm_id)));
create policy product_hides_firm_del on product_hides for delete to authenticated using (
  by_firm and exists (select 1 from products p where p.id = product_id and has_perm('products', p.firm_id)));

-- ֆիրմայի փակածը՝ RLS-ից դուրս (products ↔ product_hides կանոնները իրար չկանչեն)
create or replace function _firm_hid(s uuid, p uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from product_hides h where h.shop_id = s and h.product_id = p and h.by_firm)
$$;
revoke execute on function _firm_hid(uuid, uuid) from public, anon;
grant execute on function _firm_hid(uuid, uuid) to authenticated;

-- սպառողը ֆիրմայի փակած ապրանքը չի տեսնում
drop policy if exists products_read on products;
create policy products_read on products for select to authenticated using (
  firm_id = (my_employee()).firm_id
  or exists (select 1 from shop_firm_links l
             where l.firm_id = products.firm_id and l.status = 'active' and is_shop_member(l.shop_id)
               and not _firm_hid(l.shop_id, products.id)));

-- ... և չի կարող պատվիրել
do $$
declare d text := pg_get_functiondef('order_items_guard'::regproc);
begin
  if position('if not p.in_stock then raise exception' in d) = 0 then raise exception 'order_items_guard: pattern'; end if;
  execute replace(d, 'if not p.in_stock then raise exception',
    'if exists (select 1 from product_hides h where h.shop_id = o.shop_id and h.product_id = p.id and h.by_firm) then
      raise exception ''Ապրանքը ձեզ համար փակ է. %'', p.name;
    end if;
    if not p.in_stock then raise exception');
end $$;

-- ... և որոնման մեջ, ֆիրմայի էջում էլ չի երևում
do $$
declare d text := pg_get_functiondef('market_search'::regproc);
  pat text := 'and p.deleted_at is null and p.archived_at is null and p.blocked_at is null and f.status = ''active'' and (';
begin
  if position(pat in d) = 0 then raise exception 'market_search: pattern'; end if;
  execute replace(d, pat, 'and not exists (select 1 from product_hides h join me on me.id = h.shop_id where h.product_id = p.id and h.by_firm)
      ' || pat);
end $$;

do $$
declare d text := pg_get_functiondef('firm_assortment'::regproc);
  pat text := 'and p.blocked_at is null and (select auth.uid()) is not null';
begin
  if position(pat in d) = 0 then raise exception 'firm_assortment: pattern'; end if;
  execute replace(d, pat, pat || '
    and not exists (select 1 from product_hides h join shop_members m on m.shop_id = h.shop_id
                    where m.user_id = (select auth.uid()) and h.product_id = p.id and h.by_firm)');
end $$;
