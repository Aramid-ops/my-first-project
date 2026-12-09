-- SPEC §108. Գրանցումից/ճյուղից եկած «category» տեքստը (ընտրված հարթակի ցանկից, «, »-ով)՝ նաև categories զանգվածում,
-- որ «Մատակարարներ» էջի 📂 ֆիլտրը գտնի։ Միայն նոր/փոխված տողերը (հին տվյալներին չի դիպչում)։
create or replace function firms_categories_from_text() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(cardinality(new.categories), 0) = 0 and coalesce(trim(new.category), '') <> '' then
    new.categories := array(select c.name from categories c where c.name = any(string_to_array(new.category, ', ')));
  end if;
  return new;
end $$;
revoke execute on function firms_categories_from_text() from public, anon, authenticated;
drop trigger if exists firms_categories_from_text on firms;
create trigger firms_categories_from_text before insert or update of category on firms
  for each row execute function firms_categories_from_text();
