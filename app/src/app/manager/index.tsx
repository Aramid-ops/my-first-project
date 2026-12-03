// Մենեջեր և ներքին աշխատողներ (օֆիս, առաքման բաժին, պահեստ, հաշվապահ)
// Մենեջեր՝ Պատվերներ · Հայտեր · Իմ խանութները
// Ներքին աշխատող՝ Պատվերներ · Վճարումներ
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { ItemChange, OrderEdit } from '@/components/order-edit';
import { ForwardPicker } from '@/components/forward-picker';
import { PaymentCard } from '@/components/payment-card';
import { deliveryLabel, formatAmd, formatDayTime, formatQty, formatTime, placeLine, toISODate } from '@/lib/rules';
import { IssueCard, RowCard, useChatBadge } from '@/components/home-kit';
import { BLUE, DHeader, FloatNav, FocusCards, Ring, Tiles, tint, Today, YELLOW, type Ev, type FNav } from '@/components/d-home';
import { districts } from '@/lib/districts';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { issueLabel, type Order } from '@/lib/types';
import { Button, Chips, CopyRow, Pill, Screen, styles, Title } from '@/lib/ui';

const dayShort = ['', 'երկ', 'երք', 'չրք', 'հնգ', 'ուրբ', 'շբթ', 'կիր'];
type Tab = 'home' | 'orders' | 'issues' | 'requests' | 'shops' | 'payments' | 'pick';

