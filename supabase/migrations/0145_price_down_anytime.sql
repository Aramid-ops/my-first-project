-- SPEC §149. Գինն իջեցնել՝ միշտ (միանգամից), բարձրացնել՝ միայն գների ժամերին. 🏷 զեղչ ♾ «մինչև անջատելը» (sale_until = 'infinity')

create or replace function products_price_rule() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  open_now boolean;
  had_sale boolean := old.sale_price is not null and old.sale_until > now();
begin
  if auth.uid() is null or current_setting('app.price_apply', true) = 'on' then return new; end if;
  open_now := _price_open();
  if new.price is distinct from old.price then
    if old.price = 0 or old.created_at > now() - interval '1 hour' then
      new.next_price := null;
    elsif new.price = old.next_price then
      new.price := old.price;
    elsif new.price < old.price then
      -- ▼ իջեցում՝ միանգամից, ցանկացած ժամի (⏳ բարձրացումը չեղարկվում է)
      new.next_price := null;
      insert into price_changes (product_id, firm_id, kind, old_price, new_price) values (new.id, new.firm_id, 'price', old.price, new.price);
    elsif not open_now then
      raise exception '🔒 Գինը բարձրացնել կարելի է %:00–%:00, սպառողները կտեսնեն %:00-ին։ Իջեցնել՝ ցանկացած ժամի',
        setting_int('prices', 'open'), setting_int('prices', 'close'), setting_int('prices', 'apply');
    else
      new.next_price := new.price;
      new.price := old.price;
    end if;
  elsif new.next_price is distinct from old.next_price then
    if new.next_price is not null then new.next_price := old.next_price;
    elsif not open_now then raise exception '🔒 Գինը կարելի է փոխել միայն գների ժամերին';
    end if;
  end if;
  if new.sale_price is distinct from old.sale_price or new.sale_until is distinct from old.sale_until then
    if new.sale_price is not null then
      if new.sale_price >= new.price then raise exception 'Զեղչի գինը պետք է լինի ցածր, քան % ֏', trim_scale(new.price); end if;
      if new.sale_until is null or new.sale_until <= now() or (new.sale_until <> 'infinity' and new.sale_until > now() + interval '60 days') then
        raise exception 'Զեղչի ժամկետը՝ մինչև 60 օր կամ ♾';
      end if;
    end if;
    if had_sale and not open_now and (new.sale_price is null or new.sale_price > old.sale_price or new.sale_until < old.sale_until) then
      raise exception '🔒 Զեղչը կարելի է հանել կամ փոքրացնել %:00–%:00', setting_int('prices', 'open'), setting_int('prices', 'close');
    end if;
    if new.sale_price is null then new.sale_until := null; end if;
    if new.sale_price is not null and (not had_sale or new.sale_price < old.sale_price) then
      insert into price_changes (product_id, firm_id, kind, old_price, new_price, sale_until)
      values (new.id, new.firm_id, 'sale', least(new.price, coalesce(case when had_sale then old.sale_price end, new.price)), new.sale_price, new.sale_until);
    end if;
  end if;
  return new;
end $$;

create or replace function products_price_rule_insert() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return new; end if;
  new.next_price := null;
  if new.sale_price is not null then
    if new.sale_price >= new.price then raise exception 'Զեղչի գինը պետք է լինի ցածր, քան % ֏', trim_scale(new.price); end if;
    if new.sale_until is null or new.sale_until <= now() or (new.sale_until <> 'infinity' and new.sale_until > now() + interval '60 days') then
      raise exception 'Զեղչի ժամկետը՝ մինչև 60 օր կամ ♾';
    end if;
  else
    new.sale_until := null;
  end if;
  return new;
end $$;
