// Հաշվի քաղվածք մեկ մատակարարի հետ (SPEC §52, կետ 9). առաքված պատվերներ (+), հաստատված վճարումներ (−),
// վերցված վերադարձներ (−)՝ ամսաթվով և մնացորդով։ Սպասող վճարումները՝ առանձին (դեռ պարտքից չեն հանված)։
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { exportCsv } from '@/lib/export';
import { formatAmd, toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { paymentMethodLabel, type PaymentMethod } from '@/lib/types';
import { Logo, Screen, styles, Title } from '@/lib/ui';

type Line = { key: string; date: string; kind: 'order' | 'pay' | 'return'; text: string; amount: number; orderId?: string };
type Pending = { id: string; date: string; amount: number; method: PaymentMethod };

const day = (iso: string) => iso.slice(0, 10).split('-').reverse().join('.');
/** UTC ժամանակը՝ տեղական օրով (կեսգիշերից հետո կատարվածը նախորդ օրը չընկնի) */
const local = (ts: string) => toISODate(new Date(ts));

export default function DebtStatement() {
  const { firmId } = useLocalSearchParams<{ firmId: string }>();
  const { session, firms, debts, moneyHidden, reload } = useStore();
  // §83. պահեստի աշխատողը գումարները չի տեսնում
  const shopId = session?.kind === 'shop' && !moneyHidden ? session.shopId : undefined;
  const firm = firms.find((f) => f.id === firmId);
  const [lines, setLines] = useState<Line[] | null>(null);
  const [pending, setPending] = useState<Pending[]>([]);

  const load = useCallback(async () => {
    if (!shopId || !firmId) return;
    const [o, p, r] = await Promise.all([
      supabase.from('orders').select('id, invoice_number, delivery_date, order_items(qty, sent_qty, actual_qty, price, final_price)').eq('shop_id', shopId).eq('firm_id', firmId).eq('status', 'delivered'),
      supabase.from('payments').select('id, amount, method, confirmed_at, marked_paid_by_shop_at').eq('shop_id', shopId).eq('firm_id', firmId),
      supabase.from('order_issues').select('id, amount, picked_at, created_at, order_id, orders!inner(shop_id, firm_id)').eq('status', 'picked').eq('orders.shop_id', shopId).eq('orders.firm_id', firmId),
    ]);
    type OI = { qty: number; sent_qty: number | null; actual_qty: number | null; price: number | null; final_price: number | null };
    const out: Line[] = [];
    for (const x of (o.data ?? []) as { id: string; invoice_number: string | null; delivery_date: string; order_items: OI[] }[]) {
      const sum = x.order_items.reduce((s, i) => s + Number(i.actual_qty ?? i.sent_qty ?? i.qty) * Number(i.final_price ?? i.price ?? 0), 0);
      out.push({ key: `o${x.id}`, date: x.delivery_date, kind: 'order', text: `🧾 Առաքված պատվեր${x.invoice_number ? ` · ֆակտուրա №${x.invoice_number}` : ''}`, amount: sum, orderId: x.id });
    }
    const wait: Pending[] = [];
    for (const x of (p.data ?? []) as { id: string; amount: number; method: PaymentMethod; confirmed_at: string | null; marked_paid_by_shop_at: string }[]) {
      if (x.confirmed_at) out.push({ key: `p${x.id}`, date: local(x.confirmed_at), kind: 'pay', text: `💳 Վճարում · ${paymentMethodLabel[x.method] ?? ''}`, amount: -Number(x.amount) });
      else wait.push({ id: x.id, date: local(x.marked_paid_by_shop_at), amount: Number(x.amount), method: x.method });
    }
    for (const x of (r.data ?? []) as unknown as { id: string; amount: number | null; picked_at: string | null; created_at: string; order_id: string }[]) {
      out.push({ key: `r${x.id}`, date: local(x.picked_at ?? x.created_at), kind: 'return', text: '↩️ Վերադարձ (վարորդը վերցրեց)', amount: -Number(x.amount ?? 0), orderId: x.order_id });
    }
    out.sort((a, b) => a.date.localeCompare(b.date));
    setLines(out);
    setPending(wait);
  }, [shopId, firmId]);
  useEffect(() => {
    load();
  }, [load]);

  if (!shopId) return <Redirect href="/" />;
  const debt = debts.find((d) => d.shopId === shopId && d.firmId === firmId)?.debt ?? 0;
  // մնացորդ՝ ամեն տողից հետո (հին → նոր), ցույց՝ նորից հին
  let bal = 0;
  const rows = (lines ?? []).map((l) => ({ ...l, bal: (bal += l.amount) })).reverse();
  const name = firm?.name ?? '';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/shop/debts'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        {firm ? <Logo name={name} uri={firm.logoUrl} bg={firm.color.bg} fg={firm.color.fg} size={40} /> : null}
        <Title sub="Հաշվի քաղվածք">{name}</Title>
      </View>
      <View style={[styles.card, { marginBottom: 10, alignItems: 'center', gap: 2 }]}>
        <Text style={styles.muted}>{debt < 0 ? 'Կանխավճար' : 'Պարտք'}</Text>
        <Text style={{ fontSize: 26, fontWeight: '800', color: debt > 0 ? colors.brandText : colors.primaryText }}>{formatAmd(Math.abs(debt))}</Text>
      </View>
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
        {pending.map((p) => (
          <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.muted, { flex: 1 }]}>⏳ {day(p.date)} · վճարում {formatAmd(p.amount)}՝ սպասում է մատակարարի հաստատման</Text>
            {/* §103. սխալ գումար → հետ կանչել և ուղարկել նորից */}
            <Pressable accessibilityRole="button" hitSlop={8} onPress={async () => {
              const { error } = await supabase.rpc('payment_recall', { p_id: p.id });
              if (!error) { await load(); reload(); }
            }}>
              <Text style={{ color: colors.warnText, fontWeight: '700' }}>✕ Հետ կանչել</Text>
            </Pressable>
          </View>
        ))}
        {lines === null ? <Text style={styles.muted}>Բեռնվում է…</Text> : null}
        {lines && !lines.length ? <Text style={styles.muted}>Դեռ գրառում չկա</Text> : null}
        {rows.map((l) => (
          <Pressable key={l.key} accessibilityRole={l.orderId ? 'button' : undefined} disabled={!l.orderId} onPress={() => l.orderId && router.push(`/shop/order/${l.orderId}`)}
            style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderLeftWidth: 4, borderLeftColor: l.amount > 0 ? colors.dark : l.kind === 'return' ? colors.blue : colors.primary }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.body}>{l.text}</Text>
              <Text style={styles.muted}>{day(l.date)}{l.orderId ? ' ›' : ''}</Text>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Text style={[styles.strong, { color: l.amount > 0 ? colors.text : colors.primaryText }]}>{l.amount > 0 ? '+' : '−'}{formatAmd(Math.abs(l.amount))}</Text>
              <Text style={styles.muted}>մնացորդ {l.bal < 0 ? `կանխավճար ${formatAmd(-l.bal)}` : formatAmd(l.bal)}</Text>
            </View>
          </Pressable>
        ))}
        {rows.length ? (
          <Pressable accessibilityRole="button" onPress={() => exportCsv(`${name}-քաղվածք`, [['Ամսաթիվ', 'Գրառում', 'Գումար', 'Մնացորդ'], ...rows.slice().reverse().map((l) => [day(l.date), l.text.replace(/^\S+ /, ''), Math.round(l.amount), Math.round(l.bal)])])} hitSlop={8}>
            <Text style={{ color: colors.primaryText, fontWeight: '700', textAlign: 'center', paddingVertical: 8 }}>⬇️ Excel</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
