// Փուլ 3 (SPEC §45, §71). դիրք, 👍/👎, ✓ վահան, ❤ առողջ սնունդ
import { useEffect, useState } from 'react';

import { supabase } from './supabase';
import { t, tRec } from './i18n';

export type ScoreKind = 'shop' | 'firm' | 'user';
export type Badge = { id: string; level: number; up: number; down: number; shield: boolean; heart: boolean; stars?: number };
export type ScoreCard = {
  points: number;
  /** SPEC §71. ֆիրմա՝ ներկայիս աշխատողների դեռ չամրագրված բերած դիրքը (ներառված է points-ում) */
  brought?: number;
  /** §125. 0 չստուգված · 1 ✓ ստուգված · 2 ✦ առաջին գործից հետո · 3 🥇 Ոսկե */
  level: number;
  up: number;
  down: number;
  shield: boolean;
  verified: boolean;
  /** 🛡 վստահության ինդեքս 0–100 (ամեն գիշեր), gold_index՝ Ոսկեի շեմը */
  trust: number | null;
  gold: boolean;
  gold_index: number | null;
  override: boolean | null;
  role: string;
  items: { item: string; done: boolean }[];
};

/** §125. դիրքի նշանը ցանկերում */
export const levelMark = (level: number) => (level >= 3 ? '🥇' : level === 2 ? '✦' : level === 1 ? '✓' : '');
export const levelName = (level: number) => t(level >= 3 ? '🥇 Ոսկե' : level === 2 ? '✦ Ակտիվ' : level === 1 ? '✓ Ստուգված' : '🔒 Չստուգված');

/** §125. Օրվա «+N»-ի տողերը */
export const reasonLabel: Record<string, string> = tRec({
  shop_order: '📦 Առաքված պատվեր',
  shop_payment: '💳 Վճարում',
  shop_late_day: '⏰ Վճարման ուշացում',
  manager_order: '📦 Առաքված պատվեր',
  manager_new_shop: '🏪 Նոր գնորդ',
  up: '👍 Լավ գնահատական',
  down: '👎 Վատ գնահատական',
  brought: '📥 Աշխատողների բերած',
  admin: '🛡 Ադմին',
  // §71, §127. թիմի գործողություններ
  accept_order: '👔 Ընդունված պատվեր',
  packed: '📦 Հավաքված',
  invoice: '🧾 Ֆակտուրա',
  payment_confirm: '💳 Վճարման հաստատում',
  stock_count: '📋 Գույքագրում',
  return_received: '↩️ Վերադարձի ընդունում',
  driver_delivered: '🚚 Առաքված',
  crew_done: '💪 Բարձել / ստուգել',
  shop_received: '📥 Ստացա',
});

// Քարտը՝ մեկ անգամ բեռնված (գլխավոր էջ, զամբյուղ, ✓ կողպեքներ)
const cards = new Map<string, ScoreCard>();
// §209. տվյալները պահելուց հետո՝ բոլոր բաց քարտերը թարմանում են (առաջ ✓-ը երևում էր միայն փակել-բացելուց հետո)
let ver = 0;
const subs = new Set<(v: number) => void>();
export function refreshScores() {
  cards.clear();
  ver += 1;
  subs.forEach((f) => f(ver));
}
export function useScoreCard(kind: ScoreKind, id: string | undefined) {
  const key = id ? `${kind}:${id}` : '';
  // ուրիշ subject-ի քարտը չմնա (key-ով պահված վիճակ). §219. undefined՝ դեռ բեռնվում է, null՝ չկա
  const [st, setSt] = useState<{ key: string; c: ScoreCard | null | undefined }>({ key, c: key ? cards.get(key) : null });
  const c = st.key === key ? st.c : key ? cards.get(key) : null;
  const [v, setV] = useState(ver);
  useEffect(() => {
    subs.add(setV);
    return () => { subs.delete(setV); };
  }, []);
  useEffect(() => {
    if (!id) return;
    let live = true;
    supabase.rpc('score_card', { p_kind: kind, p_id: id }).then(({ data }) => {
      if (!live) return;
      if (!data) { setSt({ key: `${kind}:${id}`, c: null }); return; }
      cards.set(`${kind}:${id}`, data as ScoreCard);
      setSt({ key: `${kind}:${id}`, c: data as ScoreCard });
    });
    return () => { live = false; };
  }, [kind, id, v]);
  return c;
}

/** Վահանի ցանկի կետերը (ինչ լրացնել և որտեղ) */
export const shieldItemLabel: Record<string, string> = tRec({
  phone: '📞 Հեռախոս',
  logo: '🖼 Նկար / լոգո',
  gps: '📍 Հասցե քարտեզի վրա',
  tax_id: '🧾 ՀՎՀՀ',
  legal_name: '🏛 Իրավաբանական անվանում',
  address: '🏢 Հասցե',
  email: '✉️ Էլ. փոստ',
  activated: '🏦 Բանկային ակտիվացում',
  verified_firm: '✓ Աշխատում է ստուգված ֆիրմայում',
  license: '🪪 Վարորդական իրավունք (ստուգված)',
  vehicle: '🚚 Մեքենայի համարանիշ',
});

export const pct = (b: { up: number; down: number }) => (b.up + b.down ? Math.round((100 * b.up) / (b.up + b.down)) : null);

// Նշանները՝ մեկ անգամ բեռնված, հարցումները՝ միավորված (ցանկի 20 տողը՝ մեկ հարցում)
const cache = new Map<string, Badge>();
const queue: Record<ScoreKind, Set<string>> = { shop: new Set(), firm: new Set(), user: new Set() };
const listeners = new Set<() => void>();
let timer: ReturnType<typeof setTimeout> | null = null;

function flush() {
  timer = null;
  (Object.keys(queue) as ScoreKind[]).forEach((kind) => {
    const ids = [...queue[kind]];
    queue[kind].clear();
    if (!ids.length) return;
    supabase.rpc('public_badges', { p_kind: kind, p_ids: ids }).then(({ data }) => {
      for (const b of (data ?? []) as Badge[]) cache.set(`${kind}:${b.id}`, b);
      listeners.forEach((l) => l());
    });
  });
}

export function useBadges(kind: ScoreKind, ids: string[]) {
  const key = ids.filter(Boolean).sort().join(',');
  const [, bump] = useState(0);
  useEffect(() => {
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    const need = key ? key.split(',').filter((id) => !cache.has(`${kind}:${id}`)) : [];
    if (need.length) {
      need.forEach((id) => queue[kind].add(id));
      if (!timer) timer = setTimeout(flush, 30);
    }
    return () => {
      listeners.delete(l);
    };
  }, [kind, key]);
  return (id: string | undefined) => (id ? cache.get(`${kind}:${id}`) : undefined);
}

let healthy: Set<string> | null = null;
/** ❤ ապրանքների id-ները */
export function useHealthy() {
  const [set, setSet] = useState<Set<string>>(healthy ?? new Set());
  useEffect(() => {
    if (healthy) return;
    supabase.rpc('healthy_products').then(({ data }) => {
      healthy = new Set(((data ?? []) as { product_id: string }[]).map((r) => r.product_id));
      setSet(healthy);
    });
  }, []);
  return set;
}
