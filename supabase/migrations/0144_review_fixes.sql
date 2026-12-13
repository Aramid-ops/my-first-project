-- SPEC §148. /code-review §139–§147-ի ուղղումներ (անվտանգություն, գովազդ, գներ, որոնում)

-- 1. 📷 photo-check. նկարը ջնջում է միայն այն բեռնողը (service-role ջնջում այլևս չկա), միայն ապրանքների պանակից
drop policy if exists media_own_delete on storage.objects;
create policy media_own_delete on storage.objects for delete to authenticated using (
  bucket_id = 'media' and owner_id = (select auth.uid())::text and (storage.foldername(name))[1] = 'firm' and (storage.foldername(name))[3] = 'p'
);

do $$ declare d text; d0 text; begin
  -- 2. 📣 Դիտումը գանձվում է միայն սպառողից, ոչ գովազդատուի աշխատողից
  d := pg_get_functiondef('ad_seen(uuid, text)'::regprocedure); d0 := d;
  d := replace(d, $x$'suppliers', 'click') then return; end if;$x$,
    $x$'suppliers', 'click') then return; end if;
  if not exists (select 1 from shop_members m where m.user_id = uid)
     or exists (select 1 from employees e join ad_campaigns a on a.firm_id = e.firm_id where a.id = p_id and e.user_id = uid and e.active) then
    return;
  end if;$x$);
  if d = d0 then raise exception 'ad_seen: patch failed'; end if;
  execute d;

  -- 3. 🔔 Ապրանքի push-ը բացում է ապրանքը (էջը կարդում է ?p=)
  d := pg_get_functiondef('send_push_ad(text, text, uuid, text, integer)'::regprocedure); d0 := d;
  d := replace(d, $x$'?product='$x$, $x$'?p='$x$);
  if d = d0 then raise exception 'send_push_ad: patch failed'; end if;
  execute d;

  -- 8. Գովազդի նկարը՝ միայն մեր media պահոցից, այդ ֆիրմայի պանակից
  d := pg_get_functiondef('start_show_ad(text, text, uuid, text, numeric, numeric)'::regprocedure); d0 := d;
  d := replace(d, $x$  if p_budget is null or p_budget <$x$,
    $x$  if nullif(btrim(p_image), '') is not null
     and btrim(p_image) !~ ('^https://[a-z0-9]+\.supabase\.co/storage/v1/object/public/media/firm/' || me.firm_id || '/([\w.-]+/)?[\w.-]+$') then
    raise exception 'Նկարը բեռնեք հավելվածից';
  end if;
  if p_budget is null or p_budget <$x$);
  if d = d0 then raise exception 'start_show_ad: patch failed'; end if;
  execute d;

  -- 5. Որոնումը և մատակարարի էջը՝ առանց ջնջված, արխիվացված, արգելափակված ապրանքների
  d := pg_get_functiondef('market_search(text, text, integer)'::regprocedure); d0 := d;
  d := replace(d, $x$where length(k.key) >= 1 and exists (select 1 from me) and ($x$,
    $x$where length(k.key) >= 1 and exists (select 1 from me)
      and p.deleted_at is null and p.archived_at is null and p.blocked_at is null and f.status = 'active' and ($x$);
  if d = d0 then raise exception 'market_search: patch failed'; end if;
  execute d;

  d := pg_get_functiondef('firm_assortment(uuid)'::regprocedure); d0 := d;
  d := replace(d, $x$where p.firm_id = p_firm and$x$,
    $x$where p.firm_id = p_firm and p.deleted_at is null and p.archived_at is null and p.blocked_at is null and$x$);
  if d = d0 then raise exception 'firm_assortment: patch failed'; end if;
  execute d;

  -- 9. Գների ժամեր. բաց թողած open/close-ը՝ սխալ
  d := pg_get_functiondef('admin_set_setting(text, jsonb)'::regprocedure); d0 := d;
  d := replace(d, $x$between (p_value ->> 'open')::int + 1 and 23$x$, $x$between coalesce((p_value ->> 'open')::int, 99) + 1 and 23$x$);
  d := replace(d, $x$between (p_value ->> 'close')::int and 23$x$, $x$between coalesce((p_value ->> 'close')::int, 99) and 23$x$);
  if d = d0 then raise exception 'admin_set_setting: patch failed'; end if;
  execute d;
end $$;

-- 7. Նոր ապրանք. next_price չկա, զեղչը՝ նույն կանոններով (գնից ցածր, մինչև 60 օր)
create or replace function products_price_rule_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  new.next_price := null;
  if new.sale_price is not null then
    if new.sale_price >= new.price then raise exception 'Զեղչի գինը պետք է լինի ցածր, քան % ֏', trim_scale(new.price); end if;
    if new.sale_until is null or new.sale_until <= now() or new.sale_until > now() + interval '60 days' then
      raise exception 'Զեղչի ժամկետը՝ մինչև 60 օր';
    end if;
  else
    new.sale_until := null;
  end if;
  return new;
end $$;
revoke execute on function products_price_rule_insert() from public, anon, authenticated;
drop trigger if exists products_price_rule_insert on products;
create trigger products_price_rule_insert before insert on products for each row execute function products_price_rule_insert();
