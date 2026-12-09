// Խանութի գլխավոր էջը. որոնում → 4 մեծ կոճակ → իմ մատակարարները → առաջարկվողները → զամբյուղ (եթե լիքն է)
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';

import { RefreshScroll } from '@/components/refresh-scroll';
import { InvitesCard } from '@/components/invites-card';
import { PlatformLink } from '@/components/chat-button';
import { PlaceSwitcher } from '@/components/place-switcher';
import { DHeader, FocusCards, Ring, Tiles, Today, YELLOW, type Ev, type Focus } from '@/components/d-home';
import type { Order } from '@/lib/types';
import { formatAmd, formatTime, toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Logo, Screen, styles } from '@/lib/ui';


export default function ShopHome() {
  const { session, shops, links, firms, orders, debts, products, deliveryDate, deliveryText, cutoffOf, repeatOrder, answerPartnership, moneyHidden } = useStore();
  const [liveNew, setLiveNew] = useState(0);
  // Live շուկայի թարմ առաջարկներ՝ ամեն անգամ էջ վերադառնալիս
  useFocusEffect(
    useCallback(() => {
      supabase.rpc('live_deals').then(({ data }) =>
        setLiveNew(((data ?? []) as { created_at: string }[]).filter((d) => Date.now() - new Date(d.created_at).getTime() < 86400000).length),
      );
    }, []),
  );
  if (session?.kind !== 'shop') return <Redirect href="/" />;
  const shop = shops.find((s) => s.id === session.shopId);
  if (!shop) return <Redirect href="/" />;

  const myLinks = links.filter((l) => l.shopId === shop.id && l.status === 'active');
  const pending = links.filter((l) => l.shopId === shop.id && l.status === 'pending' && l.initiatedBy !== 'firm');
  // «🤝 X-ը ցանկանում է լինել ձեր մատակարարը»
  const offers = links.filter((l) => l.shopId === shop.id && l.status === 'pending' && l.initiatedBy === 'firm');
  const today = toISODate(new Date());
  const featured = firms.filter((f) => f.featuredUntil && f.featuredUntil >= today && !myLinks.some((l) => l.firmId === f.id));
  const active = orders.filter((o) => o.shopId === shop.id && ['sent', 'accepted', 'preparing', 'on_the_way'].includes(o.status));
  const onTheWay = active.filter((o) => o.status === 'on_the_way').length;
  const debt = debts.filter((d) => d.shopId === shop.id).reduce((s, d) => s + d.debt, 0);
  const deliveredToday = orders.filter((o) => o.shopId === shop.id && o.status === 'delivered' && (o.events[o.events.length - 1]?.at ? toISODate(new Date(o.events[o.events.length - 1].at)) === today : false));
  const total = (o: Order) => o.items.reduce((sum, i) => sum + (i.actualQty ?? i.sentQty ?? i.qty) * (i.finalPrice ?? i.price ?? 0), 0);
  const itemLine = (o: Order) => [
    ...o.items.slice(0, 3).map((it) => `${products.find((x) => x.id === it.productId)?.name ?? ''} ×${it.qty}`),
    ...(o.items.length > 3 ? [`+${o.items.length - 3}`] : []),
  ];
  // Մինչև վերջնաժամ մնացած րոպեները (այսօր)
  const now = new Date();
  const minsLeft = (cut?: string) => {
    if (!cut) return null;
    const [h, m] = cut.split(':').map(Number);
    const left = h * 60 + m - (now.getHours() * 60 + now.getMinutes());
    return left > 0 ? left : null;
  };
  const deadlines = myLinks
    .map((l) => ({ l, f: firms.find((x) => x.id === l.firmId), cut: cutoffOf(l), left: minsLeft(cutoffOf(l)) }))
    .sort((a, b) => (a.left ?? 1e9) - (b.left ?? 1e9));
  const soon = deadlines.find((d) => d.left !== null);
  const focus: Focus[] = [
    ...offers.map((l) => {
      const f = firms.find((x) => x.id === l.firmId);
      return {
        key: `o-${l.firmId}`, label: '🤝 ՈՒԶՈՒՄ Է ԼԻՆԵԼ ՁԵՐ ՄԱՏԱԿԱՐԱՐԸ', title: f?.name ?? '', sub: [f?.category, 'սեղմեք անվան վրա՝ դիտելու'].filter(Boolean).join(' · '),
        onPress: () => router.push(`/shop/firm/${l.firmId}`),
        secondary: { label: '✕ Մերժել', onPress: () => answerPartnership(l.firmId, false) },
        primary: { label: '✓ Ընդունել', onPress: () => answerPartnership(l.firmId, true) },
      };
    }),
    ...deadlines
      // արդեն պատվիրված է հաջորդ առաքման համար → քարտ պետք չէ
      .filter(({ l }) => !orders.some((o) => o.shopId === shop.id && o.firmId === l.firmId && ['sent', 'accepted', 'preparing'].includes(o.status) && o.deliveryDate >= toISODate(deliveryDate(l))))
      .flatMap(({ l, f, cut, left }) => {
      const last = orders.filter((o) => o.shopId === shop.id && o.firmId === l.firmId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      // §103. քարտը՝ միայն այսօրվա վերջնաժամից առաջ կամ N օր (shops.stale_days) չպատվիրելու դեպքում
      const days = last ? Math.floor((now.getTime() - new Date(last.createdAt).getTime()) / 86400000) : 0;
      const stale = !!last && days >= (shop.staleDays ?? 20);
      if (left === null && !stale) return [];
      return [{
        key: l.firmId, label: left !== null ? 'ՊԱՏՎԻՐԵԼՈՒ ԺԱՄՆ Է' : `🔴 ${days} ՕՐ Է ՉԵՔ ՊԱՏՎԻՐԵԼ`, title: f?.name ?? '',
        sub: cut && left !== null ? `Պատվիրեք մինչև ${cut} → կբերեն ${deliveryText(l.shopId, l.firmId).toLowerCase()}` : `Վերջին պատվերը՝ ${days} օր առաջ`,
        chips: last ? itemLine(last) : undefined,
        sum: last ? `Վերջին պատվեր՝ ${formatAmd(total(last))}` : undefined,
        secondary: { label: '✏️ Փոխել', onPress: () => router.push(`/shop/supplier/${l.firmId}`) },
        primary: last ? { label: '🔁 Կրկնել', onPress: () => { repeatOrder(last); router.push('/shop/cart'); } } : { label: '🛒 Պատվիրել', onPress: () => router.push(`/shop/supplier/${l.firmId}`) },
      }];
    }),
  ];
  const todayEvents: Ev[] = orders
    .filter((o) => o.shopId === shop.id && o.events.some((e) => !!e.at && toISODate(new Date(e.at)) === today))
    .sort((a, b) => (b.events[b.events.length - 1]?.at ?? '').localeCompare(a.events[a.events.length - 1]?.at ?? ''))
    .slice(0, 4)
    .map((o) => {
      const f = firms.find((x) => x.id === o.firmId)?.name ?? '';
      const last = o.events[o.events.length - 1];
      const [icon, color, text] = o.status === 'delivered' ? ['✓', colors.primary, 'առաքեց'] : o.status === 'on_the_way' ? ['🚚', YELLOW, 'պատվերը ճանապարհին է'] : ['🧾', colors.dark, 'ընդունեց պատվերը'];
      return { icon, color, title: `${f} ${text}`, sub: [last?.at ? formatTime(last.at) : null, formatAmd(total(o))].filter(Boolean).join(' · '), onPress: () => router.push(`/shop/order/${o.id}`) };
    });

  return (
    <Screen>
      <DHeader sub={shops.filter((x) => x.businessId && x.businessId === shop.businessId).length > 1 ? `${shop.isWarehouse ? '📦' : '🏪'} ${shop.name}` : undefined}
        right={<><PlaceSwitcher /><PlatformLink /></>} />

      <RefreshScroll contentContainerStyle={{ gap: 6, paddingBottom: 12 }}>
        <InvitesCard />
        <Pressable
          accessibilityRole="search"
          accessibilityLabel="Որոնում"
          onPress={() => router.push('/shop/search')}
          style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderRadius: radius.lg }]}>
          <Text style={{ fontSize: 16 }}>🔍</Text>
          <Text style={[styles.muted, { fontSize: 15 }]} numberOfLines={1}>Ի՞նչ եք փնտրում (օր.՝ ձու, կաթ)</Text>
        </Pressable>

        <Ring
          segments={soon ? [{ value: Math.max(1, 600 - (soon.left ?? 0)), color: YELLOW }, { value: soon.left ?? 0, color: colors.border }] : [{ value: onTheWay, color: YELLOW }, { value: deliveredToday.length, color: colors.primary }, { value: active.length - onTheWay, color: colors.borderStrong }]}
          center={soon ? `${Math.floor((soon.left ?? 0) / 60)}:${String((soon.left ?? 0) % 60).padStart(2, '0')}` : active.length}
          sub={soon ? `մնաց պատվիրելու\n${soon.f?.name ?? ''}` : 'պատվեր\nընթացքում'}
          onPress={() => router.push('/shop/orders')}
          legend={[
            { icon: '🚚', text: `${onTheWay} պատվեր ճանապարհին`, onPress: () => router.push('/shop/orders') },
            { icon: '📦', text: `${deliveredToday.length} առաքված այսօր` },
            ...(liveNew ? [{ icon: '💼', text: `${liveNew} նոր առաջարկ`, onPress: () => router.push('/market') }] : []),
            ...(moneyHidden ? [] : [{ icon: '💳', text: debt > 0 ? `${formatAmd(debt)} պարտք` : debt < 0 ? `կանխավճար՝ ${formatAmd(-debt)}` : 'Պարտք չկա', warn: debt > 0, onPress: () => router.push('/shop/debts') }]),
          ]}
        />

        {/* «Գտնել մատակարար»՝ միայն սալիկով (կրկնություն չլինի) */}
        <FocusCards items={focus} />

        <Tiles items={[
          { icon: '🏭', title: 'Մատակարարներ', sub: pending.length ? `${myLinks.length} իմ · ${pending.length} հայտ սպասում է` : myLinks.length ? `${myLinks.length} իմ մատակարար` : 'Գտեք և միացեք →', onPress: () => router.push('/shop/suppliers') },
          { icon: '🟢', title: 'Live շուկա', sub: liveNew ? `${liveNew} նոր առաջարկ` : 'թարմ առաջարկներ', onPress: () => router.push('/market') },
          // մնացածը (Հաշիվներ, Դրսի, Մուտքեր, Իմ բիզնեսը)՝ ներքևի սահող գոտում (SPEC §52)
        ]} />

        <Today items={todayEvents} onAll={() => router.push('/shop/orders')} />

        {featured.length ? (
          <>
            <Text style={[styles.strong, { fontSize: 14, color: colors.textMuted, marginTop: 6 }]}>Առաջարկվող</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {featured.map((f) => (
                <Pressable key={f.id} accessibilityRole="button" onPress={() => router.push(`/shop/firm/${f.id}`)} style={[styles.card, { width: 150, gap: 6 }]}>
                  <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={36} />
                  <Text style={styles.strong} numberOfLines={1}>{f.name}</Text>
                  <Text style={styles.muted} numberOfLines={1}>{f.category}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}
      </RefreshScroll>

    </Screen>
  );
}
