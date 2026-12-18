import { t } from './i18n';
import type { Employee, Firm, Product, Weekday } from './types';

/** Քանակի հաջորդ արժեքը «+» սեղմելիս. 0 → նվազագույն, հետո՝ քայլով */
export function incQty(p: Product, qty: number): number {
  if (qty < p.minQty) return p.minQty;
  return round(qty + p.step);
}

/** Քանակի նախորդ արժեքը «−» սեղմելիս. նվազագույնից ցածր → 0 */
export function decQty(p: Product, qty: number): number {
  const next = round(qty - p.step);
  return next < p.minQty ? 0 : next;
}

/** Ճի՞շտ է քանակը ըստ նվազագույնի և քայլի */
export function isValidQty(p: Product, qty: number): boolean {
  if (qty === 0) return true;
  if (qty < p.minQty) return false;
  const k = (qty - p.minQty) / p.step;
  return Math.abs(k - Math.round(k)) < 1e-9;
}

function round(n: number) {
  return Math.round(n * 1000) / 1000;
}

const weekdayNames = ['', 'երկուշաբթի', 'երեքշաբթի', 'չորեքշաբթի', 'հինգշաբթի', 'ուրբաթ', 'շաբաթ', 'կիրակի'];

/** JS-ի getDay() (0 = կիրակի) → 1..7 (1 = երկուշաբթի) */
function weekdayOf(d: Date): Weekday {
  const js = d.getDay();
  return (js === 0 ? 7 : js) as Weekday;
}

/**
 * Առաքման հաջորդ օրը՝ ըստ գծի օրերի (§4.2)։
 * Պատվերը ամենաշուտը վաղն է առաքվում; դատարկ ցուցակ = ամեն օր։
 */
export function nextDeliveryDate(days: Weekday[], from: Date = new Date(), cutoff?: string): Date {
  const d = new Date(from);
  d.setHours(0, 0, 0, 0);
  // Վերջնաժամից հետո՝ վաղվա գիծը բաց է թողնվում (պատվերը գնում է հաջորդ գծին)
  const late = !!cutoff && `${`${from.getHours()}`.padStart(2, '0')}:${`${from.getMinutes()}`.padStart(2, '0')}` >= cutoff;
  for (let i = late ? 2 : 1; i <= 8; i++) {
    const c = new Date(d);
    c.setDate(d.getDate() + i);
    if (days.length === 0 || days.includes(weekdayOf(c))) return c;
  }
  return d;
}

export function deliveryLabel(date: Date, from: Date = new Date()): string {
  const a = new Date(from);
  a.setHours(0, 0, 0, 0);
  const diff = Math.round((date.getTime() - a.getTime()) / 86400000);
  if (diff === 1) return t('վաղը');
  return t(weekdayNames[weekdayOf(date)]);
}

