// §127. Առաքման խմբի ամբողջ ընթացքը իրական բազայում (հաշիվներ՝ fixture-delivery.sql, մաքրում՝ cleanup.sql)
// Գործարկում. node tests/e2e/delivery.js
const { createClient } = require('@supabase/supabase-js');

const URL = 'https://wtramatlfdxbxakaoyyq.supabase.co';
const KEY = 'sb_publishable_kcWRtnp3028fKymmlOdMwg_RQxm84A2';
const ok = (name, cond, extra = '') => { console.log(`${cond ? '✅' : '❌'} ${name}${extra ? ' · ' + extra : ''}`); if (!cond) process.exitCode = 1; };

async function as(who) {
  const c = createClient(URL, KEY, { auth: { persistSession: false } });
  const { error } = await c.auth.signInWithPassword({ email: `${who}@demo.matakarar.com`, password: 'Test-12345x' });
  if (error) throw new Error(`${who}: ${error.message}`);
  return c;
}
const rej = async (p) => !!(await p).error;

(async () => {
  const [shop, mgr, wh, drv, cour, load] = await Promise.all(['t-shop', 't-mgr', 't-wh', 't-drv', 't-cour', 't-load'].map(as));
  ok('բոլոր 6 հաշիվները մուտք գործեցին', true);

  const { data: link } = await shop.from('shop_firm_links').select('shop_id, firm_id').limit(1).single();
  const { data: prods } = await shop.from('products').select('id, name').eq('firm_id', link.firm_id);
  const date = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const place = async () => {
    const r = await shop.rpc('place_order', { p_shop: link.shop_id, p_firm: link.firm_id, p_delivery: date, p_items: prods.map((p) => ({ product_id: p.id, qty: 2 })) });
    if (r.error) throw new Error('place_order: ' + r.error.message);
    const { data } = await mgr.from('orders').select('id').eq('status', 'sent').order('created_at', { ascending: false }).limit(1).single();
    const acc = await mgr.from('orders').update({ status: 'accepted' }).eq('id', data.id);
    if (acc.error) throw new Error('accept: ' + acc.error.message);
    return data.id;
  };
  const get = async (id) => (await mgr.from('orders').select('status, crew, driver_id, loaded_at, load_note, checked_at, pack_state, packed_at').eq('id', id).single()).data;

  // 1. Գիծ՝ վարորդ + բանվոր
  const t0 = Date.now();
  const o1 = await place();
  let o = await get(o1);
  ok('ընդունելուց հետո՝ խումբը գծից (վարորդ + բանվոր)', o.status === 'preparing' && o.crew.length === 2, `${Date.now() - t0} մվ`);
  ok('առաքիչը (գծում չէ) չի տեսնում', ((await cour.from('orders').select('id').eq('id', o1)).data ?? []).length === 0);
  ok('վարորդը չի կարող «Բարձված է»', await rej(drv.rpc('crew_step', { p_order: o1, p_step: 'loaded' })));
  ok('վարորդը չի կարող ստուգել չբարձվածը', await rej(drv.rpc('crew_step', { p_order: o1, p_step: 'checked' })));
  ok('բանվորը տեսնում է պատվերը', ((await load.from('orders').select('id').eq('id', o1)).data ?? []).length === 1);
  let t = Date.now();
  ok('բանվոր՝ «✓ Բարձված է»', !(await load.rpc('crew_step', { p_order: o1, p_step: 'loaded' })).error, `${Date.now() - t} մվ`);
  ok('բանվորը չի կարող մեկնել', await rej(load.rpc('crew_step', { p_order: o1, p_step: 'depart' })));
  ok('վարորդ՝ «↩ Սխալ է» առանց պատճառի՝ մերժվում է', await rej(drv.rpc('crew_step', { p_order: o1, p_step: 'wrong', p_note: '  ' })));
  await drv.rpc('crew_step', { p_order: o1, p_step: 'wrong', p_note: 'Թեստ Կաթ՝ 1, ոչ թե 2' });
  o = await get(o1);
  ok('↩ վերադարձավ բանվորին պատճառով', !o.loaded_at && o.load_note === 'Թեստ Կաթ՝ 1, ոչ թե 2');
  await load.rpc('crew_step', { p_order: o1, p_step: 'loaded' });
  ok('վարորդ՝ «✓ Հաստատում եմ»', !(await drv.rpc('crew_step', { p_order: o1, p_step: 'checked' })).error);
  t = Date.now();
  ok('վարորդ՝ «Մեկնեցի»', !(await drv.rpc('crew_step', { p_order: o1, p_step: 'depart', p_at: new Date().toISOString() })).error, `${Date.now() - t} մվ`);
  ok('«Մեկնեցի» կրկին (առանց ինտերնետի հերթ)՝ առանց սխալի', !(await drv.rpc('crew_step', { p_order: o1, p_step: 'depart' })).error);
  ok('բանվոր՝ «✓ Իջեցված է» (գնացել է հետը)', !(await load.rpc('crew_step', { p_order: o1, p_step: 'unloaded' })).error);
  o = await get(o1);
  ok('պատվերը առաքված է', o.status === 'delivered');
  const { data: ev } = await shop.from('order_events').select('text').eq('order_id', o1).order('at');
  ok('պատմությունը ամբողջական է', ['💪 Բարձված է', '↩ Սխալ է բարձված. Թեստ Կաթ՝ 1, ոչ թե 2', '💪 Ուղղված և բարձված է', '✓ Ստուգված է', 'Մեկնեց', 'Առաքեց'].every((x) => ev.some((e) => e.text === x)));

  // 2. Միայն առաքիչ (մենեջերը փոխանցում է), պահեստը հավաքել է → «↩ Սխալ է հավաքված» պահեստին
  const o2 = await place();
  await mgr.from('orders').update({ crew: [], driver_id: null }).eq('id', o2);
  const fw = await mgr.from('orders').update({ status: 'preparing', assignee_id: (await mgr.from('employees').select('id').eq('department', 'Առաքիչ').single()).data.id }).eq('id', o2);
  const courId = (await mgr.from('employees').select('id').eq('department', 'Առաքիչ').single()).data.id;
  await mgr.from('orders').update({ driver_id: courId, crew: [courId] }).eq('id', o2);
  ok('մենեջեր՝ փոխանցեց առաքիչին', !fw.error);
  const pk = await wh.rpc('pack_order', { p_order: o2 });
  ok('պահեստ՝ «📦 Հավաքված է»', !pk.error, pk.error?.message);
  await cour.rpc('crew_step', { p_order: o2, p_step: 'wrong', p_note: 'Թեստ Հաց չկա' });
  o = await get(o2);
  ok('↩ վերադարձավ պահեստ', !o.packed_at && o.pack_state === 'returned');
  ok('առաքիչ՝ «✓ Բարձված և ստուգված»', !(await cour.rpc('crew_step', { p_order: o2, p_step: 'both' })).error);
  await cour.rpc('crew_step', { p_order: o2, p_step: 'depart' });
  await cour.rpc('crew_step', { p_order: o2, p_step: 'unloaded' });
  ok('առաքիչը մենակ ավարտեց', (await get(o2)).status === 'delivered');

  // 3. Ոչ ոք չկա → մենեջեր «Ճանապարհին» → խանութ «📥 Ստացա»
  const o3 = await place();
  await mgr.from('orders').update({ crew: [], driver_id: null }).eq('id', o3);
  ok('մենեջեր՝ «🚚 Ճանապարհին» (առանց 📦-ի)', !(await mgr.from('orders').update({ status: 'on_the_way' }).eq('id', o3)).error);
  ok('խանութ՝ «📥 Ստացա»', !(await shop.rpc('shop_mark_received', { p_order: o3 })).error && (await get(o3)).status === 'delivered');
  ok('կողմնակի վարորդը չի կարող փոխել ուրիշի պատվերը', await rej(drv.rpc('crew_step', { p_order: o3, p_step: 'unloaded' })));
})().catch((e) => { console.error('FAIL', e.message); process.exit(1); });
