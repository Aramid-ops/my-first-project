-- SPEC §173. Ֆիրման ինքն է գրանցում ստացված վճարումը (տնօրեն, հաշվապահ, մենեջեր՝ իր սպառողներին)՝
-- միանգամից հաստատված; սպառողը ստանում է ծանուցում։ Գումար + նշում (օր.՝ ֆակտուրայի համար), առանց պատվերի կապի։
create or replace function firm_record_payment(p_shop uuid, p_amount numeric, p_method text, p_note text) returns uuid
language plpgsql security definer set search_path = public as $$
declare me employees := my_employee(); pid uuid;
begin
  if me.id is null then raise exception 'Միայն ֆիրմայի աշխատողը'; end if;
  if not exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = me.firm_id) then raise exception 'Այս սպառողը ձերը չէ'; end if;
  -- մենեջերը՝ իր սպառողների համար (կանխիկը հաճախ նա է ստանում), մյուսները՝ վճարումների իրավունքով
  if not (can_confirm_payment(me.firm_id, p_shop)
          or (me.role = 'manager' and exists (select 1 from shop_firm_links where shop_id = p_shop and firm_id = me.firm_id and manager_id = me.id))) then raise exception 'Վճարումներ գրանցելու իրավունք չունեք'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000 then raise exception 'Գումարը սխալ է'; end if;
  if p_method not in ('transfer', 'cash_driver', 'cash_manager') then raise exception 'Վճարման ձևը սխալ է'; end if;
  -- նախ՝ գրանցում, հետո՝ հաստատում (payments_guard-ը UPDATE-ում ինքն է դնում confirmed_by-ը; իրավունքը ստուգված է վերևում)
  insert into payments (shop_id, firm_id, amount, method, note)
  values (p_shop, me.firm_id, round(p_amount, 2), p_method, nullif(left(trim(p_note), 200), ''))
  returning id into pid;
  update payments set confirmed_at = now() where id = pid;
  perform push_to_users(array(select user_id from shop_members where shop_id = p_shop),
    '💳 ' || (select name from firms where id = me.firm_id) || '-ն գրանցեց ձեր վճարումը',
    trim_scale(round(p_amount, 2))::text || ' ֏' || coalesce(' · ' || nullif(trim(p_note), ''), ''),
    jsonb_build_object('paymentId', pid));
  return pid;
end $$;
revoke execute on function firm_record_payment(uuid, numeric, text, text) from public, anon;
grant execute on function firm_record_payment(uuid, numeric, text, text) to authenticated;
