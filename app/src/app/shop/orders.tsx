// Խանութի պատվերները՝ ըստ օրերի. հավելվածի մատակարարներին + WhatsApp / Viber / SMS-ով ուղարկվածները
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { MyItems } from '@/components/my-items';
import { RefreshScroll } from '@/components/refresh-scroll';
import { formatAmd, formatTime, toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { shopStatusLabel } from '@/lib/types';
import { Logo, Pill, Screen, styles, Title } from '@/lib/ui';

type ExtOrder = { id: string; supplier_name: string; channel: 'whatsapp' | 'viber' | 'sms'; text: string; created_at: string };
const channelLabel = { whatsapp: 'WhatsApp', viber: 'Viber', sms: 'SMS' };

function dayTitle(iso: string) {
  const day = toISODate(new Date(iso));
  const today = new Date();
  if (day === toISODate(today)) return 'Այսօր';
  if (day === toISODate(new Date(today.getTime() - 86400000))) return 'Երեկ';
  const [, m, d] = day.split('-');
  return `${d}.${m}`;
}

export default function ShopOrders() {
  const { session, orders, firms, employees, links, debts, moneyHidden, deliveryText, cutoffOf } = useStore();
  const [ext, setExt] = useState<ExtOrder[]>([]);
  const [openExt, setOpenExt] = useState<string | null>(null);
  // §102. [Պատվերներ | 📋 Իմ ապրանքները]՝ առանց նոր իկոնի
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const items = tab === 'items';
  useEffect(() => {
    supabase
      .from('external_orders')
      .select('id, supplier_name, channel, text, created_at')
      .gte('created_at', new Date(Date.now() - 90 * 86400000).toISOString())
      .order('created_at', { ascending: false })
      .then(({ data }) => setExt((data ?? []) as ExtOrder[]));
  }, []);
  if (session?.kind !== 'shop') return <Redirect href="/" />;

  // Մեկ ցուցակ՝ նորից հին, օրերի վերնագրերով. §104. ավարտվածները՝ միայն այսօր (հետո՝ «📒 Հաշվի պատմություն»-ում)
  const today = toISODate(new Date());
  const current = (o: (typeof orders)[number]) => !['delivered', 'returned'].includes(o.status) || toISODate(new Date(o.events[o.events.length - 1]?.at ?? o.createdAt)) === today;
  const rows = [
    ...orders.filter((o) => o.shopId === session.shopId && current(o) && !links.some((l) => l.shopId === o.shopId && l.firmId === o.firmId && l.archived)).map((o) => ({ at: o.createdAt, app: o, ext: undefined })),
    ...ext.map((e) => ({ at: e.created_at, app: undefined, ext: e })),
  ].sort((a, b) => b.at.localeCompare(a.at));

  // §108. ամփոփում (նախկինում՝ գլխավոր էջում). ընթացքում / ճանապարհին / այսօր առաքված, պարտք, պատվիրելու ժամկետ
  const mineO = orders.filter((o) => o.shopId === session.shopId);
  const active = mineO.filter((o) => ['sent', 'accepted', 'preparing', 'on_the_way'].includes(o.status));
  const onWay = active.filter((o) => o.status === 'on_the_way').length;
  const doneToday = mineO.filter((o) => o.status === 'delivered' && toISODate(new Date(o.events[o.events.length - 1]?.at ?? o.createdAt)) === today).length;
  const debt = debts.filter((d) => d.shopId === session.shopId).reduce((sum, d) => sum + d.debt, 0);
  const nowD = new Date();
  const soon = links
    .filter((l) => l.shopId === session.shopId && l.status === 'active' && cutoffOf(l))
    .map((l) => { const [h, m] = cutoffOf(l)!.split(':').map(Number); return { name: firms.find((f) => f.id === l.firmId)?.name ?? '', left: h * 60 + m - (nowD.getHours() * 60 + nowD.getMinutes()) }; })
    .filter((x) => x.left > 0)
    .sort((a, b) => a.left - b.left)[0];

  let lastDay = '';
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.replace('/shop')} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title>Պատվերներ</Title>
      </View>
      <View style={{ flexDirection: 'row', backgroundColor: colors.border, borderRadius: radius.md, padding: 4, marginVertical: 6 }}>
        {[['', 'Պատվերներ'], ['items', '📋 Իմ ապրանքները']].map(([k, label]) => (
          <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: (tab ?? '') === k }} onPress={() => router.setParams({ tab: k })}
            style={{ flex: 1, minHeight: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: (tab ?? '') === k ? colors.card : 'transparent' }}>
            <Text style={{ fontWeight: '700', color: (tab ?? '') === k ? colors.text : colors.textMuted }}>{label}</Text>
          </Pressable>
        ))}
      </View>

      <RefreshScroll contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {items ? <MyItems shopId={session.shopId} /> : null}
        {!items ? (
          <View style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {[[active.length, 'ընթացքում'], [onWay, '🚚 ճանապարհին'], [doneToday, '✓ այսօր']].map(([v, l]) => (
                <View key={l} style={[styles.card, { flex: 1, alignItems: 'center', gap: 2, paddingVertical: 10 }]}>
                  <Text style={[styles.strong, { fontSize: 20 }]}>{v}</Text>
                  <Text style={[styles.muted, { fontSize: 12 }]}>{l}</Text>
                </View>
              ))}
            </View>
            {soon ? <Text style={[styles.body, { fontWeight: '700' }]}>⏱ Մնաց {Math.floor(soon.left / 60)}:{String(soon.left % 60).padStart(2, '0')} պատվիրելու · {soon.name}</Text> : null}
            {!moneyHidden ? (
              <Pressable accessibilityRole="button" onPress={() => router.push('/shop/debts')} style={[styles.card, { flexDirection: 'row', alignItems: 'center' }]}>
                <Text style={{ flex: 1, fontWeight: '800', color: debt > 0 ? colors.brandText : colors.primaryText }}>💳 {debt > 0 ? `${formatAmd(debt)} պարտք` : debt < 0 ? `կանխավճար՝ ${formatAmd(-debt)}` : 'Պարտք չկա'}</Text>
                <Text style={styles.muted}>Հաշիվներ ›</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {!items && rows.length === 0 ? <Text style={styles.muted}>Այսօր պատվեր չկա</Text> : null}
        {!items ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/shop/debts')} style={[styles.card, { gap: 2 }]}>
            <Text style={styles.strong}>📒 Հին պատվերները ›</Text>
            <Text style={styles.muted}>Մատակարարի «Հաշվի պատմություն»-ում՝ №-ով, կամ 📊 Հաշվետվությունում՝ 🔎 №</Text>
          </Pressable>
        ) : null}
        {!items && rows.map((r) => {
          const day = dayTitle(r.at);
          const header = day !== lastDay ? <Text style={[styles.strong, { color: colors.textMuted, marginTop: 6 }]}>{day}</Text> : null;
          lastDay = day;
          if (r.ext) {
            const e = r.ext;
            const open = openExt === e.id;
            return (
              <View key={e.id} style={{ gap: 10 }}>
                {header}
                <Pressable accessibilityRole="button" onPress={() => setOpenExt(open ? null : e.id)} style={[styles.card, { gap: 4 }]}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                    <Text style={[styles.strong, { flex: 1 }]}>{e.supplier_name}</Text>
                    <Text style={styles.muted}>{formatTime(e.created_at)}</Text>
                  </View>
                  <Text style={styles.body} numberOfLines={open ? undefined : 2}>{e.text}</Text>
                  <Pill text={`Ուղարկված ${channelLabel[e.channel]}-ով`} tone="info" />
                </Pressable>
              </View>
            );
          }
          const o = r.app!;
          const f = firms.find((x) => x.id === o.firmId)!;
          const tone = o.status === 'returned' ? 'warn' : o.status === 'sent' ? 'info' : 'ok';
          return (
            <View key={o.id} style={{ gap: 10 }}>
              {header}
              <Pressable accessibilityRole="button" onPress={() => router.push(`/shop/order/${o.id}`)} style={[styles.card, { flexDirection: 'row', gap: 12, alignItems: 'center' }]}>
                <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={44} />
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={styles.strong}>{f.name} · № {o.orderNo}</Text>
                  <Text style={styles.muted}>Մենեջեր՝ {employees.find((x) => x.id === o.managerId)?.name}</Text>
                  <Text style={styles.muted}>
                    {o.items.length} ապրանք · առաքում՝ {deliveryText(o.shopId, o.firmId, o.deliveryDate)}
                  </Text>
                  <Pill text={shopStatusLabel[o.status]} tone={tone} />
                </View>
                <Text style={{ fontSize: 20, color: colors.textMuted }}>›</Text>
              </Pressable>
            </View>
          );
        })}
      </RefreshScroll>
    </Screen>
  );
}
