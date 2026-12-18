// Գնորդի գլխավոր էջը (§108). որոնում → օղակ (ընթացքում/ճանապարհին/առաքված, պարտք) → քարտեր → Մատակարարներ, Live շուկա → 📣 Առաջարկվող (գովազդ)
import { t } from '@/lib/i18n';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { ShopBlocked } from '@/components/shop-blocked';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ShopHomeAds } from '@/components/ads';
import { TrustedFirms } from '@/components/trusted-row';
import { RefreshScroll } from '@/components/refresh-scroll';
import { InvitesCard } from '@/components/invites-card';
import { VoteCard } from '@/components/vote-card';
import { DHeader, FocusCards, monthDistinct, useMonthStats, Tiles, type Focus } from '@/components/d-home';
import { MonthRing } from '@/components/hero-card';
import type { Order } from '@/lib/types';
import { formatAmd, toISODate } from '@/lib/rules';
import { useDismissed } from '@/lib/dismiss';
import { staleOf } from '@/lib/stale';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Screen, styles } from '@/lib/ui';
import { RoleStart } from '@/components/guide';


export default function ShopHome() {
  const { sync, session, shops, links, lines, firms, orders, debts, products, deliveryDate, deliveryText, cutoffOf, repeatOrder, setQty, cart, answerPartnership, moneyHidden } = useStore();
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
  const mine = orders.filter((o) => o.shopId === shop?.id);
  const debt = debts.filter((d) => d.shopId === shop.id).reduce((s, d) => s + d.debt, 0);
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
        over: st.since - st.usual, key: k, label: t('⏰ ՀԻՇԵՑՈՒՄ · {n} ՕՐ Է ՉԵՔ ՊԱՏՎԻՐԵԼ', { n: st.since }), title: p?.name ?? '',
        sub: `${t('Վերջին անգամ՝ {n} {unit}', { n: x.qty, unit: p?.unit ?? '' })}${f ? ` · ${f.name}` : ''}`,
        onPress: canOrder ? () => router.push(`/shop/supplier/${x.last.firmId}`) : undefined,
        onClose: () => shut.dismiss(k),
        primary: canOrder ? { label: t('🔁 Կրկնել'), onPress: () => { setQty(pid, (cart[pid] ?? 0) + x.qty); router.push('/shop/cart'); } } : undefined,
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
      out.push({ over: since - usual, key: k, label: t('⏰ ՀԻՇԵՑՈՒՄ · {n} ՕՐ Է ՉԵՔ ՊԱՏՎԻՐԵԼ', { n: since }), title: it.name, sub: t('Ձեր ցուցակից («📋 Իմ ապրանքները»)'), onClose: () => shut.dismiss(k) });
    }
    return out.sort((a, b) => b.over - a.over);
  })();

  const focus: Focus[] = [
    ...offers.filter((l) => !shut.has(`o-${l.firmId}`)).map((l) => {
      const f = firms.find((x) => x.id === l.firmId);
      return {
        key: `o-${l.firmId}`, label: t('🤝 ՈՒԶՈՒՄ Է ԼԻՆԵԼ ՁԵՐ ՄԱՏԱԿԱՐԱՐԸ'), title: f?.name ?? '', sub: [f?.categories?.length ? f.categories.map((c) => t(c)).join(', ') : f?.category && t(f.category), t('սեղմեք անվան վրա՝ դիտելու')].filter(Boolean).join(' · '),
        onPress: () => router.push(`/shop/firm/${l.firmId}`),
        onClose: () => shut.dismiss(`o-${l.firmId}`),
        secondary: { label: t('✕ Մերժել'), onPress: () => answerPartnership(l.firmId, false) },
        primary: { label: t('✓ Ընդունել'), onPress: () => answerPartnership(l.firmId, true) },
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
          key: l.firmId, label: t('ՊԱՏՎԻՐԵԼՈՒ ԺԱՄՆ Է'), title: f?.name ?? '',
          sub: cut ? t('Պատվիրեք մինչև {c} → կբերեն {d}', { c: cut, d: deliveryText(l.shopId, l.firmId).toLowerCase() }) : undefined,
          chips: last ? itemLine(last) : undefined,
          sum: last ? t('Վերջին պատվեր՝ {sum}', { sum: formatAmd(total(last)) }) : undefined,
          onClose: () => shut.dismiss(`dl-${l.firmId}-${today}`),
          secondary: { label: t('✏️ Փոխել'), onPress: () => router.push(`/shop/supplier/${l.firmId}`) },
          primary: last ? { label: t('🔁 Կրկնել'), onPress: () => { repeatOrder(last); router.push('/shop/cart'); } } : { label: t('🛒 Պատվիրել'), onPress: () => router.push(`/shop/supplier/${l.firmId}`) },
        } as Focus;
      }),
    // §123. ⏰ Հիշեցում «📋 Իմ ապրանքները»-ից (գնորդի նշած օրերով կամ 🤖). միանգամից մեկը՝ ամենաուշացածը; «✕»՝ մինչև հաջորդ պատվերը
    ...reminders.slice(0, 1),
  ];

  return (
    <Screen>
      <DHeader sub={shops.filter((x) => x.businessId && x.businessId === shop.businessId).length > 1 ? `${shop.isWarehouse ? '📦' : '🏪'} ${shop.name}` : undefined} />
      <ShopBlocked shop={shop} />

      <RefreshScroll contentContainerStyle={{ gap: 6, paddingBottom: 12 }}>
        <InvitesCard />
        <Pressable
          accessibilityRole="search"
          accessibilityLabel={t("Որոնում")}
          onPress={() => router.push('/shop/search')}
          style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderRadius: radius.lg }]}>
          <Text style={{ fontSize: 16 }}>🔍</Text>
          <Text style={[styles.muted, { fontSize: 15 }]} numberOfLines={1}>{t('Ի՞նչ եք փնտրում (օր.՝ ձու, կաթ)')}</Text>
        </Pressable>

        {/* §131. նոր գնորդ՝ առաջին քայլերը (հասցեն գրանցվելիս է գրված. նորից չենք հարցնում) */}
        <RoleStart who="shop" action={t("🏭 Գտնել մատակարար")} steps={[
          ...(shop.lat == null ? [{ label: t('📍 Նշեք ձեր տեղը'), sub: t('երբ տեղում լինեք · կարող եք բաց թողնել'), done: false, soft: true, onPress: () => router.push('/shop/profile') }] : []),
          { label: t('🏭 Գտեք մատակարար և միացեք'), done: myLinks.length > 0, onPress: () => router.push('/shop/suppliers') },
          { label: t('🛒 Ուղարկեք առաջին պատվերը'), done: mine.length > 0, onPress: () => router.push(myLinks[0] ? `/shop/supplier/${myLinks[0].firmId}` : '/shop/suppliers') },
          { label: t('📥 Ստացեք պատվերը («✓ Ստացա»)'), done: mine.some((o) => o.status === 'delivered'), onPress: () => router.push('/shop/orders') },
        ]} />
        {/* §131. վարորդը իջեցրեց հեռու՝ հասցեն ստուգել */}
        {shop.addrOffM ? (
          <View style={[styles.card, { backgroundColor: colors.warnBg, borderColor: colors.warnBg, gap: 8 }]}>
            <Text style={[styles.strong, { color: colors.warnText }]}>{t('⚠️ Հասցեն տարբերվում է')}</Text>
            <Text style={styles.body}>{t('Վարորդը պատվերը իջեցրեց {d} հեռու։ Ստուգեք հասցեն', { d: shop.addrOffM >= 1000 ? `${(shop.addrOffM / 1000).toFixed(1).replace('.', ',')} ${t('կմ')}` : `${shop.addrOffM} ${t('մ')}` })}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="outline" label={t("📍 Ճիշտ է՝ վարորդի տեղը")} style={{ flex: 1 }} onPress={async () => { await supabase.rpc('shop_addr_use_driver', { p_shop: shop.id }); sync(); }} />
              <Button kind="outline" label={t("✏️ Փոխել հասցեն")} style={{ flex: 1 }} onPress={() => router.push('/shop/profile')} />
            </View>
          </View>
        ) : null}
        <MonthRing tone="shop" title={t("Գնումներ")} stats={month} moneyHidden={moneyHidden} goldLabel={t("Ոսկե գնորդ")}
          today={[
            { color: '#2E9E5B', value: mine.filter((o) => o.status === 'delivered' && o.deliveryDate === today).length, label: t('առաքված'), onPress: () => router.push('/shop/orders') },
            { color: '#2F6FD6', value: mine.filter((o) => o.status === 'on_the_way').length, label: t('ճանապարհին'), onPress: () => router.push('/shop/orders') },
            { color: '#E08A1E', value: mine.filter((o) => o.status === 'sent' || o.status === 'accepted' || o.status === 'preparing').length, label: t('սպասում են'), onPress: () => router.push('/shop/orders') },
          ]}
          avg={!moneyHidden && month?.count ? t('միջին պատվեր՝ {sum}', { sum: formatAmd(Math.round(month.amount / month.count)) }) : undefined}
          subject={{ kind: 'shop', id: shop.id, fix: () => router.push('/shop/profile') }}
          chips={[
            { value: month?.count ?? 0, label: t('պատվեր'), onPress: () => router.push('/shop/orders') },
            { value: monthDistinct(orders.filter((o) => o.shopId === shop.id), (o) => o.createdAt, (o) => o.firmId), label: t('մատակարար'), onPress: () => router.push('/shop/suppliers') },
            ...(moneyHidden ? [] : [{ value: formatAmd(Math.max(0, debt)), label: t('պարտք'), warn: debt > 0, onPress: () => router.push('/shop/debts') }]),
          ]}
          onPress={() => router.push({ pathname: '/reports', params: { from: `${today.slice(0, 8)}01`, to: today } })}
        />

        {/* «Գտնել մատակարար»՝ միայն սալիկով (կրկնություն չլինի) */}
        <FocusCards items={focus} />
        <VoteCard shopId={shop.id} />

        <Tiles items={[
          { icon: '🏭', title: t('Մատակարարներ'), sub: pending.length ? t('{n} իմ · {p} հայտ սպասում է', { n: myLinks.length, p: pending.length }) : myLinks.length ? t('{n} իմ մատակարար', { n: myLinks.length }) : t('Գտեք և միացեք →'), onPress: () => router.push('/shop/suppliers') },
          { icon: '🟢', title: t('Live շուկա'), sub: liveNew ? t('{n} նոր առաջարկ', { n: liveNew }) : t('թարմ առաջարկներ'), onPress: () => router.push('/market') },
          // մնացածը (Հաշիվներ, Դրսի, Մուտքեր, Իմ բիզնեսը)՝ ներքևի սահող գոտում (SPEC §52)
        ]} />
        {/* §164. ⭐ վստահության ցուցակի առաջին 10-ը (ավտոմատ), 🔥 գովազդները */}
        <TrustedFirms />
        <ShopHomeAds />
      </RefreshScroll>

    </Screen>
  );
}
