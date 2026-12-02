// Խանութի գլխավոր էջը. որոնում → 4 մեծ կոճակ → իմ մատակարարները → առաջարկվողները → զամբյուղ (եթե լիքն է)
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { PlatformLink } from '@/components/chat-button';
import { DHeader, FloatNav, FocusCards, Ring, Tiles, tint, Today, YELLOW, type Ev, type FNav, type Focus } from '@/components/d-home';
import { useChatBadge } from '@/components/home-kit';
import type { Order } from '@/lib/types';
import { colorFor } from '@/lib/mappers';
import { deliveryLabel, formatAmd, formatTime, toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Logo, Screen, styles } from '@/lib/ui';

type Ext = { id: string; name: string; category: string | null; channel: string };
const channelName: Record<string, string> = { whatsapp: 'WhatsApp', viber: 'Viber', sms: 'SMS' };

export default function ShopHome() {
  const { session, shops, links, firms, employees, cart, orders, debts, products, deliveryDate, cutoffOf, repeatOrder, answerPartnership } = useStore();
  const chatBadge = useChatBadge();
  const [ext, setExt] = useState<Ext[]>([]);
  const [liveNew, setLiveNew] = useState(0);
  // Հավելվածից դուրս մատակարարներ և Live շուկայի թարմ առաջարկներ՝ ամեն անգամ էջ վերադառնալիս
  useFocusEffect(
    useCallback(() => {
      supabase.from('external_suppliers').select('id, name, category, channel').order('name').then(({ data }) => setExt((data ?? []) as Ext[]));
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
  const cartCount = Object.keys(cart).length;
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
      .map(({ l, f, cut, left }) => {
      const last = orders.filter((o) => o.shopId === shop.id && o.firmId === l.firmId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
      return {
        key: l.firmId, label: left !== null ? 'ՊԱՏՎԻՐԵԼՈՒ ԺԱՄՆ Է' : 'ՀԱՋՈՐԴ ՊԱՏՎԵՐ', title: f?.name ?? '',
        sub: `${cut && left !== null ? `Պատվիրեք մինչև ${cut} → ` : 'Առաքում՝ '}${cut && left !== null ? 'կբերեն ' : ''}${deliveryLabel(deliveryDate(l)).toLowerCase()}`,
        chips: last ? itemLine(last) : undefined,
        sum: last ? `Վերջին պատվեր՝ ${formatAmd(total(last))}` : undefined,
        secondary: { label: '✏️ Փոխել', onPress: () => router.push(`/shop/supplier/${l.firmId}`) },
        primary: last ? { label: '🔁 Կրկնել', onPress: () => { repeatOrder(last); router.push('/shop/cart'); } } : { label: '🛒 Պատվիրել', onPress: () => router.push(`/shop/supplier/${l.firmId}`) },
      };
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
  const nav: FNav[] = [
    { key: 'home', icon: '🏠', label: 'Գլխավոր', onPress: () => {} },
    { key: 'search', icon: '🔍', label: 'Որոնում', onPress: () => router.push('/shop/search') },
    { key: 'chat', icon: '💬', label: 'Չաթ', onPress: () => router.push('/chats'), badge: chatBadge || undefined },
    { key: 'me', icon: '👤', label: 'Ես', onPress: () => router.push('/shop/profile') },
  ];

  return (
    <Screen>
      <DHeader sub={[shop.name, shop.district].filter(Boolean).join(' · ')} name={shop.contactPerson || shop.name}
        right={<PlatformLink />} />

      <ScrollView contentContainerStyle={{ gap: 6, paddingBottom: 12 }}>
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
            { icon: '💳', text: debt > 0 ? `${formatAmd(debt)} պարտք` : 'Պարտք չկա', warn: debt > 0, onPress: () => router.push('/shop/debts') },
          ]}
        />

        <FocusCards items={focus} empty={myLinks.length ? undefined : 'Միացեք մատակարարների. «🏭 Մատակարարներ»'} />

        <Tiles items={[
          { icon: '🏭', title: 'Իմ մատակարարները', sub: `${myLinks.length} մատակարար`, tint: tint.bordo, onPress: () => router.push('/shop/suppliers') },
          { icon: '🧾', title: 'Պատվերներ', sub: onTheWay ? `${onTheWay} ճանապարհին` : active.length ? `${active.length} ընթացքում` : 'բոլորը', badge: active.length || undefined, tint: tint.yellow, onPress: () => router.push('/shop/orders') },
          { icon: '💳', title: 'Հաշիվներ', sub: debt > 0 ? `${formatAmd(debt)} պարտք` : 'Պարտք չկա', warn: debt > 0, tint: tint.orange, onPress: () => router.push('/shop/debts') },
          { icon: '🟢', title: 'Live շուկա', sub: liveNew ? `${liveNew} նոր առաջարկ` : 'թարմ առաջարկներ', tint: tint.green, onPress: () => router.push('/market') },
        ]} />

        <Today items={todayEvents} onAll={() => router.push('/shop/orders')} />

        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
          <Text style={[styles.strong, { fontSize: 14, color: colors.textMuted }]}>Իմ մատակարարները</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/shop/suppliers')} hitSlop={8}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>+ Ավելացնել</Text>
          </Pressable>
        </View>
        {myLinks.length === 0 && pending.length === 0 && ext.length === 0 ? (
          <Text style={styles.muted}>Դեռ մատակարար չունեք. սեղմեք «Բոլոր մատակարարները» և միացեք</Text>
        ) : null}
        {myLinks.map((l) => {
          const f = firms.find((x) => x.id === l.firmId);
          if (!f) return null;
          const m = employees.find((e) => e.id === l.managerId);
          return (
            <Pressable
              key={f.id}
              accessibilityRole="button"
              onPress={() => router.push(`/shop/supplier/${f.id}`)}
              style={({ pressed }) => [styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, opacity: pressed ? 0.8 : 1 }]}>
              <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.strong} numberOfLines={1}>{f.name}</Text>
                <Text style={styles.muted} numberOfLines={1}>{[f.category, m?.name].filter(Boolean).join(' · ')}</Text>
              </View>
              <Text style={{ fontSize: 13, fontWeight: '600', color: colors.primary }}>{deliveryLabel(deliveryDate(l))}</Text>
            </Pressable>
          );
        })}
        {pending.map((l) => (
          <View key={l.firmId} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 }]}>
            <Text style={[styles.strong, { flex: 1 }]} numberOfLines={1}>{firms.find((f) => f.id === l.firmId)?.name}</Text>
            <Text style={styles.muted}>Հայտը սպասում է</Text>
          </View>
        ))}
        {ext.map((e) => {
          const c = colorFor(e.id);
          return (
            <Pressable
              key={e.id}
              accessibilityRole="button"
              onPress={() => router.push(`/shop/external?open=${e.id}`)}
              style={({ pressed }) => [
                styles.card,
                { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, backgroundColor: colors.muteBg, borderStyle: 'dashed', opacity: pressed ? 0.8 : 1 },
              ]}>
              <Logo name={e.name} bg={c.bg} fg={c.fg} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={styles.strong} numberOfLines={1}>
                  {e.name}
                  {e.category ? <Text style={{ fontWeight: '400', color: colors.textMuted }}> · {e.category}</Text> : null}
                </Text>
                <Text style={styles.muted}>Պատվեր {channelName[e.channel] ?? e.channel}-ով</Text>
              </View>
              <Text style={{ fontSize: 18, color: colors.textMuted }}>›</Text>
            </Pressable>
          );
        })}
        <Pressable accessibilityRole="button" onPress={() => router.push('/shop/external')} hitSlop={8}>
          <Text style={{ color: colors.textMuted, textAlign: 'center', paddingVertical: 4 }}>+ Մատակարար, որը հավելվածում չէ (WhatsApp / Viber)</Text>
        </Pressable>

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
      </ScrollView>

      <FloatNav items={nav} active="home" center={{ icon: cartCount ? `🛒${cartCount}` : '🛒', label: 'Զամբյուղ', onPress: () => router.push('/shop/cart') }} />
    </Screen>
  );
}