export function toISODate(d: Date): string {
  const m = `${d.getMonth() + 1}`.padStart(2, '0');
  const day = `${d.getDate()}`.padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function formatAmd(n: number): string {
  return `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} ֏`;
}

/** §103. Քանակով ապրանքի վիճակը. 'out'՝ վերջացել է, 'low'՝ ≤10% վերջին մուտքից, null՝ կարգին է կամ առանց քանակի */
export function stockLow(p: Product, balance: number): 'out' | 'low' | null {
  if (!p.trackStock) return null;
  if (balance <= 0) return 'out';
  return p.stockBase && balance <= p.stockBase * 0.1 ? 'low' : null;
}

export function formatQty(p: Product, qty: number): string {
  return `${p.weighed ? t('մոտ ') : ''}${qty} ${t(p.unit)}`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${`${d.getHours()}`.padStart(2, '0')}:${`${d.getMinutes()}`.padStart(2, '0')}`;
}

/** «27.11 · 18:40» */
export function formatDayTime(iso: string): string {
  const d = new Date(iso);
  return `${`${d.getDate()}`.padStart(2, '0')}.${`${d.getMonth() + 1}`.padStart(2, '0')} · ${formatTime(iso)}`;
}

/** Հեռախոսահամար՝ «+» և միայն թվեր (օր.՝ «077 12-34-56» → «+37477123456») */
export function normalizePhone(v: string): string {
  let d = v.replace(/\D/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.length === 9 && d.startsWith('0')) d = `374${d.slice(1)}`; // 0XX XXXXXX → Հայաստան
  else if (d.length === 8) d = `374${d}`;
  return d ? `+${d}` : '';
}

/** Հայաստան՝ +374 և 8 թիվ; այլ երկրներ՝ 10–15 թիվ */
export function isValidPhone(v: string): boolean {
  const d = normalizePhone(v).slice(1);
  return d.startsWith('374') ? d.length === 11 : d.length >= 10 && d.length <= 15;
}

/** Մինչև երբ պատվիրել, որ հասցնի այս առաքմանը. «այսօր մինչև 17:00» / «կիրակի մինչև 17:00» (առաքումից մեկ օր առաջ) */
export function orderDeadlineLabel(delivery: Date, cutoff?: string, from: Date = new Date()): string {
  const day = new Date(delivery);
  day.setDate(day.getDate() - 1);
  const a = new Date(from);
  a.setHours(0, 0, 0, 0);
  day.setHours(0, 0, 0, 0);
  const name = day.getTime() === a.getTime() ? t('այսօր') : t(weekdayNames[weekdayOf(day)]);
  return cutoff ? t('{d} մինչև {c}', { d: name, c: cutoff }) : t('{d} ներառյալ', { d: name });
}

/** Ֆիրման ունի՞ գործող ղեկավար (նույնը, ինչ բազայում՝ firm_has_admin). եթե ոչ՝ մենեջերը ինքն է հաստատում և կարգավորում */
export function firmHasAdmin(employees: Employee[], firm?: Firm): boolean {
  return !!firm && firm.verified !== false && employees.some((e) => e.firmId === firm.id && e.role === 'admin' && e.active !== false && e.hasAccount);
}

/** «Աջափնյակ, Կոմիտաս 5». թաղամասը չի կրկնվում, եթե արդեն կա հասցեում */
export function placeLine(district?: string | null, address?: string | null, sep = ', '): string {
  if (district && address && address.includes(district)) return address;
  return [district ? t(district) : null, address].filter(Boolean).join(sep);
}

/** §169. Supabase auth-ի սխալները՝ հայերեն (անծանոթը՝ ինչպես կա) */
export function authError(e: { message: string; status?: number; code?: string }): string {
  const m = e.message;
  if (e.status === 429 || /rate limit|too many/i.test(m)) return t('Շատ փորձեր. փորձեք մի քիչ ուշ (մոտ 1 ժամից)');
  if (/already (registered|been registered)|user_already_exists/i.test(m + (e.code ?? ''))) return t('Այս փոստով արդեն գրանցված եք. մտեք «Մուտք»-ով կամ վերականգնեք գաղտնաբառը');
  if (/email not confirmed/i.test(m)) return t('📩 Փոստը դեռ հաստատված չէ. բացեք մեր նամակը (ստուգեք նաև Spam-ը)');
  if (/invalid login credentials/i.test(m)) return t('Փոստը կամ գաղտնաբառը սխալ է');
  if (/invalid.*email|email.*invalid/i.test(m)) return t('Էլ. փոստը սխալ է գրված');
  if (/password/i.test(m) && /(weak|short|at least|characters)/i.test(m)) return t('Գաղտնաբառը թույլ է. գրեք առնվազն 8 նիշ՝ տառ և թիվ');
  if (/banned/i.test(m)) return t('⛔ Ձեր հաշիվը ժամանակավորապես արգելափակված է։ Հարցերի համար՝ գրեք մեզ։');
  if (/fetch|network/i.test(m)) return t('Կապ չկա. ստուգեք ինտերնետը');
  return m;
}

// §206. Ամսաթիվ՝ առանց Intl-ի (Android/Chrome-ում hy-AM-ը չկա և ցույց է տալիս 12/29/2026)
const pad2 = (n: number) => `${n}`.padStart(2, '0');
const MONTHS_GEN = ['հունվարի', 'փետրվարի', 'մարտի', 'ապրիլի', 'մայիսի', 'հունիսի', 'հուլիսի', 'օգոստոսի', 'սեպտեմբերի', 'հոկտեմբերի', 'նոյեմբերի', 'դեկտեմբերի'];
/** «29.12.2026» */
export const dmy = (iso: string | number | Date) => { const d = new Date(iso); return `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.${d.getFullYear()}`; };
/** «29.12.2026, 14:05» */
export const dmyTime = (iso: string | number | Date) => { const d = new Date(iso); return `${dmy(d)}, ${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
/** «29 դեկտեմբերի» / «29 декабря» */
export const dayMonth = (iso: string | number | Date) => { const d = new Date(iso); return `${d.getDate()} ${t(MONTHS_GEN[d.getMonth()])}`; };
