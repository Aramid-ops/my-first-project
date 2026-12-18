import { t } from './i18n';
// SPEC §118. «📋 Իմ ապրանքները». սովորական պարբերականություն (🤖 Ինքը) կամ ֆիքսված օրեր; հիշեցում՝ օր առաջ
const DAY = 86400000;
const dayNo = (d: Date) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);

export type Stale = { usual: number; since: number; state: 'ok' | 'soon' | 'late'; text: string };

/** dates՝ պատվերի / մուտքի օրերը, fixed՝ 0 = 🤖 Ինքը (սովորականը՝ օրերի միջև տարբերության median, քիչ տվյալի դեպքում՝ 20) */
export function staleOf(dates: string[], fixed: number, now = new Date()): Stale {
  const days = [...new Set(dates.map((x) => dayNo(new Date(x))))].sort((a, b) => a - b);
  const gaps = days.slice(1).map((d, i) => d - days[i]).sort((a, b) => a - b);
  const mid = gaps.length ? (gaps.length % 2 ? gaps[(gaps.length - 1) / 2] : (gaps[gaps.length / 2 - 1] + gaps[gaps.length / 2]) / 2) : 0;
  const usual = fixed > 0 ? fixed : gaps.length ? Math.max(1, Math.round(mid)) : 20;
  const since = days.length ? dayNo(now) - days[days.length - 1] : 0;
  const state = since >= usual ? 'late' : since === usual - 1 ? 'soon' : 'ok';
  const text = state === 'late' ? (since === usual ? t('🔴 այսօր է օրը') : t('🔴 ուշանում է {n} օր', { n: since - usual })) : state === 'soon' ? t('⏰ վաղն է օրը') : '';
  return { usual, since, state, text };
}

export const agoText = (since: number) => (since === 0 ? t('այսօր') : since === 1 ? t('երեկ') : t('{n} օր առաջ', { n: since }));
