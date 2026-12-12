-- SPEC §137. Ադմինը ինքն է լիցքավորում / ուղղում ֆիրմայի 📣 գովազդային միավորները (առանց «Վճարել եմ» հայտի)
alter table ad_moves drop constraint if exists ad_moves_reason_check;
alter table ad_moves add constraint ad_moves_reason_check check (reason in ('activation', 'topup', 'ad', 'star', 'admin'));

-- p_amount > 0՝ լիցքավորում, < 0՝ ուղղում (մնացորդը 0-ից չի իջնում). պատճառը՝ մատյանում
create or replace function admin_ad_adjust(p_firm uuid, p_amount int, p_note text) returns numeric
language plpgsql security definer set search_path = public as $$
declare bal numeric;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  if coalesce(p_amount, 0) = 0 then raise exception 'Գրեք գումարը'; end if;
  if coalesce(length(trim(p_note)), 0) < 2 then raise exception 'Գրեք պատճառը'; end if;
  perform 1 from firms where id = p_firm for update;
  if not found then raise exception 'Չգտնվեց'; end if;
  bal := coalesce((select sum(delta) from ad_moves where firm_id = p_firm), 0);
  if bal + p_amount < 0 then raise exception 'Մնացորդը %-ն է. այդքան հանել չի կարելի', bal; end if;
  insert into ad_moves (firm_id, delta, reason) values (p_firm, p_amount, 'admin');
  perform _admin_log('ad_adjust', 'firm', p_firm, p_note, jsonb_build_object('amount', p_amount, 'balance', jsonb_build_array(bal, bal + p_amount)));
  return bal + p_amount;
end $$;
revoke execute on function admin_ad_adjust(uuid, int, text) from public, anon;
grant execute on function admin_ad_adjust(uuid, int, text) to authenticated;
