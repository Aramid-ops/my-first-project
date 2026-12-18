// SPEC §145. ⏰ Գների ժամեր (Երևան, UTC+4). եղած ապրանքի գինը՝ open–close, ուժի մեջ՝ apply ժամին. 🏷 զեղչ
import { currentLang, t } from './i18n';
import { useEffect, useState } from 'react';

import { supabase } from './supabase';
import type { Product } from './types';

export type PriceHours = { open: number; close: number; apply: number };
const defaults: PriceHours = { open: 12, close: 17, apply: 18 };

/** Ժամը Երևանում (Հայաստանը ամառային ժամ չունի) */
const yerevanHour = () => (new Date().getUTCHours() + 4) % 24;

export function usePriceHours(): PriceHours & { openNow: boolean } {
  const [h, setH] = useState<PriceHours>(defaults);
  useEffect(() => {
    let live = true;
    supabase.from('platform_settings').select('value').eq('key', 'prices').maybeSingle().then(({ data }) => {
      if (live && data?.value) setH({ ...defaults, ...(data.value as Partial<PriceHours>) });
    });
    return () => {
      live = false;
    };
  }, []);
  const now = yerevanHour();
  return { ...h, openNow: now >= h.open && now < h.close };
}

/** Նոր ապրանք (առաջին ժամը) կամ առանց գնի՝ գինը ազատ է փոխել */
export const priceFree = (p: Product) => !p.price || !p.createdAt || Date.now() - new Date(p.createdAt).getTime() < 3600_000;

/** §149. ♾ զեղչ՝ «մինչև անջատելը» (բազայում sale_until = 'infinity') */
export const FOREVER = 'infinity';
const untilMs = (s: string) => (s === FOREVER ? Infinity : new Date(s).getTime());

/** 🏷 Գործող զեղչի գինը (եթե կա) */
export const saleNow = (p: { salePrice?: number; saleUntil?: string }) =>
  p.salePrice && p.saleUntil && untilMs(p.saleUntil) > Date.now() ? p.salePrice : undefined;

/** «մինչև 20 դեկտեմբերի» կամ «♾ մինչև անջատելը» */
export const saleUntilText = (s: string) =>
  s === FOREVER ? t('♾ մինչև անջատելը') : t('մինչև {d}', { d: new Date(s).toLocaleDateString(currentLang() === 'ru' ? 'ru-RU' : 'hy-AM', { day: 'numeric', month: 'long' }) });

/** −N% (0՝ զեղչ չկա) */
export const offPct = (price: number, base: number) => (base > 0 && price < base ? Math.round((1 - price / base) * 100) : 0);

export type PriceChange = {
  product_id: string; firm_id: string; firm_name: string; name: string; image_url: string | null; unit: string;
  kind: 'price' | 'sale'; old_price: number; new_price: number; sale_until: string | null; at: string; linked: boolean;
};

/** 💲 Գնորդի գնած ապրանքների գների փոփոխությունները (վերջին `days` օր) */
export function usePriceChanges(shopId: string | undefined, days = 7): PriceChange[] | null {
  const [rows, setRows] = useState<PriceChange[] | null>(null);
  useEffect(() => {
    if (!shopId) return;
    let live = true;
    supabase.rpc('my_price_changes', { p_shop: shopId, p_days: days }).then(({ data }) => {
      if (live) setRows(((data ?? []) as PriceChange[]).map((r) => ({ ...r, old_price: Number(r.old_price), new_price: Number(r.new_price) })));
    });
    return () => {
      live = false;
    };
  }, [shopId, days]);
  return rows;
}

/** ▼ / ▲ / 🏷՝ ամեն ապրանքի վերջին փոփոխությունը */
export const changeMark = (c: PriceChange) => (c.kind === 'sale' ? '🏷' : c.new_price < c.old_price ? '▼' : '▲');
