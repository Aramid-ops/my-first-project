// SPEC §201. Լեզու՝ ՀԱՅ · РУС. տեքստերը կոդում մնում են հայերեն, `t('…')`-ն ռուսերենի դեպքում վերադարձնում է թարգմանությունը
// (բառարանը՝ `i18n-ru.ts`)։ Չթարգմանվածը՝ հայերեն (փուլերով ենք թարգմանում)։ `{n}`՝ փոփոխական։
import AsyncStorage from '@react-native-async-storage/async-storage';

import { RU } from './i18n-ru';

export type Lang = 'hy' | 'ru';
const KEY = 'matakarar.lang';
let lang: Lang = 'hy';

export const currentLang = () => lang;

/** Թարգմանում է հայերեն տեքստը ընթացիկ լեզվով. vars՝ `{n}` տեղադրումներ */
export function t(hy: string, vars?: Record<string, unknown>): string {
  let s = lang === 'ru' ? RU[hy] ?? hy : hy;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.split(`{${k}}`).join(v == null ? '' : String(v));
  return s;
}

/** Ցուցակ-բառարան (օր.՝ `permLabel`)՝ արժեքը կարդալիս թարգմանվում է */
export const tRec = <T extends Record<string, string>>(o: T): T =>
  new Proxy(o, { get: (x, k) => (typeof k === 'string' && typeof x[k] === 'string' ? t(x[k]) : Reflect.get(x, k)) });

/** Բացելիս՝ պահված լեզուն (մինչ էջերը կնկարվեն) */
export async function applyLang() {
  const saved = await AsyncStorage.getItem(KEY).catch(() => null);
  lang = saved === 'ru' ? 'ru' : 'hy';
}

const subs = new Set<() => void>();
/** _layout-ը լսում է և վերանկարում էջերը (`repaint`) */
export function onLangChange(f: () => void) {
  subs.add(f);
  return () => {
    subs.delete(f);
  };
}

export async function setLang(l: Lang) {
  if (l === lang) return;
  lang = l;
  await AsyncStorage.setItem(KEY, l).catch(() => {});
  subs.forEach((f) => f());
}

/** Chips-ի ընտրանքներ՝ պիտակները թարգմանված (ցուցակները մնում են հայերեն մոդուլի մակարդակում) */
export const tOpts = <T extends { label: string }>(opts: readonly T[]): T[] => opts.map((o) => ({ ...o, label: t(o.label) }));
