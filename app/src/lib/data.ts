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
  isPlatformAdmin: false,
  prices: {},
  credit: [],
  perms: [],
  categories: defaultCategories,
  departments: [],
};

const cacheKey = (uid: string) => `snapshot:${uid}`;
/** Ընտրված խանութը (մի քանի խանութ ունեցողի համար) */
export const PLACE_KEY = 'matakarar.place';

async function fromCache(uid: string): Promise<Data | null> {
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
    supabase.from('platform_admins').select('user_id').maybeSingle(),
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
  ]);
  if (res.some((r) => r.error)) return fromCache(uid);
  // Մի քանի խանութ (տնօրեն)՝ ընտրվածը (SPEC §46). պահեստապետ/հաշվետար՝ առանց խանութի
  const placePref = await AsyncStorage.getItem(PLACE_KEY).catch(() => null);
  const whIds = new Set(((res[2].data ?? []) as { id: string; is_warehouse?: boolean }[]).filter((x) => x.is_warehouse).map((x) => x.id));
  // արխիվացված խանութը/պահեստը՝ ոչ (SPEC §76)
  const archIds = new Set(((res[2].data ?? []) as { id: string; archived_at?: string | null }[]).filter((x) => x.archived_at).map((x) => x.id));
  const memberIds = ((res[15].data ?? []) as { shop_id: string }[]).map((r) => r.shop_id).filter((id) => !archIds.has(id));
  // ընտրվածը (նաև պահեստը՝ մատակարարներից պատվիրելու համար), այլապես՝ առաջին խանութը
  // ⇄ (SPEC §84.2). 'firm'՝ ֆիրմայի էջը, 'biz'՝ հաշվետար/պահեստապետ, այլապես՝ ընտրված խանութը/պահեստը
  const meRow = res[13].data as { active?: boolean } | null;
  const bizRow = async (office: boolean) => {
    const q = supabase.from('business_staff').select('id').eq('user_id', uid).is('archived_at', null);
    return (await (office ? q.in('role', ['accountant', 'storekeeper']) : q).limit(1)).data?.[0];
  };
  const wantBiz = placePref === 'biz' ? await bizRow(true) : null;
  const other = (placePref === 'firm' && meRow?.active) || !!wantBiz;
  const shopId = other ? undefined : memberIds.includes(placePref ?? '') ? placePref! : (memberIds.find((id) => !whIds.has(id)) ?? memberIds[0]);
  const biz = wantBiz ?? (shopId ? null : await bizRow(false));
  const [f, e, s, l, p, o, ln, iss, dbt, pay, pa, cats, dp, me, free, , txt] = res;
  // ժամկետանց պարտքեր. սխալի դեպքում՝ պարզապես դատարկ (մնացածը չի տուժում)
  const overdue = ((await supabase.rpc('overdue_debts')).data ?? []) as { shop_id: string; firm_id: string; overdue: number; days_late: number }[];

  // ջնջված հաշիվ (SPEC §55)՝ միայն վերականգնելու էկրան
  const del = (await supabase.from('account_deletions').select('purge_after').maybeSingle()).data as { purge_after: string } | null;

  const lines = (ln.data ?? []).map(mapLine);
  const session: Session = del
    ? { kind: 'deleted', until: del.purge_after }
    : shopId
    ? { kind: 'shop', shopId }
    : wantBiz
      ? { kind: 'biz' }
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
            : { kind: 'none' };
  const data: Data = {
    ...emptyData,
    session,
    firms: (f.data ?? []).map(mapFirm),
    employees: (e.data ?? []).map(mapEmployee),
    shops: (s.data ?? []).map(mapShop),
    // Եթե խանութը գծի վրա է, առաքման օրերը վերցվում են գծից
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
    isPlatformAdmin: !!pa.data,
    perms: [],
    // այբբենական, «Այլ»-ը՝ վերջում
    categories: ((cats.data ?? []) as { name: string }[]).map((c) => c.name).sort((a, b) => (a === 'Այլ' ? 1 : b === 'Այլ' ? -1 : a.localeCompare(b, 'hy'))),
    driverProfile: dp.data ? mapDriverProfile(dp.data) : null,
    prices: {},
    credit: [],
  };

  // Աշխատողի համար՝ իր թույլտվությունները (կոճակները ցույց տալու համար. բազան էլ է ստուգում)
  if (session.kind === 'employee') {
    const [pm, dp2] = await Promise.all([supabase.rpc('my_permissions'), supabase.from('departments').select('name').order('name')]);
    data.perms = (pm.data ?? []) as Data['perms'];
    data.departments = ((dp2.data ?? []) as { name: string }[]).map((d) => d.name);
  }

  // Խանութի համար՝ իր գները և պահված ցուցակները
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
    session.kind === 'shop' && whIds.has(shopId!) ? supabase.rpc('wh_money_ok', { p_shop: shopId }) : Promise.resolve({ data: true }),
  ]);
  data.credit = ((cr.data ?? []) as { shop_id: string; firm_id: string; credit_limit: number; used: number; block: boolean }[])
    .map((x) => ({ shopId: x.shop_id, firmId: x.firm_id, limit: Number(x.credit_limit), used: Number(x.used), block: !!x.block }));
  data.moneyHidden = mo.data === false;
  if (data.moneyHidden) { data.debts = []; data.payments = []; }

  // Ընտրված խանութի տվյալները միայն (ուրիշ խանութներինը չխառնել)
  if (session.kind === 'shop' && (res[15].data ?? []).length > 1) {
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
