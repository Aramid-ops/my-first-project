-- §127 ուղղում. վարորդ չունեցող պատվերում (driver_id = null) ստուգումը null էր դառնում և բաց թողնում խմբից դուրս մարդուն
create or replace function crew_step(p_order uuid, p_step text, p_note text default null,
  p_at timestamptz default null, p_lat double precision default null, p_lng double precision default null) returns void
language plpgsql security definer set search_path = public as $$
declare o orders; me employees := my_employee(); at_ timestamptz := coalesce(p_at, now()); to_ uuid[]; note text := trim(coalesce(p_note, ''));
begin
  select * into o from orders where id = p_order for update;
  if o.id is null or me.id is null or not (me.id = any(o.crew) or me.id is not distinct from o.driver_id) then raise exception 'Թույլատրված չէ'; end if;
  if p_step in ('checked', 'both', 'wrong', 'depart') and is_loader(me) then raise exception 'Սա վարորդի կամ առաքիչի քայլն է'; end if;
  if p_step = 'loaded' and not is_loader(me) then raise exception 'Սա բանվորի քայլն է'; end if;

  if p_step = 'depart' then
    if o.status <> 'preparing' then return; end if;
    update orders set status = 'on_the_way', driver_id = coalesce(driver_id, me.id) where id = o.id;
    insert into order_events (order_id, actor_name, text, at, lat, lng) values (o.id, '', 'Մեկնեց', at_, p_lat, p_lng);
    return;
  end if;
  if p_step = 'unloaded' then
    if o.status in ('delivered', 'returned') then return; end if;
    if o.status <> 'on_the_way' then raise exception 'Պատվերը դեռ ճանապարհին չէ'; end if;
    update orders set status = 'delivered' where id = o.id;
    insert into order_events (order_id, actor_name, text, at, lat, lng) values (o.id, '', 'Առաքեց', at_, p_lat, p_lng);
    return;
  end if;

  if o.status <> 'preparing' then raise exception 'Պատվերն արդեն ճանապարհին է կամ ավարտված'; end if;
  if p_step = 'loaded' then
    update orders set loaded_at = now(), loaded_by = me.id, load_note = null, checked_at = null, checked_by = null where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', case when o.load_note is null then '💪 Բարձված է' else '💪 Ուղղված և բարձված է' end);
    perform push_to_users(array(select user_id from employees e where e.id = any(o.crew) and not is_loader(e) and e.user_id is not null),
      '💪 Բարձված է · ստուգեք', (select name from shops where id = o.shop_id), jsonb_build_object('orderId', o.id));
  elsif p_step = 'checked' then
    if o.loaded_at is null then raise exception 'Դեռ բարձված չէ'; end if;
    update orders set checked_at = now(), checked_by = me.id where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '✓ Ստուգված է');
  elsif p_step = 'both' then
    update orders set loaded_at = now(), loaded_by = me.id, load_note = null, checked_at = now(), checked_by = me.id where id = o.id;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '✓ Բարձված և ստուգված');
  elsif p_step = 'wrong' then
    if note = '' then raise exception 'Գրեք՝ ինչն է սխալ'; end if;
    if o.loaded_at is not null and o.loaded_by is distinct from me.id then
      -- բանվորին. նա ուղղում և նորից սեղմում է «Բարձված է»
      update orders set loaded_at = null, load_note = note, checked_at = null, checked_by = null where id = o.id;
      to_ := array[o.loaded_by];
    elsif o.packed_at is not null and not o.packed_auto then
      -- պահեստին (ինչպես մենեջերի «↩ Հետ պահեստ»-ը)
      perform set_config('app.pack', 'on', true);
      update orders set packed_at = null, pack_state = 'returned', pack_note = note, loaded_at = null, checked_at = null, checked_by = null where id = o.id;
      perform set_config('app.pack', 'off', true);
      to_ := array[o.packed_by, o.assignee_id] || o.recipients;
    else
      raise exception 'Վերադարձնելու մարդ չկա. ուղղեք և սեղմեք «Բարձված և ստուգված»';
    end if;
    insert into order_events (order_id, actor_name, text) values (o.id, '', '↩ Սխալ է բարձված. ' || note);
    perform push_to_users(array(select user_id from employees where id = any(to_) and id <> me.id and user_id is not null),
      '↩ Սխալ է բարձված · № ' || o.order_no, note, jsonb_build_object('orderId', o.id));
  else
    raise exception 'Անհայտ քայլ';
  end if;
  perform score_action('crew_done', o.id::text || ':' || p_step, o.firm_id);
end $$;
revoke all on function crew_step(uuid, text, text, timestamptz, double precision, double precision) from public, anon;
grant execute on function crew_step(uuid, text, text, timestamptz, double precision, double precision) to authenticated;

