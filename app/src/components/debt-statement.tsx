// SPEC §52, §104. 📒 Հաշվի պատմություն (գնորդ ↔ մատակարար). առաքված պատվերներ (+, №-ով), հաստատված վճարումներ (−),
// վերցված վերադարձներ (−)՝ ամսաթվով և մնացորդով։ Սպասող վճարումները՝ առանձին (դեռ պարտքից չեն հանված)։
// Նույն ցանկը՝ գնորդի «Պարտք» էջում և մենեջերի գնորդի էջում։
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
import { styles } from '@/lib/ui';

type Line = { key: string; date: string; kind: 'order' | 'pay' | 'return'; text: string; amount: number; orderId?: string; payId?: string };
type Pending = { id: string; date: string; amount: number; method: PaymentMethod };

const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
/** UTC ժամանակը՝ տեղական օրով (կեսգիշերից հետո կատարվածը նախորդ օրը չընկնի) */
const local = (ts: string) => toISODate(new Date(ts));

export function DebtStatement({ shopId, firmId, side, name }: { shopId: string; firmId: string; side: 'shop' | 'firm'; name: string }) {
  const { reload, session, employees } = useStore();
  // §125. 👍/👎՝ միայն ով կարող է (գնորդ, ֆիրմայի մենեջեր/ղեկավար/գրասենյակ)
  const meRole = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId)?.role : undefined;
  const canRate = side === 'shop' || ['manager', 'admin', 'staff'].includes(meRole ?? '');
  const [lines, setLines] = useState<Line[] | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);
  // §125. իմ 👍/👎 վճարումներին
  const [votes, setVotes] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    const [o, p, r] = await Promise.all([
      supabase.from('orders').select('id, order_no, invoice_number, delivery_date, order_items(qty, sent_qty, actual_qty, price, final_price)').eq('shop_id', shopId).eq('firm_id', firmId).eq('status', 'delivered'),
      supabase.from('payments').select('id, amount, method, confirmed_at, confirmed_by, marked_paid_by_shop_at').eq('shop_id', shopId).eq('firm_id', firmId),
      supabase.from('order_issues').select('id, amount, picked_at, created_at, order_id, orders!inner(shop_id, firm_id, order_no)').eq('status', 'picked').eq('orders.shop_id', shopId).eq('orders.firm_id', firmId),
    ]);
    type OI = { qty: number; sent_qty: number | null; actual_qty: number | null; price: number | null; final_price: number | null };
    const out: Line[] = [];
    for (const x of (o.data ?? []) as { id: string; order_no: number; invoice_number: string | null; delivery_date: string; order_items: OI[] }[]) {
      const sum = x.order_items.reduce((s, i) => s + Number(i.actual_qty ?? i.sent_qty ?? i.qty) * Number(i.final_price ?? i.price ?? 0), 0);
      out.push({ key: `o${x.id}`, date: x.delivery_date, kind: 'order', text: `🧾 ${t('Պատվեր')} № ${x.order_no}${x.invoice_number ? ` · ${t('ֆակտուրա')} №${x.invoice_number}` : ''}`, amount: sum, orderId: x.id });
    }
    const wait: Pending[] = [];
    for (const x of (p.data ?? []) as { id: string; amount: number; method: PaymentMethod; confirmed_at: string | null; confirmed_by: string | null; marked_paid_by_shop_at: string }[]) {
      if (x.confirmed_at) out.push({ key: `p${x.id}`, date: local(x.confirmed_at), kind: 'pay', text: `💳 ${t('Վճարում')} · ${t(paymentMethodLabel[x.method] ?? '')}`, amount: -Number(x.amount), payId: x.confirmed_by ? x.id : undefined });
      else wait.push({ id: x.id, date: local(x.marked_paid_by_shop_at), amount: Number(x.amount), method: x.method });
    }
    for (const x of (r.data ?? []) as unknown as { id: string; amount: number | null; picked_at: string | null; created_at: string; order_id: string; orders: { order_no: number } }[]) {
      out.push({ key: `r${x.id}`, date: local(x.picked_at ?? x.created_at), kind: 'return', text: `↩️ ${t('Վերադարձ')} · № ${x.orders.order_no}`, amount: -Number(x.amount ?? 0), orderId: x.order_id });
    }
    out.sort((a, b) => a.date.localeCompare(b.date));
    const ids = out.filter((l) => l.payId).map((l) => l.payId!);
    const chunks = Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
    const vs = await Promise.all(chunks.map((c) => supabase.from('ratings').select('payment_id, up').in('payment_id', c)));
    setVotes(Object.fromEntries(vs.flatMap((v) => (v.data ?? []) as { payment_id: string; up: boolean }[]).map((x) => [x.payment_id, x.up])));
    setLines(out);
    setPending(wait);
  }, [shopId, firmId]);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);

  // մնացորդ՝ ամեն տողից հետո (հին → նոր), ցույց՝ նորից հին
  const rows = (lines ?? []).reduce<(Line & { bal: number })[]>((acc, l) => [...acc, { ...l, bal: (acc[acc.length - 1]?.bal ?? 0) + l.amount }], []).reverse();

  return (
    <View style={{ gap: 8 }}>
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
      {lines === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
      {lines && !lines.length ? <Text style={styles.muted}>{t('Դեռ գրառում չկա')}</Text> : null}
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
              {day(l.date)}{l.orderId ? ' ›' : ''} · {t('մնացորդ՝')} {l.bal < 0 ? t('կանխավճար {sum}', { sum: formatAmd(-l.bal) }) : formatAmd(l.bal)}{i === 0 ? t(' (այսօր)') : ''}
            </Text>
            {l.payId && canRate ? <PayThumbs paymentId={l.payId} voted={votes[l.payId]} onDone={load} /> : null}
          </View>
        </Pressable>
      ))}
      {rows.length ? (
        <Pressable accessibilityRole="button" onPress={() => exportCsv(`${name}-քաղվածք`, [[t('Ամսաթիվ'), t('Գրառում'), t('Գումար'), t('Մնացորդ')], ...rows.slice().reverse().map((l) => [day(l.date), l.text.replace(/^\S+ /, ''), Math.round(l.amount), Math.round(l.bal)])])} hitSlop={8}>
          <Text style={{ color: colors.primaryText, fontWeight: '400', textAlign: 'center', paddingVertical: 8 }}>⬇️ Excel</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
