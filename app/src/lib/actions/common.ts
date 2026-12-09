import type { ActionCtx, Data } from '../store-types';
import { supabase } from '../supabase';

type Query = PromiseLike<{ error: { message: string } | null }>;
type Local = (d: Data) => Partial<Data>;

/**
 * Կատարում է հարցումը (SPEC §87). local-ը էկրանը փոխում է միանգամից, թարմացումը՝ հետին պլանում։
 * Սխալի դեպքում՝ վերաբեռնում (նախկին վիճակը) և սխալի տեքստը, այլապես՝ null
 */
export async function run(c: ActionCtx, q: Query, local?: Local): Promise<string | null> {
  if (local) c.patch(local);
  const { error } = await q;
  if (error) await c.reload();
  else c.sync();
  return error?.message ?? null;
}

/** բազայի դաշտեր (snake_case) → հավելվածի (camelCase). null → undefined */
const camel = (p: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(p).map(([k, v]) => [k.replace(/_([a-z])/g, (_, x: string) => x.toUpperCase()), v ?? undefined]));

type Rows = 'firms' | 'lines' | 'links' | 'orders' | 'products' | 'payments' | 'employees' | 'shops' | 'textOrders';
/** տեղային փոփոխություն. key ցանկում match-ին համապատասխանողներին ավելացնել dbPatch-ը */
export const local =
  <K extends Rows>(key: K, match: (x: Data[K][number]) => boolean, dbPatch: Record<string, unknown>): Local =>
  (d) => ({ [key]: (d[key] as Data[K][number][]).map((x) => (match(x) ? { ...x, ...camel(dbPatch) } : x)) });

/** Պատվերի պատմության գրառում. անունը և ժամը լրացնում է բազան (order_events_fill) */
export const addEvent = (orderId: string, text: string) => supabase.from('order_events').insert({ order_id: orderId, actor_name: '', text });