export default function Inbox() {
  const s = useStore();
  const { tab: tabParam } = useLocalSearchParams<{ tab?: Tab }>();
  const [tab, setTab] = useState<Tab>(tabParam ?? 'home');
  const chatBadge = useChatBadge();
  if (s.session?.kind !== 'employee') return <Redirect href="/" />;
  const me = s.employees.find((e) => e.id === (s.session as { employeeId: string }).employeeId);
  if (!me) return <Redirect href="/" />;
  const firm = s.firms.find((f) => f.id === me.firmId)!;
  // ղեկավարը այստեղ տեսնում է ֆիրմայի բոլոր պատվերները (ինչպես մենեջեր՝ առանց խանութների սահմանափակման)
  const seesAll = me.role === 'admin';
  const isManager = me.role === 'manager' || seesAll;
  // Ունի՞ ֆիրման ուրիշ աշխատողներ / վարորդներ, որոնց կարելի է փոխանցել
  const hasTeam = s.employees.some((e) => e.firmId === me.firmId && e.id !== me.id && (e.role === 'staff' || e.role === 'driver'));
  if (seesAll && tab === 'home') return <Redirect href="/admin" />;
  const roleLabel = seesAll ? 'ղեկավար' : isManager ? 'մենեջեր' : me.department ?? 'աշխատող';

  // Մենեջեր՝ իր խանութների նոր պատվերները; ներքին աշխատող՝ իրեն փոխանցվածները
  const open = (st: string) => st === 'sent' || st === 'accepted' || (!hasTeam && (st === 'preparing' || st === 'on_the_way'));
  const waiting = isManager
    ? s.orders.filter((o) => o.firmId === me.firmId && (seesAll || o.managerId === me.id) && open(o.status))
    : s.orders.filter((o) => o.assigneeId === me.id && o.status === 'preparing');
  const done = isManager
    ? s.orders.filter((o) => o.firmId === me.firmId && (seesAll || o.managerId === me.id) && !open(o.status))
    : s.orders.filter((o) => o.assigneeId !== me.id && o.events.some((ev) => ev.byName === me.name));
  // խանութների հայտերը (ոչ մեր ուղարկած «🤝 համագործակցության» առաջարկները)
  const requests = s.links.filter((l) => l.firmId === me.firmId && l.status === 'pending' && l.initiatedBy !== 'firm');
  const myLinks = s.links.filter((l) => l.firmId === me.firmId && (seesAll || l.managerId === me.id) && l.status === 'active');
  // Մենեջերը՝ իր խանութների վճարումները, ներքին աշխատողը (հաշվապահ)՝ ֆիրմայի բոլորը
  const pendingPayments = s.payments.filter(
    (p) => p.firmId === me.firmId && !p.confirmed && (!isManager || s.links.some((l) => l.shopId === p.shopId && l.firmId === p.firmId && (seesAll || l.managerId === me.id))),
  );
  // Գրված / թելադրված պատվերներ իմ խանութներից (ղեկավարը տեսնում է բոլորը)
  const textOrders = s.textOrders.filter((t) => t.status === 'new' && t.firmId === me.firmId && (t.managerId === me.id || me.role === 'admin'));
  // Խնդիրներ՝ իմ պատվերների (մենեջեր) կամ ֆիրմայի (մյուսները); չլուծվածները՝ վերևում
  const issues = s.issues
    .filter((i) => s.orders.some((o) => o.id === i.orderId && o.firmId === me.firmId && (!isManager || (seesAll || o.managerId === me.id))))
    .sort((a, b) => Number(!!a.resolvedAt) - Number(!!b.resolvedAt) || b.createdAt.localeCompare(a.createdAt));
  const openIssues = issues.filter((i) => !i.resolvedAt);
  const statusText: Record<string, string> = { accepted: 'ընդունված', preparing: 'պատրաստվում է', on_the_way: 'ճանապարհին' };
  const today = toISODate(new Date());
  const mine = (o: Order) => o.firmId === me.firmId && (isManager ? (seesAll || o.managerId === me.id) : o.assigneeId === me.id || o.events.some((ev) => ev.byName === me.name));
  const todayAll = s.orders.filter((o) => mine(o) && (o.deliveryDate === today || toISODate(new Date(o.createdAt)) === today));
  const todayDelivered = todayAll.filter((o) => o.status === 'delivered');
  const todayOnWay = todayAll.filter((o) => o.status === 'on_the_way');
  const todayWaiting = todayAll.filter((o) => !['delivered', 'on_the_way'].includes(o.status));
  const evIcon: Record<string, [string, string]> = { delivered: ['✓', colors.primary], on_the_way: ['🚚', YELLOW], accepted: ['👍', colors.dark], preparing: ['📦', BLUE] };
  const todayEvents: Ev[] = [
    ...openIssues.slice(0, 2).map((i) => ({ icon: '⚠', color: colors.danger, title: `${s.shops.find((x) => x.id === s.orders.find((o) => o.id === i.orderId)?.shopId)?.name ?? ''}՝ ${i.qty ? `${i.qty} ` : ''}${issueLabel[i.kind].toLowerCase()}`, sub: 'սեղմիր՝ լուծելու', onPress: () => setTab('issues') })),
    ...todayAll
      .filter((o) => evIcon[o.status])
      .sort((a, b) => (b.events[b.events.length - 1]?.at ?? '').localeCompare(a.events[a.events.length - 1]?.at ?? ''))
      .slice(0, 4)
      .map((o) => {
        const last = o.events[o.events.length - 1];
        const [icon, color] = evIcon[o.status];
        return { icon, color, title: `${s.shops.find((x) => x.id === o.shopId)?.name ?? ''} · ${statusText[o.status] ?? (o.status === 'delivered' ? 'առաքված է' : o.status)}`, sub: [last?.byName, last?.at ? formatTime(last.at) : null].filter(Boolean).join(' · ') };
      }),
  ];
  const total = (o: (typeof s.orders)[number]) => o.items.reduce((sum, i) => sum + (i.actualQty ?? i.sentQty ?? i.qty) * (i.finalPrice ?? i.price ?? 0), 0);
  const nav: FNav[] = [
    { key: 'home', icon: '🏠', label: 'Գլխավոր', onPress: () => setTab('home') },
    { key: 'orders', icon: '🧾', label: 'Պատվերներ', onPress: () => setTab('orders'), badge: waiting.length + textOrders.length },
    { key: 'chat', icon: '💬', label: 'Չաթ', onPress: () => router.push('/chats'), badge: chatBadge },
    { key: 'me', icon: '👤', label: 'Ես', onPress: () => router.push('/account') },
  ];
  const tabTitle: Record<Tab, string> = { home: '', orders: '🧾 Պատվերներ', issues: '⚠️ Խնդիրներ', requests: '🤝 Հայտեր', shops: '🏪 Իմ խանութները', payments: '💳 Վճարումներ', pick: '➕ Ո՞ր խանութի համար' };

  return (
    <Screen>
      {tab === 'home' ? (
        <DHeader sub={`${firm.name} · ${roleLabel}`} name={me.name} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Գլխավոր" onPress={() => (seesAll ? router.replace('/admin') : setTab('home'))} hitSlop={12}>
            <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
          </Pressable>
          <Title>{tabTitle[tab]}</Title>
        </View>
      )}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {tab === 'home' ? (
          <>
            <Ring
              segments={[{ value: todayDelivered.length, color: colors.primary }, { value: todayOnWay.length, color: YELLOW }, { value: todayWaiting.length, color: colors.borderStrong }]}
              center={todayAll.length}
              sub={'պատվեր\nայսօր'}
              onPress={() => setTab('orders')}
              legend={[
                { color: colors.primary, text: `${todayDelivered.length} առաքված` },
                { color: YELLOW, text: `${todayOnWay.length} ճանապարհին` },
                { color: colors.borderStrong, text: `${todayWaiting.length} սպասում է${isManager ? ' քեզ' : ''}`, onPress: () => setTab('orders') },
                ...(openIssues.length ? [{ icon: '⚠️', text: `${openIssues.length} խնդիր`, warn: true, onPress: () => setTab('issues') }] : []),
              ]}
            />
            <FocusCards
              empty="✓ Բոլոր պատվերները ընդունված են"
              items={[
                ...textOrders.map((t) => ({
                  key: `t-${t.id}`,
                  label: '📝 ԳՐՎԱԾ ՊԱՏՎԵՐ',
                  title: s.shops.find((x) => x.id === t.shopId)?.name ?? '',
                  sub: t.text.slice(0, 80),
                  secondary: { label: '✓ Արված է', onPress: () => s.finishTextOrder(t.id) },
                  primary: { label: 'Ձևակերպել', onPress: () => router.push(`/manager/new-order/${t.shopId}?text=${t.id}`) },
                })),
                ...waiting.map((o) => ({
                  key: o.id,
                  label: isManager ? (o.status === 'sent' ? 'ՍՊԱՍՈՒՄ Է ՔԵԶ' : 'ԸՆԴՈՒՆՎԱԾ · ՓՈԽԱՆՑԵԼ') : 'ՊԱՏՐԱՍՏԵԼ',
                  title: s.shops.find((x) => x.id === o.shopId)?.name ?? '',
                  sub: `${o.items.length} ապրանք · ${formatAmd(total(o))} · առաքում՝ ${deliveryLabel(new Date(o.deliveryDate + 'T00:00:00'))}`,
                  chips: [
                    ...o.items.slice(0, 2).map((it) => { const p = s.products.find((x) => x.id === it.productId); return `${p?.name ?? ''} ×${it.sentQty ?? it.qty}`; }),
                    ...(o.items.length > 2 ? [`+${o.items.length - 2}`] : []),
                  ],
                  secondary: { label: '👁 Դիտել', onPress: () => setTab('orders') },
                  primary: isManager && o.status === 'sent'
                    ? { label: '✓ Ընդունել', onPress: () => s.accept(o.id) }
                    : { label: hasTeam ? '➜ Փոխանցել' : '🚚 Առաքել', onPress: () => setTab('orders') },
                })),
              ]}
            />
            <Tiles
              items={isManager ? [
                { icon: '🤝', title: 'Նոր հայտեր', sub: requests.length ? `${requests.length} խանութ սպասում է` : 'նոր հայտ չկա', badge: requests.length || undefined, tint: tint.bordo, onPress: () => setTab('requests') },
                ...(s.perms.includes('payments_view') ? [{ icon: '💳', title: 'Վճարումներ', sub: pendingPayments.length ? `${pendingPayments.length} սպասում է` : 'հաստատված են', warn: pendingPayments.length > 0, tint: tint.orange, onPress: () => setTab('payments') }] : []),
                { icon: '🏪', title: 'Իմ խանութները', sub: `${myLinks.length} խանութ`, tint: tint.yellow, onPress: () => setTab('shops') },
                { icon: '🟢', title: 'Live շուկա', sub: 'թարմ պահանջներ', tint: tint.green, onPress: () => router.push('/market') },
                { icon: '⚠️', title: 'Խնդիրներ', sub: openIssues.length ? `${openIssues.length} չլուծված` : 'խնդիր չկա', warn: openIssues.length > 0, tint: tint.orange, onPress: () => setTab('issues') },
                { icon: '📦', title: 'Պահեստ', sub: 'մնացորդ', tint: tint.blue, onPress: () => router.push('/firm/stock') },
              ] : [
                { icon: '🧾', title: 'Պատվերներ', sub: waiting.length ? `${waiting.length} պատրաստելու` : 'նոր չկա', badge: waiting.length || undefined, tint: tint.bordo, onPress: () => setTab('orders') },
                ...(s.perms.includes('payments_view') ? [{ icon: '💳', title: 'Վճարումներ', sub: pendingPayments.length ? `${pendingPayments.length} սպասում է` : 'հաստատված են', warn: pendingPayments.length > 0, tint: tint.orange, onPress: () => setTab('payments') }] : []),
                { icon: '⚠️', title: 'Խնդիրներ', sub: openIssues.length ? `${openIssues.length} չլուծված` : 'խնդիր չկա', warn: openIssues.length > 0, tint: tint.orange, onPress: () => setTab('issues') },
              ]}
            />
            <Today items={todayEvents} onAll={() => setTab('orders')} />
            {s.perms.includes('products') || s.perms.includes('lines') || isManager ? (
              <View style={{ gap: 8, marginTop: 4 }}>
                {s.perms.includes('products') ? <RowCard title="🛒 Ապրանքներ և գներ" onPress={() => router.push('/firm/products')} /> : null}
                {isManager ? <RowCard title="🔍 Գտնել վարորդ" onPress={() => router.push('/firm/drivers')} /> : null}
                {s.perms.includes('lines') ? <RowCard title="🚚 Գծեր և առաքման օրեր" onPress={() => router.push('/firm/lines')} /> : null}
              </View>
            ) : null}
          </>
        ) : null}

        {tab === 'pick'
          ? myLinks.length === 0
            ? <Text style={styles.muted}>Դեռ խանութ չունեք</Text>
            : myLinks.map((l) => {
                const shop = s.shops.find((x) => x.id === l.shopId);
                return <RowCard key={l.shopId} title={shop?.name ?? ''} sub={placeLine(shop?.district, shop?.address, ' · ')} onPress={() => router.push(`/manager/new-order/${l.shopId}`)} />;
              })
          : null}

        {tab === 'issues' ? (issues.length ? issues.map((i) => <IssueCard key={i.id} issue={i} />) : <Text style={styles.muted}>Խնդիր չկա</Text>) : null}

        {tab === 'orders' ? (
          <>
            {textOrders.map((t) => (
              <View key={t.id} style={[styles.card, { gap: 8, borderColor: colors.primary }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[styles.strong, { flex: 1 }]}>📝 {s.shops.find((x) => x.id === t.shopId)?.name}</Text>
                  <Text style={styles.muted}>{formatDayTime(t.createdAt)}</Text>
                </View>
                <Text style={[styles.body, { fontSize: 16 }]}>{t.text}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" label="Արված է ✓" onPress={() => s.finishTextOrder(t.id)} style={{ flex: 1 }} />
                  <Button label="Ձևակերպել" onPress={() => router.push(`/manager/new-order/${t.shopId}?text=${t.id}`)} style={{ flex: 1 }} />
                </View>
              </View>
            ))}
            <Text style={[styles.strong, { fontSize: 15 }]}>Նոր պատվերներ · {waiting.length}</Text>
            {waiting.length === 0 ? <Text style={styles.muted}>Նոր պատվեր չկա</Text> : null}
            {waiting.map((o) => (
              <OrderCard
                key={o.id}
                order={o}
                withInvoice={!isManager || !hasTeam}
                action={
                  isManager && o.status === 'sent' ? (
                    <Button label="Ընդունել" onPress={() => s.accept(o.id)} />
                  ) : hasTeam ? (
                    <ForwardPicker order={o} />
                  ) : (
                    // Ֆիրման դեռ վարորդներ / աշխատողներ չունի հավելվածում → մենեջերը ինքն է նշում
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Button kind="outline" label="Ճանապարհին" onPress={() => s.setStatus(o.id, 'on_the_way')} style={{ flex: 1 }} />
                      <Button label="Առաքված ✓" onPress={() => s.setStatus(o.id, 'delivered')} style={{ flex: 1 }} />
                    </View>
                  )
                }
              />
            ))}
            {done.length > 0 ? <Text style={[styles.strong, { fontSize: 15, marginTop: 8 }]}>Փոխանցված</Text> : null}
            {done.slice(0, 20).map((o) => (
              <View key={o.id} style={[styles.card, { gap: 6 }]}>
                <Text style={styles.strong}>{s.shops.find((x) => x.id === o.shopId)?.name}</Text>
                <Pill text={o.events[o.events.length - 1]?.text ?? ''} tone="ok" />
              </View>
            ))}
          </>
        ) : null}

        {tab === 'requests'
          ? requests.length === 0
            ? <Text style={styles.muted}>Նոր հայտ չկա</Text>
            : requests.map((l) => <JoinRequest key={l.shopId} shopId={l.shopId} />)
          : null}

        {tab === 'shops' ? (
          <View style={[styles.card, { gap: 8 }]}>
            <Text style={styles.strong}>Իմ թաղամասերը</Text>
            <Text style={styles.muted}>Այս թաղամասերի խանութների հայտերը կգան ձեզ, և խանութները որոնման մեջ ձեզ կտեսնեն որպես իրենց մենեջեր</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {districts.map((d) => {
                const on = (me.districts ?? []).includes(d);
                return (
                  <Pressable
                    key={d}
                    accessibilityRole="button"
                    accessibilityState={{ selected: on }}
                    onPress={async () => {
                      const next = on ? (me.districts ?? []).filter((x) => x !== d) : [...(me.districts ?? []), d];
                      await supabase.rpc('set_my_districts', { p_districts: next });
                      s.reload();
                    }}
                    style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? colors.dark : colors.card, borderWidth: 1, borderColor: on ? colors.dark : colors.borderStrong }}>
                    <Text style={{ color: on ? '#FFFFFF' : colors.text }}>{on ? '✓ ' : ''}{d}</Text>
                  </Pressable>
                );
              })}
            </View>
            <Button kind="dark" label="🏪 Բոլոր խանութները (նոր հաճախորդներ)" onPress={() => router.push('/firm/shops')} />
            {s.perms.includes('lines') ? <Button kind="outline" label="⚙️ Գծեր, առաքման օրեր և վերջնաժամ" onPress={() => router.push('/firm/lines')} /> : null}
          </View>
        ) : null}
        {tab === 'shops'
          ? myLinks.map((l) => {
              const shop = s.shops.find((x) => x.id === l.shopId);
              return (
                <View key={l.shopId} style={[styles.card, { gap: 8 }]}>
                  <Text style={styles.strong}>{shop?.name}</Text>
                  <Text style={styles.muted}>{placeLine(shop?.district, shop?.address, ' · ')}</Text>
                  <Text style={styles.muted}>Գիծ՝</Text>
                  <Chips
                    options={s.lines.filter((x) => x.firmId === me.firmId).map((x) => ({ value: x.id, label: x.name, hint: x.deliveryDays.length ? x.deliveryDays.map((d) => dayShort[d]).join(', ') : 'ամեն օր' }))}
                    value={l.lineId ?? null}
                    onChange={(v) => s.setLinkLine(l.shopId, l.firmId, v)}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button kind="outline" label="Նոր պատվեր" onPress={() => router.push(`/manager/new-order/${l.shopId}`)} style={{ flex: 1 }} />
                    <Button kind="outline" label="⚙️ Քարտ" onPress={() => router.push(`/firm/shop/${l.shopId}`)} style={{ flex: 1 }} />
                  </View>
                </View>
              );
            })
          : null}

        {tab === 'payments' ? (
          pendingPayments.length === 0 ? (
            <Text style={styles.muted}>Հաստատման սպասող վճարում չկա</Text>
          ) : (
            pendingPayments.map((p) => <PaymentCard key={p.id} payment={p} me={me} />)
          )
        ) : null}
      </ScrollView>
      {seesAll ? null : <FloatNav items={nav} active={tab === 'home' || tab === 'orders' || tab === 'shops' ? tab : ''}
        center={isManager ? { icon: '➕', label: 'Պատվեր խանութի համար', onPress: () => setTab('pick') } : { icon: '📦', label: 'Պահեստ', onPress: () => router.push('/firm/stock') }} />}
    </Screen>
  );
}

