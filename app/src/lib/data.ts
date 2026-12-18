// Բազայից ամեն ինչի բեռնումը մեկ տեղում։ Առանց ինտերնետի՝ վերջին հաջողված պատկերը հեռախոսից։
import AsyncStorage from '@react-native-async-storage/async-storage';

import { mapDebt, mapDriverProfile, mapEmployee, mapFirm, mapIssue, mapLine, mapLink, mapOrder, mapPayment, mapProduct, mapSavedList, mapShop, mapTextOrder } from './mappers';
import { categories as defaultCategories } from './categories';
import type { Data, Session } from './store-types';
import { supabase } from './supabase';

export const emptyData: Data = {
  session: null,
  firms: [],
  employees: [],
  shops: [],
  links: [],
  products: [],
  orders: [],
  textOrders: [],
  lines: [],
  issues: [],
  debts: [],
  payments: [],
  savedLists: [],
  driverProfile: null,
  prices: {},
  credit: [],
  myPlaces: [],
  perms: [],
  categories: defaultCategories,
  departments: [],
};

const cacheKey = (uid: string) => `snapshot:${uid}`;
/** Ընտրված գնորդը (մի քանի գնորդ ունեցողի համար) */
export const PLACE_KEY = 'matakarar.place';

/** §196. նախորդ անգամ պահված պատկերը՝ բացելիս միանգամից ցույց տալու համար */
export async function fromCache(uid: string): Promise<Data | null> {
  const raw = await AsyncStorage.getItem(cacheKey(uid)).catch(() => null);
  return raw ? { ...emptyData, ...JSON.parse(raw) } : null;
}

