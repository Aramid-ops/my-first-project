-- §206. Supabase-ի խորհուրդ՝ ֆունկցիաների search_path-ը ֆիքսված (անվտանգություն)
-- (_admin_reason, admin_log_frozen՝ ադմինի ծրագրի ֆունկցիաներ են, կարող է չլինել)
do $$ declare f text; begin
  foreach f in array array['public._admin_reason(text)', 'public._seen(jsonb, text)', 'public.admin_log_frozen()', 'public.is_loader(employees)', 'public.item_key(uuid, text)'] loop
    if to_regprocedure(f) is not null then execute format('alter function %s set search_path = public', f); end if;
  end loop;
end $$;
