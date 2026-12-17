-- SPEC §182. Սպառողի «Վճարել եմ»-ը 2 անգամ չգրանցվի (կրկնակի սեղմում). նույն սպառող → նույն մատակարար,
-- նույն գումար, 2 րոպեի ընթացքում՝ մերժվում է։ Ֆիրմայի գրանցածին (marked_paid_by_shop_at null)՝ չի վերաբերում։
create or replace function payments_no_double() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.marked_paid_by_shop_at is not null and exists (
    select 1 from payments p where p.shop_id = new.shop_id and p.firm_id = new.firm_id and p.amount = new.amount
      and p.marked_paid_by_shop_at > now() - interval '2 minutes') then
    raise exception 'Այս վճարումն արդեն ուղարկված է';
  end if;
  return new;
end $$;
drop trigger if exists payments_no_double on payments;
create trigger payments_no_double before insert on payments for each row execute function payments_no_double();
revoke execute on function payments_no_double() from public, anon, authenticated;
