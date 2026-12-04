-- §70 ուղղում. գծում գլխավոր վարորդ չկա, բայց խումբ կա → գլխավորը՝ խմբի առաջինը
-- (այլապես ոչ ոք չէր կարող սեղմել «Մեկնեցի» / «Առաքված»)
create or replace function orders_route_accepted() returns trigger
language plpgsql security definer set search_path = public as $$
declare r uuid[]; ln lines; c uuid[];
begin
  if new.status = 'accepted' and old.status = 'sent' then
    r := order_recipients_for(new.firm_id, new.manager_id);
    if cardinality(r) > 0 then
      new.status := 'preparing';
      new.recipients := r;
    end if;
    select l.* into ln from shop_firm_links k join lines l on l.id = k.line_id
      where k.shop_id = new.shop_id and k.firm_id = new.firm_id;
    if ln.id is not null then
      c := array(select x from (select ln.driver_id x union select employee_id from line_crew where line_id = ln.id) t
                 join employees e on e.id = t.x and e.active where x is not null);
      if cardinality(c) > 0 then
        new.status := 'preparing';
        new.crew := c;
        if new.driver_id is null then
          new.driver_id := case when ln.driver_id = any(c) then ln.driver_id else c[1] end;
        end if;
      end if;
    end if;
  end if;
  if new.status = 'on_the_way' and old.status is distinct from 'on_the_way' and new.packed_at is null then
    new.packed_at := now();
    new.packed_auto := true;
  end if;
  return new;
end;
$$;
