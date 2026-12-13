-- SPEC §143. 📣 Գովազդի 5-րդ տեղը՝ «🏭 Մատակարարներ» (առանց արդեն աշխատող ֆիրմաների) + 📷 ապրանքի նկարի ֆոնի ստուգման կարգավորումներ

-- 1. Տեղը՝ suppliers
alter table ad_views drop constraint if exists ad_views_place_check;
alter table ad_views add constraint ad_views_place_check check (place in ('live', 'home', 'trusted', 'search', 'suppliers', 'click'));

do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('ad_seen(uuid, text)'::regprocedure); d0 := d;
  d := replace(d, $x$('live', 'home', 'trusted', 'search', 'click')$x$, $x$('live', 'home', 'trusted', 'search', 'suppliers', 'click')$x$);
  if d = d0 then raise exception 'ad_seen: patch failed'; end if;
  execute d;

  d := pg_get_functiondef('ads_for(text, text, integer)'::regprocedure); d0 := d;
  d := replace(d, $x$and (p_place <> 'trusted' or f.verified)$x$,
    $x$and (p_place <> 'trusted' or f.verified)
      and (p_place <> 'suppliers' or not exists (select 1 from shop_firm_links l, me where l.shop_id = me.id and l.firm_id = a.firm_id))$x$);
  if d = d0 then raise exception 'ads_for: patch failed'; end if;
  execute d;
end $$;

-- 2. 📷 Ապրանքի նկար. ֆոնի ավտոմատ ստուգում (edge function «photo-check»)։ Ադմինը փոխում է.
--   on՝ միացված, strict_pct՝ եզրերի քանի %-ը պետք է լինի մեկ գույն, bg՝ any | light | white,
--   min_px՝ նվազագույն կողմը, square՝ միայն քառակուսի (կտրվում է ընտրելիս), mode՝ reject | warn
insert into platform_settings (key, value) values
  ('photo', '{"on":true,"strict_pct":80,"bg":"any","min_px":600,"square":false,"mode":"reject"}')
on conflict (key) do nothing;

do $$ declare d text; d0 text; begin
  d := pg_get_functiondef('admin_set_setting(text, jsonb)'::regprocedure); d0 := d;
  d := replace(d, $x$'gold', 'stars')$x$, $x$'gold', 'stars', 'photo')$x$);
  d := replace(d, $x$  if p_key = 'stars' and$x$, $x$  if p_key = 'photo' and (coalesce((p_value ->> 'strict_pct')::int, -1) not between 50 and 100
      or coalesce(p_value ->> 'bg', '') not in ('any', 'light', 'white') or coalesce(p_value ->> 'mode', '') not in ('reject', 'warn')
      or coalesce((p_value ->> 'min_px')::int, -1) not between 0 and 4000) then
    raise exception 'Նկարի կարգավորում. strict_pct 50–100, bg any/light/white, mode reject/warn, min_px 0–4000';
  end if;
  if p_key = 'stars' and$x$);
  if d = d0 or d !~ '''photo''' or d !~ 'strict_pct 50' then raise exception 'admin_set_setting: patch failed'; end if;
  execute d;
end $$;