function OrderCard({ order: o, action, withInvoice }: { order: Order; action: React.ReactNode; withInvoice: boolean }) {
  const { shops, products, issues, setInvoice, perms } = useStore();
  const [inv, setInv] = useState(o.invoiceNumber ?? '');
  const [editing, setEditing] = useState(false);
  const canEdit = perms.includes('order_edit') && ['sent', 'accepted', 'preparing', 'on_the_way'].includes(o.status) && o.items.every((i) => i.id);
  const shop = shops.find((x) => x.id === o.shopId);
  const orderIssues = issues.filter((i) => i.orderId === o.id);
  return (
    <View style={[styles.card, { gap: 10 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={styles.strong}>{shop?.name}</Text>
        <Text style={styles.muted}>{formatTime(o.createdAt)}</Text>
      </View>
      <Text style={styles.muted}>
        {shop?.district} · առաքում՝ {deliveryLabel(new Date(o.deliveryDate + 'T00:00:00'))}
      </Text>
      {editing ? (
        <OrderEdit order={o} onDone={() => setEditing(false)} />
      ) : (
        o.items.map((it) => {
          const p = products.find((x) => x.id === it.productId);
          return (
            <View key={it.id ?? it.productId}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[styles.body, { flex: 1 }]}>{p?.name}</Text>
                <Text style={styles.muted}>{p ? formatQty(p, it.sentQty ?? it.qty) : it.qty}</Text>
              </View>
              <ItemChange item={it} unit={p?.unit} />
              {it.subStatus === 'proposed' ? <Text style={styles.muted}>🔄 Փոխարինումը սպասում է խանութի պատասխանին</Text> : null}
              {it.subStatus === 'rejected' ? <Text style={{ color: colors.warnText, fontSize: 13 }}>❌ Խանութը մերժեց փոխարինումը</Text> : null}
            </View>
          );
        })
      )}
      {canEdit && !editing ? (
        <Pressable accessibilityRole="button" onPress={() => setEditing(true)} hitSlop={8}>
          <Text style={{ color: colors.primaryText, fontWeight: '600' }}>✏️ Փոխել քանակ / գին / փոխարինել</Text>
        </Pressable>
      ) : null}
      {orderIssues.map((i) => (
        <Pill key={i.id} tone="warn" text={`${issueLabel[i.kind]}${i.qty ? ` · ${i.qty}` : ''}`} />
      ))}
      {withInvoice ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput placeholderTextColor={colors.textMuted} importantForAutofill="no"
            accessibilityLabel="Ֆակտուրայի համար"
            placeholder="Ֆակտուրա №"
            value={inv}
            onChangeText={setInv}
            style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }}
          />
          <Button kind="outline" label="Պահել" disabled={!inv || inv === o.invoiceNumber} onPress={() => setInvoice(o.id, inv)} />
        </View>
      ) : null}
      {action}
    </View>
  );
}

