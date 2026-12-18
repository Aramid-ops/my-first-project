// SPEC §142, §164. ⭐ Աստղեր (մնում են միշտ), ⭐ Վստահելի գործընկերներ, 🗳 քվեարկություն, առաջադրում
import { useStore } from './store';
import type { ScoreKind } from './scores';
import { t } from './i18n';

export type TopTab = 'shop' | 'firm' | 'manager' | 'staff';
export type StarItem = { badge: string; source: 'admin' | 'vote' | 'nomination'; month: string | null; votes: number | null; at: string; message: string | null };
/** points՝ վստահության ընդհանուր թիվը (աշխատանք + ⭐ + ամսվա միավոր), work՝ միայն աշխատանքից (0–100) */
export type TopRow = { id: string; place: number; points: number; work?: number; name: string; sub: string | null; firm: string | null; stars: number; me: boolean };
export type TopMe = { name: string; place: number | null; points: number; need: number };
export type Top = { rows: TopRow[]; me: TopMe | null };

/** §178. ⭐ Վստահելի (ըստ դիտողի) և 🏆 Թոփ (բոլորին) ներդիրները */
export const BEST_TABS: { value: TopTab; label: string }[] = [
  { value: 'firm', label: '🏭 Ֆիրմաներ' },
  { value: 'manager', label: '💼 Մենեջերներ' },
  { value: 'shop', label: '🏪 Գնորդներ' },
];

const MONTHS = ['Հունվար', 'Փետրվար', 'Մարտ', 'Ապրիլ', 'Մայիս', 'Հունիս', 'Հուլիս', 'Օգոստոս', 'Սեպտեմբեր', 'Հոկտեմբեր', 'Նոյեմբեր', 'Դեկտեմբեր'];
/** «Նոյեմբեր 2026» */
export const monthName = (iso: string) => `${t(MONTHS[Number(iso.slice(5, 7)) - 1])} ${iso.slice(0, 4)}`;

/** Ում աստղերն են իմ գլխավոր էջում. գնորդ՝ գնորդինը, ղեկավար՝ ֆիրմայինը, մնացածը՝ իրենը */
export function useStarSubject(): { kind: ScoreKind; id: string; tab: TopTab } | null {
  const { session, employees, userId } = useStore();
  if (!session) return null;
  if (session.kind === 'shop') return { kind: 'shop', id: session.shopId, tab: 'shop' };
  if (session.kind === 'driverSelf' || session.kind === 'free') return userId ? { kind: 'user', id: userId, tab: 'staff' } : null;
  if (session.kind !== 'employee') return null;
  if (session.role === 'admin') {
    const firmId = employees.find((e) => e.id === session.employeeId)?.firmId;
    return firmId ? { kind: 'firm', id: firmId, tab: 'firm' } : null;
  }
  return userId ? { kind: 'user', id: userId, tab: session.role === 'manager' ? 'manager' : 'staff' } : null;
}
