// Խանութի գլխավոր էջը (§108). որոնում → օղակ (ընթացքում/ճանապարհին/առաքված, պարտք) → քարտեր → Մատակարարներ, Live շուկա → 📣 Առաջարկվող (գովազդ)
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, Text } from 'react-native';

import { RefreshScroll } from '@/components/refresh-scroll';
import { InvitesCard } from '@/components/invites-card';
import { PlatformLink } from '@/components/chat-button';
import { avgOrder, DHeader, FocusCards, monthDistinct, MonthRing, useMonthStats, Tiles, YELLOW, type Focus } from '@/components/d-home';
import type { Order } from '@/lib/types';
import { formatAmd, toISODate } from '@/lib/rules';
import { useDismissed } from '@/lib/dismiss';
import { staleOf } from '@/lib/stale';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Logo, Screen, styles } from '@/lib/ui';


export default function ShopHome() {
  const { session, shops, links, lines, firms, orders, debts, products, deliveryDate, deliveryText, cutoffOf, repeatOrder, setQty, cart, answerPartnership, moneyHidden } = useStore();
  const shut = useDismissed(session?.kind === 'shop' ? session.shopId : '-');
  const [ownItems, setOwnItems] = useState<{ id: string; name: string; created_at: string }[]>([]);
  const [liveNew, setLiveNew] = useState(0);
  const month = useMonthStats();
  // Live շուկայի թարմ առաջարկներ՝ ամեն անգամ էջ վերադառնալիս
  useFocusEffect(
    useCallback(() => {
      supabase.rpc('live_deals').then(({ data }) =>
        setLiveNew(((data ?? []) as { created_at: string }[]).filter((d) => Date.now() - new Date(d.created_at).getTime() < 86400000).length),
      );
      // §123. «📝 ինքն ավելացրած» ապրանքները՝ հիշեցման համար
      if (session?.kind === 'shop') supabase.from('shop_items').select('id, name, created_at').eq('shop_id', session.shopId).then(({ data }) => setOwnItems((data ?? []) as typeof ownItems));
    }, [session]),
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
  // §123. ապրանքների հիշեցում
  const reminders: Focus[] = (() => {
    const byProduct = new Map<string, { dates: string[]; last: Order; qty: number }>();
    for (const o of orders) {
      if (o.shopId !== shop.id || o.status === 'returned') continue;
      for (const it of o.items) {
        const x = byProduct.get(it.productId);
        const newer = !x || o.createdAt > x.last.createdAt;
        byProduct.set(it.productId, { dates: [...(x?.dates ?? []), o.createdAt], last: newer ? o : x!.last, qty: newer ? it.actualQty ?? it.sentQty ?? it.qty : x!.qty });
      }
    }
    const fixed = shop.staleDays ?? 0;
    const out: (Focus & { over: number })[] = [];
    for (const [pid, x] of byProduct) {
      const st = staleOf(x.dates, fixed);
      const k = `st-${pid}-${x.last.createdAt.slice(0, 10)}`;
      if (st.state !== 'late' || shut.has(k)) continue;
      const p = products.find((y) => y.id === pid);
      const f = firms.find((y) => y.id === x.last.firmId);
      const canOrder = !!p && !p.archived && myLinks.some((l) => l.firmId === x.last.firmId);
      out.push({
        over: st.since - st.usual, key: k, label: `⏰ ՀԻՇԵՑՈՒՄ · ${st.since} ՕՐ Է ՉԵՔ ՊԱՏՎԻՐԵԼ`, title: p?.name ?? '',
        sub: `Վերջին անգամ՝ ${x.qty} ${p?.unit ?? ''}${f ? ` · ${f.name}` : ''}`,
        onPress: canOrder ? () => router.push(`/shop/supplier/${x.last.firmId}`) : undefined,
        onClose: () => shut.dismiss(k),
        primary: canOrder ? { label: '🔁 Կրկնել', onPress: () => { setQty(pid, (cart[pid] ?? 0) + x.qty); router.push('/shop/cart'); } } : undefined,
      });
    }
    // ինքն ավելացրածը (առանց մատակարարի)՝ ավելացնելու օրից; արդեն մատակարարից պատվիրվողը՝ բաց թողնել (ինչպես «Իմ ապրանքները»)
    const ordered = [...byProduct.keys()].map((pid) => (products.find((y) => y.id === pid)?.name ?? '').toLowerCase());
    for (const it of ownItems) {
      if (ordered.some((n) => n.includes(it.name.toLowerCase()))) continue;
      const since = Math.floor((now.getTime() - new Date(it.created_at).getTime()) / 86400000);
      const usual = fixed || 20;
      const k = `si-${it.id}`;
      if (since < usual || shut.has(k)) continue;
      out.push({ over: since - usual, key: k, label: `⏰ ՀԻՇԵՑՈՒՄ · ${since} ՕՐ Է ՉԵՔ ՊԱՏՎԻՐԵԼ`, title: it.name, sub: 'Ձեր ցուցակից («📋 Իմ ապրանքները»)', onClose: () => shut.dismiss(k) });
    }
    return out.sort((a, b) => b.over - a.over);
  })();

  const focus: Focus[] = [
    ...offers.filter((l) => !shut.has(`o-${l.firmId}`)).map((l) => {
      const f = firms.find((x) => x.id === l.firmId);
      return {
        key: `o-${l.firmId}`, label: '🤝 ՈՒԶՈՒՄ Է ԼԻՆԵԼ ՁԵՐ ՄԱՏԱԿԱՐԱՐԸ', title: f?.name ?? '', sub: [f?.categories?.length ? f.categories.join(', ') : f?.category, 'սեղմեք անվան վրա՝ դիտելու'].filter(Boolean).join(' · '),
        onPress: () => router.push(`/shop/firm/${l.firmId}`),
        onClose: () => shut.dismiss(`o-${l.firmId}`),
        secondary: { label: '✕ Մերժել', onPress: () => answerPartnership(l.firmId, false) },
        primary: { label: '✓ Ընդունել', onPress: () => answerPartnership(l.firmId, true) },
      };
    }),
    // §123. «Պատվիրելու ժամն է»՝ միայն մենեջերի հիշեցման ժամին (վերջնաժամից N րոպե առաջ, գծի կարգավորում);
    // վերջին 24 ժամում այդ մատակարարից պատվիրել է կամ «✕»՝ չի գալիս
    ...deadlines
      .filter(({ l, left }) => {
        const remind = lines.find((x) => x.id === l.lineId)?.reminderMinutes;
        if (left === null || !remind || left > remind || shut.has(`dl-${l.firmId}-${today}`)) return false;
        // արդեն պատվիրված է հաջորդ առաքման համար կամ վերջին 24 ժամում
        const next = toISODate(deliveryDate(l));
        return !orders.some((o) => o.shopId === shop.id && o.firmId === l.firmId && o.status !== 'returned'
          && ((['sent', 'accepted', 'preparing'].includes(o.status) && o.deliveryDate >= next) || now.getTime() - new Date(o.createdAt).getTime() < 86400000));
      })
      .map(({ l, f, cut }) => {
        const last = orders.filter((o) => o.shopId === shop.id && o.firmId === l.firmId).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        return {
          key: l.firmId, label: 'ՊԱՏՎԻՐԵԼՈՒ ԺԱՄՆ Է', title: f?.name ?? '',
          sub: cut ? `Պատվիրեք մինչև ${cut} → կբերեն ${deliveryText(l.shopId, l.firmId).toLowerCase()}` : undefined,
          chips: last ? itemLine(last) : undefined,
          sum: last ? `Վերջին պատվեր՝ ${formatAmd(total(last))}` : undefined,
          onClose: () => shut.dismiss(`dl-${l.firmId}-${today}`),
          secondary: { label: '✏️ Փոխել', onPress: () => router.push(`/shop/supplier/${l.firmId}`) },
          primary: last ? { label: '🔁 Կրկնել', onPress: () => { repeatOrder(last); router.push('/shop/cart'); } } : { label: '🛒 Պատվիրել', onPress: () => router.push(`/shop/supplier/${l.firmId}`) },
        } as Focus;
      }),
    // §123. ⏰ Հիշեցում «📋 Իմ ապրանքները»-ից (խանութի նշած օրերով կամ 🤖). միանգամից մեկը՝ ամենաուշացածը; «✕»՝ մինչև հաջորդ պատվերը
    ...reminders.slice(0, 1),
  ];

  return (
    <Screen>
      <DHeader sub={shops.filter((x) => x.businessId && x.businessId === shop.businessId).length > 1 ? `${shop.isWarehouse ? '📦' : '🏪'} ${shop.name}` : undefined}
        right={<PlatformLink />} />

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

        <MonthRing tone="shop" title="Գնումներ" stats={month} moneyHidden={moneyHidden}
          chips={[
            { value: month?.count ?? 0, label: 'պատվեր' },
            ...(moneyHidden ? [] : [{ value: avgOrder(month), label: 'միջին պատվեր' }]),
            { value: monthDistinct(orders.filter((o) => o.shopId === shop.id), (o) => o.createdAt, (o) => o.firmId), label: 'մատակարար' },
          ]}
          onPress={() => router.push({ pathname: '/reports', params: { from: `${today.slice(0, 8)}01`, to: today } })}
          today={[
            ...(soon ? [{ icon: '⏱', text: `մնաց ${Math.floor((soon.left ?? 0) / 60)}:${String((soon.left ?? 0) % 60).padStart(2, '0')} պատվիրելու · ${soon.f?.name ?? ''}`, warn: true, onPress: () => router.push('/shop/orders') }] : []),
            { color: colors.borderStrong, text: `${active.length - onTheWay} ընթացքում`, onPress: () => router.push('/shop/orders') },
            { color: YELLOW, text: `${onTheWay} ճանապարհին`, onPress: () => router.push('/shop/orders') },
            { color: colors.primary, text: `${deliveredToday.length} առաքված` },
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

        {featured.length ? (
          <>
            {/* §108. գովազդի տեղ (հետագայում՝ 2–4 և ավելի մատակարար/ապրանք) */}
            <Text style={[styles.strong, { fontSize: 14, color: colors.textMuted, marginTop: 6 }]}>📣 Առաջարկվող</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              {featured.map((f) => (
                <Pressable key={f.id} accessibilityRole="button" onPress={() => router.push(`/shop/firm/${f.id}`)} style={[styles.card, { width: 150, gap: 6 }]}>
                  <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={36} />
                  <Text style={styles.strong} numberOfLines={1}>{f.name}</Text>
                  <Text style={styles.muted} numberOfLines={1}>{f.categories?.length ? f.categories.join(', ') : f.category}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        ) : null}
      </RefreshScroll>

    </Screen>
  );
}
