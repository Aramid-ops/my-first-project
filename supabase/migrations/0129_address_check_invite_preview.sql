-- §131. Խանութի հասցեն՝ ստուգվում է առաջին առաքմամբ (վարորդի «Առաքեց»-ի տեղը ↔ խանութի տեղը),
-- և աշխատողը կոդով գրանցվելիս տեսնում է «Բարև, Անի»՝ անունը և հեռախոսը հրավերից (նորից չի գրում)։

-- 1. Հասցեի ստուգում
alter table shops
  add column if not exists addr_checked_at timestamptz,
  add column if not exists addr_off_m int,
  add column if not exists addr_off_lat double precision,
  add column if not exists addr_off_lng double precision;

create or replace function _dist_m(lat1 float8, lng1 float8, lat2 float8, lng2 float8) returns int
language sql immutable set search_path = public as $$
  select round(12742000 * asin(sqrt(power(sin(radians(lat2 - lat1) / 2), 2)
    + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2))))::int
$$;

-- «Առաքեց» տեղով. տեղ չկար՝ վարորդինը դառնում է խանութի տեղը (✓); ≤300 մ՝ ✓; ավելի՝ ⚠️ (մինչև խանութը որոշի)
create or replace function order_events_addr_check() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  s shops;
  d int;
begin
  if new.text <> 'Առաքեց' or new.lat is null or new.lng is null then return new; end if;
  select sh.* into s from shops sh join orders o on o.shop_id = sh.id where o.id = new.order_id;
  if s.id is null or s.addr_checked_at is not null then return new; end if;
  if s.lat is null or s.lng is null then
    update shops set lat = new.lat, lng = new.lng, addr_checked_at = now(), addr_off_m = null, addr_off_lat = null, addr_off_lng = null where id = s.id;
    return new;
  end if;
  d := _dist_m(s.lat, s.lng, new.lat, new.lng);
  if d <= 300 then
    update shops set addr_checked_at = now(), addr_off_m = null, addr_off_lat = null, addr_off_lng = null where id = s.id;
  else
    update shops set addr_off_m = d, addr_off_lat = new.lat, addr_off_lng = new.lng where id = s.id;
  end if;
  return new;
end $$;
drop trigger if exists order_events_addr_check on order_events;
create trigger order_events_addr_check after insert on order_events for each row execute function order_events_addr_check();

-- Հասցեն կամ տեղը փոխվեց (ոչ ստուգման ժամանակ)՝ ստուգումը սկսվում է նորից
create or replace function shops_addr_reset() returns trigger
language plpgsql set search_path = public as $$
begin
  if (new.address is distinct from old.address or new.lat is distinct from old.lat or new.lng is distinct from old.lng)
     and new.addr_checked_at is not distinct from old.addr_checked_at then
    new.addr_checked_at := null; new.addr_off_m := null; new.addr_off_lat := null; new.addr_off_lng := null;
  end if;
  return new;
end $$;
drop trigger if exists shops_addr_reset on shops;
create trigger shops_addr_reset before update on shops for each row execute function shops_addr_reset();

-- «📍 Ճիշտ է՝ վարորդի տեղը». միայն խանութը
create or replace function shop_addr_use_driver(p_shop uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_shop_member(p_shop) then raise exception 'Միայն խանութը'; end if;
  update shops set lat = addr_off_lat, lng = addr_off_lng, addr_checked_at = now(), addr_off_m = null, addr_off_lat = null, addr_off_lng = null
    where id = p_shop and addr_off_lat is not null;
end $$;
revoke execute on function shop_addr_use_driver(uuid) from public, anon;
grant execute on function shop_addr_use_driver(uuid) to authenticated;

-- 2. Հրավերի նախադիտում (կոդով գրանցում). միայն անուն, ֆիրմա, պաշտոն (հեռախոսը՝ ոչ)
create or replace function invite_preview(p_code text) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', e.name, 'firm', f.name,
    'role', case e.role when 'manager' then '👔 Մենեջեր'
      when 'driver' then case e.department when 'Առաքիչ' then '🚶 Առաքիչ' when 'Բանվոր' then '💪 Բանվոր' else '🚗 Վարորդ' end
      else coalesce(nullif(e.department, ''), 'Աշխատող') end,
    'has_phone', coalesce(e.phone, '') <> '')
  from employees e join firms f on f.id = e.firm_id
  where length(btrim(p_code)) = 6 and e.invite_code = btrim(p_code) and e.user_id is null
    and (e.invite_expires_at is null or e.invite_expires_at > now())
  limit 1
$$;
grant execute on function invite_preview(text) to anon, authenticated;