function JoinRequest({ shopId }: { shopId: string }) {
  const { shops, lines, session, employees, perms, acceptRequest } = useStore();
  const [line, setLine] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const shop = shops.find((x) => x.id === shopId);
  const me = employees.find((e) => session?.kind === 'employee' && e.id === session.employeeId);
  if (!shop) return null;
  return (
    <View style={[styles.card, { gap: 8 }]}>
      <Text style={styles.muted}>🆕 Միանալու հայտ</Text>
      <Text style={[styles.strong, { fontSize: 18 }]}>{shop.name}</Text>
      <CopyRow label="Անվանում" value={shop.legalName} />
      <CopyRow label="ՀՎՀՀ" value={shop.taxId} />
      <CopyRow label="Հասցե" value={[shop.city, shop.district, shop.address].filter(Boolean).join(', ')} />
      <CopyRow label="Հեռախոս" value={shop.phone} />
      <CopyRow label="Էլ. փոստ" value={shop.email} />
      <CopyRow label="Կոնտակտ" value={shop.contactPerson} />
      <Text style={styles.muted}>Գիծ՝</Text>
      <Chips options={lines.filter((x) => x.firmId === me?.firmId).map((x) => ({ value: x.id, label: x.name }))} value={line} onChange={setLine} />
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      {perms.includes('shops_new') ? (
        <Button label="Ընդունել" onPress={async () => setErr(await acceptRequest(shopId, line))} />
      ) : (
        <Text style={styles.muted}>Հայտը կընդունի ղեկավարը կամ թույլտվություն ունեցող աշխատողը</Text>
      )}
    </View>
  );
}
