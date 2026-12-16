-- §154. 📲 Մենեջերը հրավիրում է սպառողին (WhatsApp/Viber/SMS)՝ հղում `signup?mgr=<employee_id>`։
-- Այդ հղումով գրանցված սպառողը միանգամից ուղարկում է միանալու հայտ այդ մենեջերին (pending, մենեջերը հաստատում է՝ ինչպես request_join-ում)։
do $mig$
declare
  src text := pg_get_functiondef('public.handle_new_user'::regproc);
  old text := E'insert into shop_members (shop_id, user_id) values (sid, new.id);\n\n  elsif k = ''manager''';
  add text := E'insert into shop_members (shop_id, user_id) values (sid, new.id);\n'
    || E'    -- §154. մենեջերի հրավերի հղումով՝ միանալու հայտ\n'
    || E'    if coalesce(m->>''mgr'', '''') ~ ''^[0-9a-f-]{36}$'' then\n'
    || E'      insert into shop_firm_links (shop_id, firm_id, manager_id, status)\n'
    || E'        select sid, e.firm_id, e.id, ''pending'' from employees e join firms f on f.id = e.firm_id\n'
    || E'        where e.id = (m->>''mgr'')::uuid and e.active and e.role in (''admin'', ''manager'') and f.status in (''active'', ''unclaimed'')\n'
    || E'        on conflict (shop_id, firm_id) do nothing;\n'
    || E'      if found then\n'
    || E'        perform push_to_users(array(select user_id from employees where id = (m->>''mgr'')::uuid and user_id is not null),\n'
    || E'          ''🆕 Ձեր հրավերով գրանցվեց'', coalesce(nullif(m->>''name'', ''''), m->>''legal_name''), jsonb_build_object(''shopId'', sid));\n'
    || E'      end if;\n'
    || E'    end if;\n\n  elsif k = ''manager''';
begin
  if position(old in src) = 0 then raise exception 'handle_new_user: չգտնվեց տեղը'; end if;
  execute replace(src, old, add);
end $mig$;