/** null՝ եթե ոչ ինտերնետ կա, ոչ էլ պահված պատկեր */
export async function loadData(uid: string): Promise<Data | null> {
  // Բոլոր հարցումները՝ զուգահեռ
  const res = await Promise.all([
    supabase.from('firms').select('*'),
    supabase.from('employees').select('*'),
    supabase.from('shops').select('*'),
    supabase.from('shop_firm_links').select('*'),
    supabase.from('products').select('*').order('name'),
    // վերջին 90 օրը (ավելի հինը պետք չէ ամեն բացելիս բեռնել)
    supabase
      .from('orders')
      .select('*, order_items(*), order_events(*)')
      .gte('created_at', new Date(Date.now() - 90 * 86400000).toISOString())
      .order('created_at', { ascending: false })
      .limit(500),
    supabase.from('lines').select('*, line_crew(employee_id)').order('name'),   // կայուն հերթականություն (փոխելիս չեն տեղաշարժվում)
    supabase.from('order_issues').select('*').order('created_at', { ascending: false }),
    supabase.rpc('debts'),
    supabase.from('payments').select('*').order('marked_paid_by_shop_at', { ascending: false }),
    supabase.from('categories').select('name'),
    supabase.from('driver_profiles').select('*').eq('user_id', uid).maybeSingle(),
    supabase.from('employees').select('id, role, active, pending').eq('user_id', uid).order('active', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('freelancers').select('user_id').eq('user_id', uid).maybeSingle(),
    supabase.from('shop_members').select('shop_id').eq('user_id', uid),
    supabase
      .from('text_orders')
      .select('*')
      .gte('created_at', new Date(Date.now() - 14 * 86400000).toISOString())
      .order('created_at', { ascending: false })
      .limit(100),
    // §161. նախկինում՝ առանձին հերթով (3 լրացուցիչ սպասում)
    supabase.from('business_staff').select('id').eq('user_id', uid).not('user_id', 'is', null).is('archived_at', null).limit(1),
    supabase.rpc('overdue_debts'),
    supabase.from('account_deletions').select('purge_after').maybeSingle(),
  ]);
  // վերջին երեքի սխալը՝ ոչ կրիտիկական (դատարկ)
  if (res.slice(0, 17).some((r) => r.error)) return fromCache(uid);
  // Մի քանի գնորդ (տնօրեն)՝ ընտրվածը (SPEC §46). պահեստապետ/հաշվետար՝ առանց գնորդի
  const placePref = await AsyncStorage.getItem(PLACE_KEY).catch(() => null);
  const whIds = new Set(((res[2].data ?? []) as { id: string; is_warehouse?: boolean }[]).filter((x) => x.is_warehouse).map((x) => x.id));
  // արխիվացված գնորդը/պահեստը՝ ոչ (SPEC §76)
  const archIds = new Set(((res[2].data ?? []) as { id: string; archived_at?: string | null }[]).filter((x) => x.archived_at).map((x) => x.id));
  const memberIds = ((res[14].data ?? []) as { shop_id: string }[]).map((r) => r.shop_id).filter((id) => !archIds.has(id));
  // ընտրվածը (նաև պահեստը՝ մատակարարներից պատվիրելու համար), այլապես՝ առաջին գնորդը
  const shopId = memberIds.includes(placePref ?? '') ? placePref! : (memberIds.find((id) => !whIds.has(id)) ?? memberIds[0]);
  // ⚠️ res-ի համարները՝ ըստ վերևի ցանկի (14՝ shop_members). նոր հարցումը՝ միայն վերջում (§141-ից res[15] էր՝ սխալ, ուղղված §163)
  const [f, e, s, l, p, o, ln, iss, dbt, pay, cats, dp, me, free, , txt, bz, od, dl] = res;
  const biz = shopId ? null : (bz.data as { id: string }[] | null)?.[0];
  // ժամկետանց պարտքեր. սխալի դեպքում՝ պարզապես դատարկ (մնացածը չի տուժում)
  const overdue = (od.data ?? []) as { shop_id: string; firm_id: string; overdue: number; days_late: number }[];
  // ջնջված հաշիվ (SPEC §55)՝ միայն վերականգնելու էկրան
  const del = dl.data as { purge_after: string } | null;

  // §210. գնորդ՝ առանց ֆիրմայի
  const metaKind = (await supabase.auth.getSession()).data.session?.user.user_metadata?.kind;
  const lines = (ln.data ?? []).map(mapLine);
  const session: Session = del
    ? { kind: 'deleted', until: del.purge_after }
    : shopId
    ? { kind: 'shop', shopId }
    : me.data?.active
      ? { kind: 'employee', employeeId: me.data.id, role: me.data.role }
      : me.data?.pending
        ? { kind: 'pending' }
        : dp.data
          ? { kind: 'driverSelf' }
          : biz
            ? { kind: 'biz' }
            : free.data
            ? { kind: 'free' }
            : metaKind === 'buyer' ? { kind: 'guest' } : metaKind === 'supplier' ? { kind: 'sguest' } : { kind: 'none' };
  const data: Data = {
    ...emptyData,
    session,
    firms: (f.data ?? []).map(mapFirm),
    employees: (e.data ?? []).map(mapEmployee),
    shops: (s.data ?? []).map(mapShop),
    // Եթե գնորդը գծի վրա է, առաքման օրերը վերցվում են գծից
    links: (l.data ?? []).map(mapLink).map((x) => {
      const line = lines.find((y) => y.id === x.lineId);
      return line ? { ...x, deliveryDays: line.deliveryDays } : x;
    }),
    products: (p.data ?? []).map(mapProduct),
    orders: (o.data ?? []).map(mapOrder),
    textOrders: (txt.data ?? []).map(mapTextOrder),
    lines,
    issues: (iss.data ?? []).map(mapIssue),
    debts: ((dbt.data ?? []) as unknown[]).map(mapDebt).map((d) => {
      const x = overdue.find((y) => y.shop_id === d.shopId && y.firm_id === d.firmId && Number(y.overdue) > 0);
      return x ? { ...d, overdue: Number(x.overdue), daysLate: x.days_late } : d;
    }),
    payments: (pay.data ?? []).map(mapPayment),
    perms: [],
    // այբբենական, «Այլ»-ը՝ վերջում
    categories: ((cats.data ?? []) as { name: string }[]).map((c) => c.name).sort((a, b) => (a === 'Այլ' ? 1 : b === 'Այլ' ? -1 : a.localeCompare(b, 'hy'))),
    driverProfile: dp.data ? mapDriverProfile(dp.data) : null,
    prices: {},
    credit: [],
    myPlaces: memberIds,
  };

  // Աշխատողի համար՝ իր թույլտվությունները (կոճակները ցույց տալու համար. բազան էլ է ստուգում)
  if (session.kind === 'employee') {
    const [pm, dp2] = await Promise.all([supabase.rpc('my_permissions'), supabase.from('departments').select('name').order('name')]);
    data.perms = (pm.data ?? []) as Data['perms'];
    data.departments = ((dp2.data ?? []) as { name: string }[]).map((d) => d.name);
  }

  // Գնորդի համար՝ իր գները և պահված ցուցակները
  if (session.kind === 'shop') {
    const firmIds = data.links.filter((x) => x.status === 'active').map((x) => x.firmId);
    const [pr, sl] = await Promise.all([
      Promise.all(firmIds.map((fid) => supabase.rpc('my_prices', { p_firm: fid }))),
      supabase.from('saved_lists').select('*').order('created_at', { ascending: false }),
    ]);
    for (const r of pr) for (const row of (r.data ?? []) as { product_id: string; price: number }[]) data.prices[row.product_id] = Number(row.price);
    data.savedLists = (sl.data ?? []).map(mapSavedList);
  }

  // §83. կրեդիտի սահմանաչափ (սխալի դեպքում՝ դատարկ). պահեստի աշխատողը գումարները չի տեսնում
  const [cr, mo] = await Promise.all([
    session.kind === 'shop' || session.kind === 'employee' ? supabase.rpc('credit_status') : Promise.resolve({ data: [] }),
    session.kind === 'shop' ? supabase.rpc('wh_money_ok', { p_shop: shopId }) : Promise.resolve({ data: true }),
  ]);
  data.credit = ((cr.data ?? []) as { shop_id: string; firm_id: string; credit_limit: number; used: number; block: boolean }[])
    .map((x) => ({ shopId: x.shop_id, firmId: x.firm_id, limit: Number(x.credit_limit), used: Number(x.used), block: !!x.block }));
  data.moneyHidden = mo.data === false;
  if (data.moneyHidden) { data.debts = []; data.payments = []; }

  // Ընտրված գնորդի տվյալները միայն (ուրիշ գնորդներինը չխառնել)
  if (session.kind === 'shop' && (res[14].data ?? []).length > 1) {
    const mine = <T extends { shopId: string }>(xs: T[]) => xs.filter((x) => x.shopId === shopId);
    data.orders = mine(data.orders);
    data.links = mine(data.links);
    data.payments = mine(data.payments);
    data.debts = mine(data.debts);
    data.textOrders = mine(data.textOrders);
    const ids = new Set(data.orders.map((o) => o.id));
    data.issues = data.issues.filter((i) => ids.has(i.orderId));
  }

  AsyncStorage.setItem(cacheKey(uid), JSON.stringify(data)).catch(() => {});
  return data;
}

/**
 * §162. Realtime-ի թեթև թարմացում. պատվերի փոփոխությունից հետո՝ միայն պատվերներին կապված տվյալները
 * (6 հարցում՝ ~20-ի փոխարեն)։ null՝ եթե սխալ է կամ եկավ անծանոթ գնորդի/ֆիրմայի պատվեր (→ ամբողջական բեռնում)։
 */
export async function loadOrderData(d: Data): Promise<Partial<Data> | null> {
  const s = d.session;
  const [o, txt, iss, dbt, od, cr] = await Promise.all([
    supabase
      .from('orders')
      .select('*, order_items(*), order_events(*)')
      .gte('created_at', new Date(Date.now() - 90 * 86400000).toISOString())
      .order('created_at', { ascending: false })
      .limit(500),
    supabase.from('text_orders').select('*').gte('created_at', new Date(Date.now() - 14 * 86400000).toISOString()).order('created_at', { ascending: false }).limit(100),
    supabase.from('order_issues').select('*').order('created_at', { ascending: false }),
    supabase.rpc('debts'),
    supabase.rpc('overdue_debts'),
    s?.kind === 'shop' || s?.kind === 'employee' ? supabase.rpc('credit_status') : Promise.resolve({ data: [], error: null }),
  ]);
  if (o.error || txt.error || iss.error || dbt.error) return null;
  let orders = (o.data ?? []).map(mapOrder);
  let textOrders = (txt.data ?? []).map(mapTextOrder);
  const shopIds = new Set(d.shops.map((x) => x.id));
  const firmIds = new Set(d.firms.map((x) => x.id));
  if (orders.some((x) => !shopIds.has(x.shopId) || !firmIds.has(x.firmId))) return null;
  const overdue = (od.data ?? []) as { shop_id: string; firm_id: string; overdue: number; days_late: number }[];
  let debts = ((dbt.data ?? []) as unknown[]).map(mapDebt).map((x) => {
    const y = overdue.find((z) => z.shop_id === x.shopId && z.firm_id === x.firmId && Number(z.overdue) > 0);
    return y ? { ...x, overdue: Number(y.overdue), daysLate: y.days_late } : x;
  });
  if (d.moneyHidden) debts = [];
  let issues = (iss.data ?? []).map(mapIssue);
  // գնորդին՝ միայն ընտրված կետինը (ինչպես loadData-ում)
  if (s?.kind === 'shop') {
    orders = orders.filter((x) => x.shopId === s.shopId);
    textOrders = textOrders.filter((x) => x.shopId === s.shopId);
    debts = debts.filter((x) => x.shopId === s.shopId);
    const ids = new Set(orders.map((x) => x.id));
    issues = issues.filter((x) => ids.has(x.orderId));
  }
  const credit = ((cr.data ?? []) as { shop_id: string; firm_id: string; credit_limit: number; used: number; block: boolean }[])
    .map((x) => ({ shopId: x.shop_id, firmId: x.firm_id, limit: Number(x.credit_limit), used: Number(x.used), block: !!x.block }));
  return { orders, textOrders, issues, debts, credit };
}
