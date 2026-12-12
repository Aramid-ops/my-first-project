-- SPEC §137. Ձախ ցանկի թվեր. 🟠 սպասող հայտեր + 🟢 նորը՝ բաժինը վերջին անգամ բացելուց հետո
do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('admin_overview()'::regprocedure); d0 := d;
  -- հերթերում՝ ⭐ սպասող առաջադրումներ
  d := replace(d, $r$'heart', (select count(*) from health_certs where status = 'pending') + (select count(*) from health_complaints where status = 'open')),$r$,
    $r$'heart', (select count(*) from health_certs where status = 'pending') + (select count(*) from health_complaints where status = 'open'),
      'stars', (select count(*) from nominations where status = 'pending')),$r$);
  -- «Ինչ է կատարվում»-ում՝ 💳 վճարումներ
  d := replace(d, $r$      order by 1 desc limit 15) x)$r$,
    $r$      union all (select coalesce(p.confirmed_at, p.marked_paid_by_shop_at), 'shop', p.shop_id, '💳 Վճարում ' || to_char(round(p.amount), 'FM999G999G999') || ' ֏ · ' || s.name || ' → ' || f.name
                 from payments p join shops s on s.id = p.shop_id join firms f on f.id = p.firm_id
                 where p.undone_at is null and p.method <> 'admin' and coalesce(p.confirmed_at, p.marked_paid_by_shop_at) is not null
                 order by 1 desc nulls last limit 5)
      order by 1 desc limit 15) x)$r$);
  if d = d0 or position('''stars''' in d) = 0 or position('💳 Վճարում' in d) = 0 then raise exception 'admin_overview patch failed'; end if;
  execute d;
end $$;

-- p_seen = {"shops": "2026-12-12T10:00:00Z", …}՝ ամեն բաժնի վերջին բացումը (ադմինի դիտարկիչում)
create or replace function admin_badges(p_seen jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  far constant timestamptz := now();   -- բաժինը դեռ չի բացվել՝ «նոր» չկա
  s timestamptz;
begin
  if not is_platform_admin() then raise exception 'Միայն հարթակի ադմինը'; end if;
  return jsonb_build_object(
    -- 🟠 սպասող հայտեր (մինչև որոշելը)
    'pending', jsonb_build_object(
      'checks', (select count(*) from driver_profiles where verification_status = 'pending')
              + (select count(*) from firm_claims where status = 'pending')
              + (select count(*) from firms where not verified and verification_paid_at is not null and archived_at is null),
      'heart', (select count(*) from health_certs where status = 'pending') + (select count(*) from health_complaints where status = 'open'),
      'ads', (select count(*) from ad_topups where status = 'pending'),
      'stars', (select count(*) from nominations where status = 'pending')),
    -- 🟢 նոր՝ վերջին բացումից հետո
    'new', jsonb_build_object(
      '', (select count(*) from payments where undone_at is null and method <> 'admin'
             and coalesce(confirmed_at, marked_paid_by_shop_at) > coalesce((p_seen->>'')::timestamptz, far)),
      'shops', (select count(*) from shops where not coalesce(is_warehouse, false) and created_at > coalesce((p_seen->>'shops')::timestamptz, far)),
      'firms', (select count(*) from firms where created_at > coalesce((p_seen->>'firms')::timestamptz, far)),
      'people', (select count(*) from auth.users where created_at > coalesce((p_seen->>'people')::timestamptz, far)),
      'orders', (select count(*) from orders where created_at > coalesce((p_seen->>'orders')::timestamptz, far)),
      'products', (select count(*) from products where created_at > coalesce((p_seen->>'products')::timestamptz, far)),
      'ads', (select count(*) from ad_campaigns where created_at > coalesce((p_seen->>'ads')::timestamptz, far))
           + (select count(*) from ad_topups where created_at > coalesce((p_seen->>'ads')::timestamptz, far)),
      'checks', (select count(*) from driver_profiles where created_at > coalesce((p_seen->>'checks')::timestamptz, far))
              + (select count(*) from firm_claims where created_at > coalesce((p_seen->>'checks')::timestamptz, far)),
      'heart', (select count(*) from health_complaints where created_at > coalesce((p_seen->>'heart')::timestamptz, far))
             + (select count(*) from health_certs where created_at > coalesce((p_seen->>'heart')::timestamptz, far)),
      'stars', (select count(*) from nominations where created_at > coalesce((p_seen->>'stars')::timestamptz, far))
             + (select count(*) from star_votes where at > coalesce((p_seen->>'stars')::timestamptz, far)),
      'journal', (select count(*) from admin_log where at > coalesce((p_seen->>'journal')::timestamptz, far)
             and admin_id is distinct from (select auth.uid()))));
end $$;
revoke execute on function admin_badges(jsonb) from public, anon;
grant execute on function admin_badges(jsonb) to authenticated;
