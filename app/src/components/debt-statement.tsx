// SPEC §52, §104. 📒 Հաշվի պատմություն (գնորդ ↔ մատակարար). առաքված պատվերներ (+, №-ով), հաստատված վճարումներ (−),
// վերցված վերադարձներ (−)՝ ամսաթվով և մնացորդով։ Սպասող վճարումները՝ առանձին (դեռ պարտքից չեն հանված)։
// Նույն ցանկը՝ գնորդի «Պարտք» էջում և մենեջերի գնորդի էջում։
// §208. ըստ ամսվա կամ ամսաթվերի (սկզբի մնացորդը՝ statement_opening), որոնում №/ֆակտուրայով՝ ամբողջ պատմության մեջ։
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { PayThumbs } from '@/components/score';
import { exportCsv } from '@/lib/export';
import { formatAmd, toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { paymentMethodLabel, type PaymentMethod } from '@/lib/types';
import { monthName } from '@/lib/stars';
import { Chips, Field, styles } from '@/lib/ui';

type Line = { key: string; date: string; kind: 'order' | 'pay' | 'return'; text: string; amount: number; orderId?: string; payId?: string };
type Pending = { id: string; date: string; amount: number; method: PaymentMethod };

const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
/** UTC ժամանակը՝ տեղական օրով (կեսգիշերից հետո կատարվածը նախորդ օրը չընկնի) */
const local = (ts: string) => toISODate(new Date(ts));
/** Երևանի օրվա սկիզբը (UTC+4)՝ ժամանակային դաշտերի ֆիլտրի համար (նույնը, ինչ statement_opening-ում) */
const dayStart = (iso: string) => `${iso}T00:00:00+04:00`;
const nextDay = (iso: string) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + 1); return toISODate(d); };
const shiftMonth = (ym: string, n: number) => { const d = new Date(`${ym}-15T12:00:00`); d.setMonth(d.getMonth() + n); return toISODate(d).slice(0, 7); };
const lastDay = (ym: string) => { const d = new Date(`${ym}-15T12:00:00`); d.setMonth(d.getMonth() + 1, 0); return toISODate(d); };
/** «օր.ամիս.տարի» → ISO կամ null */
const parseDmy = (v: string) => {
  const m = v.trim().match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
  if (!m) return null;
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return toISODate(new Date(`${iso}T12:00:00`)) === iso ? iso : null;
};
/** Supabase-ը մեկ հարցումով տալիս է ≤1000 տող → բերում ենք մաս-մաս */
async function all<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; ; i += 1000) {
    const { data, error } = await q(i, i + 999);
    if (error) throw error;
    const rows = (data ?? []) as T[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}
type OI = { qty: number; sent_qty: number | null; actual_qty: number | null; price: number | null; final_price: number | null };
type O = { id: string; order_no: number; invoice_number: string | null; delivery_date: string; order_items: OI[] };
const O_COLS = 'id, order_no, invoice_number, delivery_date, order_items(qty, sent_qty, actual_qty, price, final_price)';
const orderLine = (x: O): Line => ({
  key: `o${x.id}`, date: x.delivery_date, kind: 'order', orderId: x.id,
  text: `🧾 ${t('Պատվեր')} № ${x.order_no}${x.invoice_number ? ` · ${t('ֆակտուրա')} №${x.invoice_number}` : ''}`,
  amount: x.order_items.reduce((s, i) => s + Number(i.actual_qty ?? i.sent_qty ?? i.qty) * Number(i.final_price ?? i.price ?? 0), 0),
});

export function DebtStatement({ shopId, firmId, side, name }: { shopId: string; firmId: string; side: 'shop' | 'firm'; name: string }) {
  const { reload, session, employees } = useStore();
  // §125. 👍/👎՝ միայն ով կարող է (գնորդ, ֆիրմայի մենեջեր/ղեկավար/գրասենյակ)
  const meRole = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId)?.role : undefined;
  const canRate = side === 'shop' || ['manager', 'admin', 'staff'].includes(meRole ?? '');
  const [lines, setLines] = useState<Line[] | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  // §125. իմ 👍/👎 վճարումներին
  const [votes, setVotes] = useState<Record<string, boolean>>({});

  const today = toISODate(new Date());
  const [mode, setMode] = useState<'month' | 'range'>('month');
  const [month, setMonth] = useState(today.slice(0, 7));
  const [fromText, setFromText] = useState('');
  const [toText, setToText] = useState('');
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Line[] | null>(null);
  const [opening, setOpening] = useState(0);
  const [failed, setFailed] = useState(false);
  // ժամանակահատվածը (ներառյալ). սխալ ամսաթվի դեպքում՝ null (դեռ գրում է)
  const range = mode === 'month' ? { from: `${month}-01`, to: lastDay(month) } : (() => {
    const a = parseDmy(fromText), b = parseDmy(toText);
    return a && b && a <= b ? { from: a, to: b } : null;
  })();
  const from = range?.from, to = range?.to;

  const load = useCallback(async () => {
    if (!from || !to) return;
    setLines(null);
    setFailed(false);
    const a = dayStart(from), b = dayStart(nextDay(to));
    try {
      const [o, p, w, r, op] = await Promise.all([
        all<O>((i, j) => supabase.from('orders').select(O_COLS).eq('shop_id', shopId).eq('firm_id', firmId).eq('status', 'delivered').gte('delivery_date', from).lte('delivery_date', to).order('delivery_date').order('id').range(i, j)),
        all<{ id: string; amount: number; method: PaymentMethod; confirmed_at: string; confirmed_by: string | null }>((i, j) => supabase.from('payments').select('id, amount, method, confirmed_at, confirmed_by').eq('shop_id', shopId).eq('firm_id', firmId).gte('confirmed_at', a).lt('confirmed_at', b).order('confirmed_at').order('id').range(i, j)),
        supabase.from('payments').select('id, amount, method, marked_paid_by_shop_at').eq('shop_id', shopId).eq('firm_id', firmId).is('confirmed_at', null),
        all<{ id: string; amount: number | null; picked_at: string | null; created_at: string; order_id: string; orders: { order_no: number } }>((i, j) => supabase.from('order_issues').select('id, amount, picked_at, created_at, order_id, orders!order_issues_order_id_fkey!inner(shop_id, firm_id, order_no)').eq('status', 'picked').eq('orders.shop_id', shopId).eq('orders.firm_id', firmId).gte('picked_at', a).lt('picked_at', b).order('picked_at').order('id').range(i, j)),
        supabase.rpc('statement_opening', { p_shop: shopId, p_firm: firmId, p_before: from }),
      ]);
      const out: Line[] = o.map(orderLine);
      for (const x of p) out.push({ key: `p${x.id}`, date: local(x.confirmed_at), kind: 'pay', text: `💳 ${t('Վճարում')} · ${t(paymentMethodLabel[x.method] ?? '')}`, amount: -Number(x.amount), payId: x.confirmed_by ? x.id : undefined });
      for (const x of r) out.push({ key: `r${x.id}`, date: local(x.picked_at ?? x.created_at), kind: 'return', text: `↩️ ${t('Վերադարձ')} · № ${x.orders.order_no}`, amount: -Number(x.amount ?? 0), orderId: x.order_id });
      out.sort((m, n) => m.date.localeCompare(n.date));
      const ids = out.filter((l) => l.payId).map((l) => l.payId!);
      const chunks = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
      const vs = await Promise.all(chunks.map((c) => supabase.from('ratings').select('payment_id, up').in('payment_id', c)));
      setVotes(Object.fromEntries(vs.flatMap((v) => (v.data ?? []) as { payment_id: string; up: boolean }[]).map((x) => [x.payment_id, x.up])));
      setPending(((w.data ?? []) as { id: string; amount: number; method: PaymentMethod; marked_paid_by_shop_at: string }[]).map((x) => ({ id: x.id, date: local(x.marked_paid_by_shop_at), amount: Number(x.amount), method: x.method })));
      setOpening(Number(op.data ?? 0));
      setLines(out);
    } catch {
      setFailed(true);
      setLines([]);
    }
  }, [shopId, firmId, from, to]);

  // §208. որոնում՝ պատվերի № կամ ֆակտուրա, ամբողջ պատմության մեջ
  useEffect(() => {
    const s = q.trim().replace(/[,()%*\\]/g, '');
    if (!s) { Promise.resolve().then(() => setFound(null)); return; }
    const id = setTimeout(async () => {
      const or = /^\d+$/.test(s) ? `order_no.eq.${s},invoice_number.ilike.*${s}*` : `invoice_number.ilike.*${s}*`;
      const { data } = await supabase.from('orders').select(O_COLS).eq('shop_id', shopId).eq('firm_id', firmId).eq('status', 'delivered').or(or).order('delivery_date', { ascending: false }).limit(50);
      setFound(((data ?? []) as O[]).map(orderLine));
    }, 400);
    return () => clearTimeout(id);
  }, [q, shopId, firmId]);

  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  // մնացորդ՝ ամեն տողից հետո (հին → նոր), ցույց՝ նորից հին
  const rows = (lines ?? []).reduce<(Line & { bal: number })[]>((acc, l) => [...acc, { ...l, bal: (acc[acc.length - 1]?.bal ?? opening) + l.amount }], []).reverse();
  const bal = (v: number) => (v < 0 ? t('կանխավճար {sum}', { sum: formatAmd(-v) }) : formatAmd(v));
  const period = mode === 'month' ? monthName(`${month}-01`) : from && to ? `${day(from)}–${day(to)}` : '';

  return (
    <View style={{ gap: 8 }}>
      <Field label={t('🔍 Պատվերի № կամ ֆակտուրա')} value={q} onChangeText={setQ} />
      {found ? (
        <>
          {!found.length ? <Text style={styles.muted}>{t('Ոչինչ չգտնվեց')}</Text> : null}
          {found.map((l) => (
            <Pressable key={l.key} accessibilityRole="button" onPress={() => router.push(side === 'shop' ? `/shop/order/${l.orderId}` : `/firm/order/${l.orderId}`)} style={[styles.card, { gap: 4, paddingVertical: 10 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>{l.text}</Text>
                <Text style={styles.strong}>{formatAmd(l.amount)}</Text>
              </View>
              <Text style={styles.muted}>{day(l.date)} ›</Text>
            </Pressable>
          ))}
        </>
      ) : null}
      {!found ? (
        <>
          <Chips options={[{ value: 'month', label: t('Ամիս') }, { value: 'range', label: t('📅 Ամսաթվերով') }]} value={mode} onChange={setMode} />
          {mode === 'month' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Նախորդ ամիս')} onPress={() => setMonth(shiftMonth(month, -1))} hitSlop={12}>
                <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
              </Pressable>
              <Text style={[styles.strong, { flex: 1, textAlign: 'center' }]}>{monthName(`${month}-01`)}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Հաջորդ ամիս')} disabled={month >= today.slice(0, 7)} onPress={() => setMonth(shiftMonth(month, 1))} hitSlop={12}>
                <Text style={{ fontSize: 24, color: month >= today.slice(0, 7) ? colors.textMuted : colors.text }}>›</Text>
              </Pressable>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <View style={{ flex: 1 }}><Field label={t('Սկսած')} placeholder="01.01.2026" value={fromText} onChangeText={setFromText} /></View>
              <View style={{ flex: 1 }}><Field label={t('Մինչև')} placeholder={day(today)} value={toText} onChangeText={setToText} /></View>
            </View>
          )}
          {mode === 'range' && !range ? <Text style={styles.muted}>{t('Գրեք ամսաթվերը՝ օր.ամիս.տարի')}</Text> : null}
          {pending.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.muted, { flex: 1 }]}>⏳ {day(p.date)} · {side === 'shop' ? t('վճարում {sum}՝ սպասում է մատակարարի հաստատման', { sum: formatAmd(p.amount) }) : t('վճարում {sum}՝ սպասում է հաստատման', { sum: formatAmd(p.amount) })}</Text>
              {/* §103. սխալ գումար → գնորդը հետ է կանչում և ուղարկում նորից */}
              {side === 'shop' ? (
                <Pressable accessibilityRole="button" hitSlop={8} onPress={async () => {
                  const { error } = await supabase.rpc('payment_recall', { p_id: p.id });
                  if (!error) { await load(); reload(); }
                }}>
                  <Text style={{ color: colors.warnText, fontWeight: '400' }}>{t('✕ Հետ կանչել')}</Text>
                </Pressable>
              ) : null}
            </View>
          ))}
          {range && lines === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
          {failed ? <Text style={{ color: colors.warnText }}>{t('Չհաջողվեց')}</Text> : null}
          {range && lines && !lines.length && !failed ? <Text style={styles.muted}>{t('Այս ժամանակահատվածում գրառում չկա')}</Text> : null}
          {rows.length ? <Text style={styles.muted}>{t('Նորերը՝ վերևում')}</Text> : null}
          {rows.map((l, i) => (
            <Pressable key={l.key} accessibilityRole={l.orderId ? 'button' : undefined} disabled={!l.orderId}
              onPress={() => l.orderId && router.push(side === 'shop' ? `/shop/order/${l.orderId}` : `/firm/order/${l.orderId}`)}
              style={[styles.card, { gap: 4, paddingVertical: 10, borderLeftWidth: 4, borderLeftColor: l.amount > 0 ? colors.dark : l.kind === 'return' ? colors.blue : colors.primary }]}>
              {/* §182. 2 հարկ. նեղ էկրանին ձախ գրությունը չի սեղմվում մինչև 0 */}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>{l.text}</Text>
                <Text style={[styles.strong, { color: l.amount > 0 ? colors.text : colors.primaryText }]}>{l.amount > 0 ? '+' : '−'}{formatAmd(Math.abs(l.amount))}</Text>
              </View>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.muted, { flex: 1 }]} numberOfLines={1}>
                  {day(l.date)}{l.orderId ? ' ›' : ''} · {t('մնացորդ՝')} {bal(l.bal)}{i === 0 && to && to >= today ? t(' (այսօր)') : ''}
                </Text>
                {l.payId && canRate ? <PayThumbs paymentId={l.payId} voted={votes[l.payId]} onDone={load} /> : null}
              </View>
            </Pressable>
          ))}
          {range && lines ? <Text style={[styles.muted, { textAlign: 'center' }]}>{t('Մնացորդ {d}-ի դրությամբ՝ {sum}', { d: day(from!), sum: bal(opening) })}</Text> : null}
          {rows.length ? (
            <Pressable accessibilityRole="button" onPress={() => exportCsv(`${name}-${t('քաղվածք')}-${period}`, [[t('Ամսաթիվ'), t('Գրառում'), t('Գումար'), t('Մնացորդ')], [day(from!), t('Սկզբի մնացորդ'), '', Math.round(opening)], ...rows.slice().reverse().map((l) => [day(l.date), l.text.replace(/^\S+ /, ''), Math.round(l.amount), Math.round(l.bal)])])} hitSlop={8}>
              <Text style={{ color: colors.primaryText, fontWeight: '400', textAlign: 'center', paddingVertical: 8 }}>⬇️ Excel · {period}</Text>
            </Pressable>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
