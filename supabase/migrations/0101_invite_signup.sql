-- SPEC §84.6. Հրավերի հղումով նոր մարդը (բիզնեսի կոդ). գրանցումից առաջ՝ կոդը գործո՞ւմ է (միայն այո/ոչ)։
-- Գրանցվում է առանց աշխատավայրի, իսկ մուտքից հետո հավելվածը ինքն է միանում կոդով (join_by_code)։
create or replace function check_business_code(p_code text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from business_staff where invite_code = btrim(p_code) and user_id is null and invite_expires_at > now())
$$;
grant execute on function check_business_code(text) to anon, authenticated;
