-- SPEC §57. «💬 Գրել» խանութի էջից. խանութի անդամը՝ ըստ id-ի (ոչ անունով), միայն եթե չաթը թույլատրված է
create or replace function shop_chat_user(p_shop uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select m.user_id from shop_members m
  where m.shop_id = p_shop and m.user_id <> (select auth.uid()) and can_chat(m.user_id)
  order by m.user_id limit 1
$$;
revoke execute on function shop_chat_user(uuid) from public, anon;
grant execute on function shop_chat_user(uuid) to authenticated;
