-- SPEC §108. Կատեգորիաների բաժանիչը՝ «; » (անունում ստորակետ կա. «Ձեթ, համեմունք, սոուս»)։
create or replace function firms_categories_from_text() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(cardinality(new.categories), 0) = 0 and coalesce(trim(new.category), '') <> '' then
    new.categories := array(select c.name from categories c where c.name = any(string_to_array(new.category, '; ')));
  end if;
  return new;
end $$;
revoke execute on function firms_categories_from_text() from public, anon, authenticated;
