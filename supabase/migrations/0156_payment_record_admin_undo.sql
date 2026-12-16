-- SPEC §174. ➕ վճարման գրանցում. տնօրենը՝ միշտ; ֆիրմայի գրանցածը չեղարկելիս (48 ժամ)՝ ամբողջությամբ
-- (ոչ թե «սպասող»), մատյանում՝ «💳 Վճարման գրանցում»
do $$
declare d text; d0 text;
begin
  d := pg_get_functiondef('firm_record_payment(uuid,numeric,text,text)'::regprocedure); d0 := d;
  d := replace(d, 'if not (can_confirm_payment(me.firm_id, p_shop)', 'if not (me.role = ''admin'' or can_confirm_payment(me.firm_id, p_shop)');
  if d = d0 then raise exception 'firm_record_payment: patch failed'; end if;
  execute d;

  d := pg_get_functiondef('undo_action(text,uuid,text)'::regprocedure); d0 := d;
  d := replace(d, 'update payments set confirmed_at = null, confirmed_by = null, undone_at = now() where id = p_id;',
    'if p.marked_paid_by_shop_at is null then delete from payments where id = p_id;  -- §174 ֆիրմայի գրանցածը՝ ամբողջությամբ
    else update payments set confirmed_at = null, confirmed_by = null, undone_at = now() where id = p_id; end if;');
  d := replace(d, '''↺ Վճարման հաստատումը չեղարկվեց · ''',
    'case when p.marked_paid_by_shop_at is null then ''↺ Վճարման գրանցումը չեղարկվեց · '' else ''↺ Վճարման հաստատումը չեղարկվեց · '' end');
  if d = d0 or d not like '%delete from payments%' or d not like '%Վճարման գրանցումը%' then raise exception 'undo_action: patch failed'; end if;
  execute d;

  d := pg_get_functiondef('undoable_actions()'::regprocedure); d0 := d;
  d := replace(d, '''💳 Վճարման հաստատում · ''', 'case when p.marked_paid_by_shop_at is null then ''💳 Վճարման գրանցում · '' else ''💳 Վճարման հաստատում · '' end');
  if d = d0 then raise exception 'undoable_actions: patch failed'; end if;
  execute d;
end $$;
