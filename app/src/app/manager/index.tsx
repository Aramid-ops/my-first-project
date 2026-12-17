// Մենեջեր և ներքին աշխատողներ (օֆիս, առաքման բաժին, պահեստ, հաշվապահ)
// Մենեջեր՝ Պատվերներ · Հայտեր · Իմ գնորդները
// Ներքին աշխատող՝ Պատվերներ · Վճարումներ
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { RefreshScroll } from '@/components/refresh-scroll';
import { InvitesCard } from '@/components/invites-card';
import { BranchSwitcher } from '@/components/branch-switcher';
import { ForwardPicker } from '@/components/forward-picker';
import { ItemsTabs } from '@/components/items-tabs';
import { MyItems } from '@/components/my-items';
import { RecordPayment } from '@/components/record-payment';
import { PaymentCard } from '@/components/payment-card';
import { UndoPanel } from '@/components/undo-panel';
import { LowStockRow, lowText, refill, useLowStock } from '@/components/low-stock';
import { firmHasAdmin, formatAmd, formatDayTime, formatTime, placeLine, toISODate } from '@/lib/rules';
import { IssueCard, RowCard } from '@/components/home-kit';
import { Shortcuts, StartCard, type StartStep } from '@/components/manager-home';
import { DHeader, FocusCards, monthCount, monthDistinct, useMonthStats, type Focus } from '@/components/d-home';
import { MonthRing } from '@/components/hero-card';
import { districts } from '@/lib/districts';
import { flowLine, staffKind } from '@/lib/flow';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { issueLabel, type Order } from '@/lib/types';
import { Button, Card, Pill, Screen, ShopLogo, styles, Title } from '@/lib/ui';
import { Focus as FocusCard, head } from '@/components/thin';
import { InviteSend } from '@/components/invite-send';
import { shopInviteText } from '@/lib/links';
import { HelpBox, RoleStart, TourCard } from '@/components/guide';
import { managerTour } from '@/lib/guide';
import { DeliverButtons, JoinRequest, OrderCard, printOrders } from '@/components/manager-orders';

const dayShort = ['', 'երկ', 'երք', 'չրք', 'հնգ', 'ուրբ', 'շբթ', 'կիր'];
const TABS = ['home', 'orders', 'issues', 'shops', 'line', 'payments', 'pick'] as const;
type Tab = (typeof TABS)[number];

export default function Inbox() {
  const s = useStore();
  // ներդիրը պահվում է հասցեում (?tab=…), որ ներքևի գոտին և էջի կոճակները համաձայն լինեն (SPEC §52)
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const tab: Tab = TABS.includes(tabParam as Tab) ? (tabParam as Tab) : 'home';
  const setTab = (t: Tab) => router.setParams({ tab: t });
  // «✏️ Փոխել» (կամ քարտի սեղմում)՝ «Պատվերներ» ներդիրը, տվյալ պատվերը՝ վերևում և ընդգծված
  const { open: openId, sub } = useLocalSearchParams<{ open?: string; sub?: string }>();
  const openOrder = (id?: string) => router.setParams({ tab: 'orders', open: id ?? '' });
  const [shopQ, setShopQ] = useState('');
  const [openLine, setOpenLine] = useState<string | null>(null);
  // §115. «↩ Հետ պահեստ»՝ որ պատվերի համար է բաց պատճառի դաշտը
  const [back, setBack] = useState<{ id: string; note: string } | null>(null);
  const low = useLowStock();
  const meEmp = s.session?.kind === 'employee' ? s.employees.find((e) => e.id === (s.session as { employeeId: string }).employeeId) : undefined;
  const month = useMonthStats(!!meEmp && (meEmp.role !== 'staff' || staffKind(meEmp.department) === 'accounting'));
  // ծանուցումից եկած, արդեն ավարտված պատվեր → դիտման էջ (միայն բացելիս, ոչ թե «✅ Առաքված» սեղմելուց հետո)
  const [openWasDone] = useState(() => !!openId && s.orders.some((o) => o.id === openId && !['sent', 'accepted', 'preparing', 'on_the_way'].includes(o.status)));
  if (s.session?.kind !== 'employee') return <Redirect href="/" />;
  const me = s.employees.find((e) => e.id === (s.session as { employeeId: string }).employeeId);
  if (!me) return <Redirect href="/" />;
  // ղեկավարը այստեղ տեսնում է ֆիրմայի բոլոր պատվերները (ինչպես մենեջեր՝ առանց գնորդների սահմանափակման)
  const seesAll = me.role === 'admin';
  const isManager = me.role === 'manager' || seesAll;
  // Ունի՞ ֆիրման ուրիշ աշխատողներ / վարորդներ, որոնց կարելի է փոխանցել
  const hasTeam = s.employees.some((e) => e.firmId === me.firmId && e.id !== me.id && (e.role === 'staff' || e.role === 'driver'));
  const hasDrivers = s.employees.some((e) => e.firmId === me.firmId && e.role === 'driver');
  if (seesAll && tab === 'home') return <Redirect href="/admin" />;

  // Մենեջեր՝ իր գնորդների նոր պատվերները; ներքին աշխատող՝ իրեն փոխանցվածները
  const open = (st: string) => st === 'sent' || st === 'accepted' || (!hasTeam && (st === 'preparing' || st === 'on_the_way'));
  const waiting = isManager
    ? s.orders.filter((o) => o.firmId === me.firmId && (seesAll || o.managerId === me.id) && open(o.status))
    : s.orders.filter((o) => (o.assigneeId === me.id || o.recipients.includes(me.id)) && o.status === 'preparing' && !o.packedAt && o.packState !== 'review');
  // §115. 🔵 պահեստը փոխել է քանակը → մենեջերը՝ ✓ Ընդունել / ↩ Հետ պահեստ
  const reviews = isManager ? s.orders.filter((o) => o.firmId === me.firmId && (seesAll || o.managerId === me.id) && o.packState === 'review') : [];
  // ընթացքում (փոխանցված, դեռ չառաքված). մենեջերը կարող է ավարտել (SPEC §70)
  const inProgress = isManager
    ? s.orders.filter((o) => o.firmId === me.firmId && (seesAll || o.managerId === me.id) && !open(o.status) && ['accepted', 'preparing', 'on_the_way'].includes(o.status))
    : [];
  if (tab === 'orders' && openWasDone && openId) return <Redirect href={`/firm/order/${openId}`} />;
  const deliveredToday = isManager
    ? s.orders.filter((o) => o.firmId === me.firmId && (seesAll || o.managerId === me.id) && o.status === 'delivered'
        && toISODate(new Date(o.events[o.events.length - 1]?.at ?? o.createdAt)) === toISODate(new Date()))
    : [];
  // գնորդների հայտերը (ոչ մեր ուղարկած «🤝 համագործակցության» առաջարկները)
  const requests = s.links.filter((l) => l.firmId === me.firmId && l.status === 'pending' && l.initiatedBy !== 'firm');
  const myLinks = s.links.filter((l) => l.firmId === me.firmId && (seesAll || l.managerId === me.id) && l.status === 'active');
  const shopNeedle = shopQ.trim().toLowerCase();
  const myShops = myLinks
    .map((link) => ({ link, shop: s.shops.find((x) => x.id === link.shopId), debt: s.debts.find((d) => d.shopId === link.shopId && d.firmId === me.firmId)?.debt ?? 0 }))
    .filter((x) => !shopNeedle || `${x.shop?.name ?? ''} ${x.shop?.district ?? ''} ${x.shop?.address ?? ''}`.toLowerCase().includes(shopNeedle))
    .sort((a, b) => (a.shop?.name ?? '').localeCompare(b.shop?.name ?? ''));
  // Մենեջերը՝ իր գնորդների վճարումները, ներքին աշխատողը (հաշվապահ)՝ ֆիրմայի բոլորը
  const pendingPayments = s.payments.filter(
    (p) => p.firmId === me.firmId && !p.confirmed && (!isManager || s.links.some((l) => l.shopId === p.shopId && l.firmId === p.firmId && (seesAll || l.managerId === me.id))),
  );
  // Գրված / թելադրված պատվերներ իմ գնորդներից (ղեկավարը տեսնում է բոլորը)
  const textOrders = s.textOrders.filter((t) => t.status === 'new' && t.firmId === me.firmId && (t.managerId === me.id || me.role === 'admin'));
  // Խնդիրներ՝ իմ պատվերների (մենեջեր) կամ ֆիրմայի (մյուսները); չլուծվածները՝ վերևում
  const issues = s.issues
    .filter((i) => s.orders.some((o) => o.id === i.orderId && o.firmId === me.firmId && (!isManager || (seesAll || o.managerId === me.id))))
    .sort((a, b) => Number(!!a.resolvedAt) - Number(!!b.resolvedAt) || b.createdAt.localeCompare(a.createdAt));
  const openIssues = issues.filter((i) => !i.resolvedAt);
  const today = toISODate(new Date());
  const mine = (o: Order) => o.firmId === me.firmId && (isManager ? (seesAll || o.managerId === me.id) : o.assigneeId === me.id || o.recipients.includes(me.id) || o.events.some((ev) => ev.byName === me.name));
  // §112. առաքվածը՝ միայն առաքման օրը (ոչ թե «առաքման ամսաթվով»), մնացածը՝ այսօր ստեղծված կամ այսօր առաքվելիք
  const dayOf = (at?: string) => (at ? toISODate(new Date(at)) : '');
  // §115. պահեստ՝ հավաքված / փոխանցված / մենեջերին սպասող (կանաչ քարտից հետո)
  const handled = isManager ? [] : s.orders.filter((o) => mine(o) && ['accepted', 'preparing', 'on_the_way'].includes(o.status) && !waiting.includes(o));
  // §116. փողը՝ մենեջեր, ղեկավար, հաշվապահ; պահեստն ու մյուսները՝ թվեր
  const money = isManager || staffKind(me.department) === 'accounting';
  const warehouse = !money;
  const firmOrders = s.orders.filter((o) => o.firmId === me.firmId);
  const myOrders = firmOrders.filter((o) => seesAll || o.managerId === me.id);
  const myDebt = s.debts.filter((d) => d.firmId === me.firmId && myLinks.some((l) => l.shopId === d.shopId)).reduce((a, d) => a + Math.max(0, d.debt), 0);
  // §125. հաշվապահ՝ իմ գրանցած վճարումները և միջին ժամանակը (գնորդը նշեց → ես գրանցեցի)
  const myConfirmed = s.payments.filter((p) => p.firmId === me.firmId && p.confirmedBy === me.id && p.confirmedAt);
  const avgHours = (() => {
    const xs = myConfirmed.filter((p) => p.markedAt).slice(0, 50).map((p) => (new Date(p.confirmedAt!).getTime() - new Date(p.markedAt!).getTime()) / 3600e3);
    return xs.length ? Math.round((xs.reduce((a, x) => a + x, 0) / xs.length) * 10) / 10 : null;
  })();
  const total = (o: (typeof s.orders)[number]) => o.items.reduce((sum, i) => sum + (i.actualQty ?? i.sentQty ?? i.qty) * (i.finalPrice ?? i.price ?? 0), 0);
  const shopName = (id: string) => s.shops.find((x) => x.id === id)?.name ?? '';
  const oldTotal = (o: Order) => o.items.reduce((sum, i) => sum + i.qty * (i.price ?? 0), 0);
  const changes = (o: Order) => o.items.filter((i) => i.sentQty != null && i.sentQty !== i.qty)
    .map((i) => `${s.products.find((x) => x.id === i.productId)?.name ?? ''} ${i.qty} → ${i.sentQty}`);
  const packTag = (o: Order) => {
    if (o.packState === 'review') return isManager ? '🔵 պահեստը փոխել է' : '⏳ սպասում է մենեջերին (փոփոխված)';
    if (o.packState === 'returned') return '↩ վերադարձված է պահեստ';
    const to = s.employees.find((e) => e.id === o.assigneeId);
    if (!isManager && to && to.id !== me.id && to.role === 'driver') return `➜ փոխանցված է · ${to.name}`;
    if (o.status === 'on_the_way') return '🚚 ճանապարհին';
    return o.packedAt ? '📦 հավաքված է' : '';
  };
  const reviewCards = reviews.map((o): Focus => ({
    key: `p-${o.id}`, tone: 'blue', label: '🔵 ՊԱՀԵՍՏՈՒՄ ՓՈՓՈԽՎԵԼ Է', title: `№ ${o.orderNo} · ${shopName(o.shopId)}`,
    chips: changes(o), sum: `Ընդամենը՝ ${formatAmd(oldTotal(o))} → ${formatAmd(total(o))}`,
    onPress: () => router.push(`/firm/order/${o.id}`),
    secondary: { label: '↩ Հետ պահեստ', onPress: () => setBack({ id: o.id, note: '' }) },
    primary: { label: '✓ Ընդունել', onPress: () => void s.reviewPack(o.id, true) },
  }));
  // «↩ Հետ պահեստ»՝ պատճառը պարտադիր
  const backPanel = back && reviews.some((o) => o.id === back.id) ? (
    <View style={{ borderRadius: radius.xl, padding: 14, gap: 8, backgroundColor: colors.focusBlue }}>
      <Text style={{ color: colors.focusBlueLabel, fontSize: 12, fontWeight: '400' }}>↩ ՀԵՏ ՊԱՀԵՍՏ · № {reviews.find((o) => o.id === back.id)?.orderNo}</Text>
      <TextInput accessibilityLabel="Պատճառը" value={back.note} onChangeText={(note) => setBack({ ...back, note })} placeholder="Պատճառը (օր.՝ ստուգիր, 6 հատ կա)" placeholderTextColor={colors.textMuted} autoFocus
        style={{ minHeight: 44, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: '#FFFFFF', color: '#17201C', fontSize: 15 }} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <Button kind="outline" label="Չեղարկել" onPress={() => setBack(null)} style={{ flex: 1 }} />
        <Button label="↩ Ուղարկել" disabled={!back.note.trim()} onPress={() => { void s.reviewPack(back.id, false, back.note.trim()); setBack(null); }} style={{ flex: 1 }} />
      </View>
    </View>
  ) : null;
  // §101. 🚀 Սկսեք այստեղից (մենեջեր). քայլերն ինքն են ✓ նշվում, բոլորը՝ արված → քարտը թաքնվում է
  const firm = s.firms.find((f) => f.id === me.firmId);
  const solo = me.role === 'manager' && !firmHasAdmin(s.employees, firm);
  const firmProducts = s.products.filter((p) => p.firmId === me.firmId && !p.archived).length;
  // §134. «Գտեք գնորդներ»՝ հանված (առանց տնօրենի Հետախույզը փակ է, քարտը չէր ավարտվի). Հետախույզը՝ ներքևի քառակուսիներում
  const steps = { products: '🛒 Ավելացրեք ապրանքները', areas: '📍 Նշեք ձեր թաղամասերը', line: '🛣 Առաքման օրեր և ժամ' };
  const firmLines = s.lines.filter((x) => x.firmId === me.firmId);
  const startSteps: StartStep[] = [
    { label: steps.products, done: firmProducts > 0, onPress: () => router.push(s.perms.includes('products') ? '/firm/products' : '/chats') },
    { label: steps.areas, done: !!me.districts?.length, onPress: () => setTab('line') },
    { label: steps.line, done: firmLines.some((x) => x.deliveryDays.length > 0 || !!x.orderCutoff), onPress: () => router.push(s.perms.includes('lines') ? '/firm/lines' : '/chats') },
  ];
  const start = me.role === 'manager' && startSteps.some((x) => !x.done) ? startSteps : null;
  const tabTitle: Record<Tab, string> = { home: '', orders: '🧾 Պատվերներ', issues: '⚠️ Խնդիրներ', shops: '🏪 Իմ գնորդները', line: '🛣 Իմ գիծը', payments: '💳 Վճարումներ', pick: '➕ Ո՞ր գնորդի համար' };

  return (
    <Screen>
      {tab === 'home' ? (
        // ինքնուրույն մենեջերը՝ իր ճյուղերի անունով և «⇄» (SPEC §62)
        <DHeader sub={me.role === 'manager' ? (() => { const f = s.firms.find((x) => x.id === me.firmId); return f ? `${f.name}${f.archived ? ' · 🗄 արխիվ' : ''}` : undefined; })() : undefined} right={me.role === 'manager' ? <BranchSwitcher /> : undefined} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Գլխավոր" onPress={() => (seesAll ? router.replace('/admin') : setTab('home'))} hitSlop={12}>
            <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
          </Pressable>
          {tab === 'payments' ? <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }}>Վճարումներ</Text> : <Title>{tabTitle[tab]}</Title>}
        </View>
      )}
      <RefreshScroll style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
        <InvitesCard />
        {tab === 'home' ? (
          <>
            {/* §131. պահեստ / հաշվապահ՝ առաջին քայլերը */}
            {me.role === 'staff' && staffKind(me.department) === 'warehouse' ? (
              <RoleStart who="warehouse" steps={[
                { id: 'start:wh-orders', label: '📋 Բացեք պատրաստելու պատվերները', done: false, soft: true, onPress: () => setTab('orders') },
                { label: '📦 Հավաքեք առաջին պատվերը («Հավաքված»)', done: firmOrders.some((o) => o.packedBy === me.id), onPress: () => setTab('orders') },
              ]} />
            ) : null}
            {me.role === 'staff' && staffKind(me.department) === 'accounting' ? (
              <RoleStart who="account" steps={[
                { id: 'start:acc-pay', label: '💳 Բացեք վճարումները', done: false, soft: true, onPress: () => setTab('payments') },
                { label: '✅ Գրանցեք առաջին վճարումը', done: myConfirmed.length > 0, onPress: () => setTab('payments') },
                { id: 'start:acc-debts', label: '📒 Նայեք պարտքերի ցուցակը', done: false, soft: true, onPress: () => router.push('/lists?kind=debts&scope=firm') },
              ]} />
            ) : null}
            {/* §116. գումարը՝ միայն մենեջեր, ղեկավար, հաշվապահ. պահեստը՝ հավաքված պատվերների թիվը */}
            {money ? (
              isManager ? (
                <MonthRing tone="firm" title="Վաճառք" stats={month} moneyHidden={s.moneyHidden} goldLabel="Ոսկե մատակարար"
                  today={[
                    { color: '#2E9E5B', value: myOrders.filter((o) => o.status === 'delivered' && o.deliveryDate === today).length, label: 'առաքված', onPress: () => setTab('orders') },
                    { color: '#2F6FD6', value: myOrders.filter((o) => o.status === 'on_the_way').length, label: 'ճանապարհին', onPress: () => setTab('orders') },
                    { color: '#E08A1E', value: myOrders.filter((o) => o.status === 'sent').length, label: 'նոր պատվեր', onPress: () => setTab('orders') },
                  ]}
                  avg={!s.moneyHidden && month?.count ? `միջին պատվեր՝ ${formatAmd(Math.round(month.amount / month.count))}` : undefined}
                  subject={{ kind: 'user', id: s.userId, fix: () => router.push('/me') }}
                  chips={[
                    { value: month?.count ?? 0, label: 'պատվեր', onPress: () => setTab('orders') },
                    { value: monthDistinct(myOrders, (o) => o.createdAt, (o) => o.shopId), label: 'գնորդ', onPress: () => setTab('shops') },
                    ...(s.moneyHidden ? [] : [{ value: formatAmd(myDebt), label: 'պարտք', warn: myDebt > 0, onPress: () => router.push(`/lists?kind=debts&scope=${seesAll ? 'firm' : 'mine'}`) }]),
                  ]}
                  onPress={() => router.push({ pathname: '/reports', params: { from: `${today.slice(0, 8)}01`, to: today } })}
                />
              ) : (
                // §125. 🧾 հաշվապահ՝ տիֆանի, «Գրանցված վճարումներ»
                <MonthRing tone="account" title="Գրանցված վճարումներ" countLabel="գրանցված" goldLabel="Ոսկե հաշվապահ"
                  today={[
                    { color: '#2E9E5B', value: myConfirmed.filter((p) => dayOf(p.confirmedAt) === today).length, label: 'գրանցված', onPress: () => setTab('payments') },
                    { color: '#E08A1E', value: pendingPayments.length, label: 'սպասում են', onPress: () => setTab('payments') },
                    { color: '#2F6FD6', value: myConfirmed.filter((p) => p.confirmedAt?.slice(0, 7) === today.slice(0, 7)).length, label: 'այս ամիս', onPress: () => setTab('payments') },
                  ]}
                  avg={avgHours == null ? undefined : `միջին ժամանակ՝ ⏱ ${avgHours} ժ`}
                  stats={monthCount(myConfirmed.map((p) => p.confirmedAt))}
                  subject={{ kind: 'user', id: s.userId, fix: () => router.push('/me') }}
                  chips={[
                    { value: myConfirmed.filter((p) => p.confirmedAt?.slice(0, 7) === today.slice(0, 7)).length, label: 'գրանցված', onPress: () => setTab('payments') },
                    { value: avgHours == null ? '—' : `⏱ ${avgHours} ժ`, label: 'միջին ժամանակ' },
                    { value: pendingPayments.length, label: 'սպասում են', warn: pendingPayments.length > 0, onPress: () => setTab('payments') },
                  ]}
                  onPress={() => setTab('payments')}
                />
              )
            ) : (
              <MonthRing tone="warehouse" title="Հավաքված" stats={monthCount(firmOrders.map((o) => o.packedAt))} countLabel="հավաքված" onPress={() => setTab('orders')}
                subject={{ kind: 'user', id: s.userId, fix: () => router.push('/me') }}
                chips={[
                  { value: firmOrders.filter((o) => dayOf(o.packedAt) === today).length, label: 'այսօր', onPress: () => setTab('orders') },
                  { value: waiting.length, label: 'պատրաստելու', warn: waiting.length > 0, onPress: () => setTab('orders') },
                  { value: monthDistinct(firmOrders, (o) => o.packedAt, (o) => o.shopId), label: 'գնորդ', onPress: () => setTab('orders') },
                ]}
              />
            )}
            {/* §115. 🔵 պահեստի փոփոխությունը՝ մենեջերին */}
            <FocusCards items={reviewCards} />
            {backPanel}
            {/* §101. 🟢 կանաչ քարտ՝ միայն պատվերներ (ամեն մեկը՝ անմիջապես քարտից) */}
            <FocusCards
              empty={isManager ? undefined : '✓ Պատրաստելու պատվեր չկա'}
              items={[
                ...textOrders.map((t): Focus => ({
                  key: `t-${t.id}`, tone: 'green', label: '📝 ԳՐՎԱԾ ՊԱՏՎԵՐ', title: shopName(t.shopId), sub: `«${t.text.slice(0, 80)}${t.text.length > 80 ? '…' : ''}»`,
                  secondary: { label: '✓ Արված է', onPress: () => s.finishTextOrder(t.id) },
                  primary: { label: 'Ձևակերպել', onPress: () => router.push(`/manager/new-order/${t.shopId}?text=${t.id}`) },
                })),
                ...waiting.map((o): Focus => ({
                  key: o.id, tone: 'green', label: o.status === 'sent' ? '🧾 ՆՈՐ ՊԱՏՎԵՐ' : isManager ? '🧾 ԸՆԴՈՒՆՎԱԾ' : o.packState === 'returned' ? '↩ ՄԵՆԵՋԵՐԻՑ' : '📦 ՊԱՏՐԱՍՏԵԼՈՒ',
                  title: shopName(o.shopId), sub: o.packNote ? `💬 ${o.packNote}` : `Առաքում՝ ${s.deliveryText(o.shopId, o.firmId, o.deliveryDate).toLowerCase()}`,
                  chips: [...o.items.slice(0, 3).map((i) => `${s.products.find((x) => x.id === i.productId)?.name ?? ''} ×${i.qty}`), ...(o.items.length > 3 ? [`+${o.items.length - 3}`] : [])],
                  sum: `Ընդամենը՝ ${formatAmd(total(o))}`,
                  onPress: () => openOrder(o.id),
                  // §115. պահեստ՝ ✓ Հավաքված է (վարորդ ունենալիս՝ նաև «➜ Փոխանցել» պատվերի էջում)
                  secondary: { label: !isManager && hasDrivers ? '➜ Փոխանցել' : '✏️ Փոխել', onPress: () => openOrder(o.id) },
                  primary: !isManager
                    ? { label: '✓ Հավաքված է', onPress: () => void s.packOrder(o.id) }
                    : o.status === 'sent'
                      ? { label: '✓ Ընդունել', onPress: () => s.accept(o.id) }
                      : { label: hasTeam ? '➜ Փոխանցել' : '🚚 Առաքել', onPress: () => openOrder(o.id) },
                })),
              ]}
            />
            {/* §101. 🟥 բորդո քարտ՝ մնացած ամեն նոր բան (հայտ, խնդիր, վճարում) */}
            {isManager && !start ? <FocusCards items={[
              ...requests.map((l): Focus => ({
                key: `r-${l.shopId}`, label: '🤝 ՀԱՄԱԳՈՐԾԱԿՑՈՒԹՅԱՆ ՀԱՅՏ', title: shopName(l.shopId),
                sub: placeLine(s.shops.find((x) => x.id === l.shopId)?.district, s.shops.find((x) => x.id === l.shopId)?.address, ' · '),
                onPress: () => setTab('shops'),
                secondary: { label: '👁 Նայել', onPress: () => setTab('shops') },
                primary: s.perms.includes('shops_new') ? { label: '✓ Ընդունել', onPress: () => void s.acceptRequest(l.shopId, null) } : undefined,
              })),
              ...openIssues.map((i): Focus => ({
                key: `i-${i.id}`, label: '⚠️ ԽՆԴԻՐ', title: shopName(s.orders.find((o) => o.id === i.orderId)?.shopId ?? ''),
                sub: `${issueLabel[i.kind]} · ${s.products.find((x) => x.id === i.productId)?.name ?? ''}`,
                primary: { label: 'Բացել', onPress: () => setTab('issues') },
              })),
              ...low.map((x): Focus => ({
                key: `s-${x.p.id}`, label: x.state === 'out' ? '⛔ ՎԵՐՋԱՑԱՎ' : '🔴 ՊԱԿԱՍՈՒՄ Է', title: x.p.name, sub: lowText(x),
                primary: { label: 'Լրացնել', onPress: () => refill(x.p.id, s.perms.includes('products')) },
              })),
              ...pendingPayments.map((p): Focus => ({
                key: `p-${p.id}`, label: '💳 ՎՃԱՐՈՒՄ', title: shopName(p.shopId), sum: formatAmd(p.amount),
                primary: { label: 'Բացել', onPress: () => setTab('payments') },
              })),
            ]} /> : null}
            {/* §130. «Սկսեք այստեղից»-ից հետո՝ ծանոթացում */}
            {me.role === 'manager' && !start ? <TourCard who="manager" groups={managerTour(!firmHasAdmin(s.employees, firm))} /> : null}
            {start ? <StartCard steps={start} action={start.find((x) => !x.done)?.label === steps.products ? '+ Ավելացնել առաջին ապրանքը' : 'Շարունակել'} /> : null}
            <Shortcuts
              items={isManager ? [
                { icon: '🏪', label: 'Իմ գնորդները', sub: `${myLinks.length ? `${myLinks.length} գնորդ` : 'դեռ չկա'}${requests.length ? ` · ${requests.length} հայտ` : ''}`, badge: requests.length, onPress: () => setTab('shops') },
                // §134. Հետախույզը՝ միշտ (առանց տնօրենի՝ 🔒 և «Հրավիրել տնօրենին»)
                { icon: '🕵️', label: 'Հետախույզ օգնական', sub: firmHasAdmin(s.employees, firm) ? 'նոր գնորդներ' : '🔒 թիմով ընկերությունների համար', onPress: () => router.push('/firm/shops?demand=1') },
                ...(start ? [] : [
                  { icon: '🟢', label: 'Live շուկա', sub: 'առաջարկ և պահանջարկ', onPress: () => router.push('/market') },
                ]),
                // 4-րդը. թիմ ունի՝ 👥 Իմ թիմը, չունի՝ 🛒 Իմ ապրանքները (թիմը՝ ներքևի գոտում)
                ...(solo && hasTeam && !start
                  ? [{ icon: '👥', label: 'Իմ թիմը', sub: 'աշխատակիցներ, հրավեր', onPress: () => router.push('/manager/team') }]
                  : s.perms.includes('products')
                    ? [{ icon: '🛒', label: 'Իմ ապրանքները', sub: firmProducts ? `${firmProducts} ապրանք` : '+ Ավելացնել', onPress: () => router.push('/firm/products') }]
                    : [{ icon: '🛣', label: 'Իմ գիծը', sub: 'թաղամասեր, առաքման օրեր', onPress: () => setTab('line') }]),
              ] : [
                // §74. պահեստի աշխատողը վճարումներ չի տեսնում
                ...(s.perms.includes('payments_view') && staffKind(me.department) !== 'warehouse' ? [{ icon: '💳', label: 'Վճարումներ', sub: pendingPayments.length ? `${pendingPayments.length} սպասում է` : 'նոր վճարում չկա', badge: pendingPayments.length, onPress: () => setTab('payments') }] : []),
                { icon: '⚠️', label: 'Խնդիրներ', sub: openIssues.length + low.length ? `${openIssues.length + low.length} բաց` : 'խնդիր չկա', badge: openIssues.length + low.length, onPress: () => setTab('issues') },
                ...(staffKind(me.department) !== 'accounting' ? [{ icon: '📦', label: 'Պահեստ', sub: 'մնացորդ, մուտք, գույքագրում', onPress: () => router.push('/firm/stock') }] : []),
                ...(staffKind(me.department) === 'accounting' ? [{ icon: '📊', label: 'Հաշվետվություններ', sub: 'ամփոփում, Excel', onPress: () => router.push('/reports') }] : []),
              ]}
            />
          </>
        ) : null}

        {tab === 'pick'
          ? myLinks.length === 0
            ? <Text style={styles.muted}>Դեռ գնորդ չունեք</Text>
            : myLinks.map((l) => {
                const shop = s.shops.find((x) => x.id === l.shopId);
                return <RowCard key={l.shopId} left={<ShopLogo name={shop?.name ?? ''} uri={shop?.logoUrl} />} title={shop?.name ?? ''} sub={placeLine(shop?.district, shop?.address, ' · ')} onPress={() => router.push(`/manager/new-order/${l.shopId}`)} />;
              })
          : null}

        {tab === 'issues' ? (
          <>
            {low.map((x) => <LowStockRow key={x.p.id} item={x} />)}
            {issues.map((i) => <IssueCard key={i.id} issue={i} />)}
            {!issues.length && !low.length ? <Text style={styles.muted}>Խնդիր չկա</Text> : null}
            <UndoPanel kinds={['pick', 'decision', 'receive']} />
          </>
        ) : null}

        {/* §118. պահեստ՝ [Պատվերներ | 📋 Իմ ապրանքները], ինչպես գնորդում */}
        {tab === 'orders' && warehouse ? <ItemsTabs items={sub === 'items'} onChange={(v) => router.setParams({ sub: v ? 'items' : '' })} /> : null}
        {tab === 'orders' && warehouse && sub === 'items' ? (
          <MyItems firm={{ id: me.firmId, canEdit: s.perms.includes('stock'), onPick: (pid) => router.push({ pathname: '/firm/stock', params: { product: pid } }) }} />
        ) : null}
        {tab === 'orders' && !(warehouse && sub === 'items') ? (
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
            {reviewCards.length ? <FocusCards items={reviewCards} /> : null}
            {backPanel}
            <Text style={[styles.strong, { fontSize: 15 }]}>Նոր պատվերներ · {waiting.length}</Text>
            {/* §117. պահեստ՝ 🖨 տպել բոլորը (ինչպես գնորդի պահեստում) */}
            {waiting.length > 1 ? <Button kind="outline" icon="🖨" label={`Տպել բոլոր պատվերները (${waiting.length})`} onPress={() => void printOrders(waiting, s)} /> : null}
            {waiting.length === 0 ? <Text style={styles.muted}>Նոր պատվեր չկա</Text> : null}
            {[...waiting].sort((a, b) => Number(b.id === openId) - Number(a.id === openId)).map((o) => (
              <OrderCard
                key={o.id}
                order={o}
                focus={o.id === openId}
                withInvoice={!isManager || !hasTeam}
                action={
                  isManager && o.status === 'sent' ? (
                    <Button label="Ընդունել" onPress={() => s.accept(o.id)} />
                  ) : !isManager ? (
                    !hasTeam ? null : changes(o).length && !o.packedAt ? (
                      <Text style={[styles.muted, { fontSize: 13 }]}>✏️ Քանակը փոխված է. նախ «✓ Հավաքված է», մենեջերը կհաստատի, հետո՝ փոխանցել</Text>
                    ) : <ForwardPicker order={o} />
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
            {/* §127. գծին առաքում կցված չէ → պատվերը մնում է մենեջերի վրա */}
            {(() => {
              if (!hasDrivers) return null;
              const orphan = s.orders.filter((o) => o.firmId === me.firmId && (seesAll || o.managerId === me.id) && (o.status === 'accepted' || o.status === 'preparing') && !o.crew.length && !o.driverId);
              const byLine = new Map<string, number>();
              for (const o of orphan) {
                const lineId = s.links.find((l) => l.shopId === o.shopId && l.firmId === o.firmId)?.lineId;
                const name = s.lines.find((x) => x.id === lineId)?.name ?? 'առանց գծի';
                byLine.set(name, (byLine.get(name) ?? 0) + 1);
              }
              return [...byLine].map(([name, n]) => (
                <View key={name} style={[styles.card, { gap: 8, borderColor: colors.accent, borderWidth: 2, backgroundColor: colors.warnBg }]}>
                  <Text style={[styles.strong, { color: colors.warnText }]}>⚠️ Գիծ «{name}»-ին առաքում կցված չէ</Text>
                  <Text style={{ color: colors.warnText, fontSize: 13 }}>{n} պատվեր սպասում է · փոխանցեք ներքևից կամ կցեք գծին</Text>
                  {s.perms.includes('lines') ? <Button kind="outline" label="👥 Կցել գծին" onPress={() => router.push('/firm/lines')} /> : null}
                </View>
              ));
            })()}
            {inProgress.length > 0 ? <Text style={[styles.strong, { fontSize: 15, marginTop: 8 }]}>🚚 Ընթացքում · {inProgress.length}</Text> : null}
            {inProgress.map((o) => (
              <Pressable key={o.id} accessibilityRole="button" onPress={() => router.push(`/firm/order/${o.id}`)} style={[styles.card, { gap: 6 }, o.id === openId ? { borderColor: colors.dark, borderWidth: 2 } : null]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[styles.strong, { flex: 1 }]}>№ {o.orderNo} · {shopName(o.shopId)}</Text>
                  <Text style={styles.strong}>{formatAmd(total(o))}</Text>
                </View>
                <Text style={styles.muted}>{formatDayTime(o.createdAt)} · {flowLine(o, s.employees)}</Text>
                {packTag(o) ? <Pill tone={o.packState ? 'info' : 'ok'} text={packTag(o)} /> : null}
                {o.status === 'preparing' && hasDrivers ? <ForwardPicker order={o} label="👥 Փոխանցել ուրիշին" /> : null}
                <DeliverButtons order={o} />
              </Pressable>
            ))}
            {/* §115. պահեստ՝ հավաքված / փոխանցված / մենեջերին սպասող */}
            {handled.length > 0 ? <Text style={[styles.strong, { fontSize: 15, marginTop: 8 }]}>Պատվերներ · {handled.length}</Text> : null}
            {handled.map((o) => (
              <Pressable key={o.id} accessibilityRole="button" onPress={() => router.push(`/firm/order/${o.id}`)} style={[styles.card, { gap: 6 }]}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <Text style={[styles.strong, { flex: 1 }]}>№ {o.orderNo} · {shopName(o.shopId)}</Text>
                  <Text style={styles.strong}>{formatAmd(total(o))}</Text>
                </View>
                <Text style={styles.muted} numberOfLines={1}>{changes(o).join(', ') || o.items.map((i) => `${s.products.find((x) => x.id === i.productId)?.name ?? ''} ×${i.qty}`).join(', ')}</Text>
                {packTag(o) ? <Pill tone={o.packState ? 'info' : 'ok'} text={packTag(o)} /> : null}
                {o.assigneeId === me.id && o.packedAt ? <DeliverButtons order={o} /> : null}
              </Pressable>
            ))}
            {/* §104. այսօր առաքվածները՝ մինչև 00:00, հետո՝ միայն գնորդի «📒 Հաշվի պատմություն»-ում */}
            {deliveredToday.length > 0 ? <Text style={[styles.strong, { fontSize: 15, marginTop: 8 }]}>✓ Այսօր առաքված · {deliveredToday.length}</Text> : null}
            {deliveredToday.map((o) => (
              <Pressable key={o.id} accessibilityRole="button" onPress={() => router.push(`/firm/order/${o.id}`)} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 8 }]}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={styles.strong} numberOfLines={1}>№ {o.orderNo} · {shopName(o.shopId)}</Text>
                  <Text style={styles.muted}>{formatTime(o.events[o.events.length - 1]?.at ?? o.createdAt)} · {formatAmd(total(o))}</Text>
                </View>
                <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text>
              </Pressable>
            ))}
          </>
        ) : null}

        {tab === 'shops' ? <HelpBox id="shops" /> : null}
        {tab === 'shops' ? (
          <>
            {/* §195. գլխավորը՝ գնորդների ընդհանուր պարտքը (բորդո) */}
            <FocusCard side="firm" label={`Իմ գնորդները · ${myLinks.length}`} value={s.moneyHidden ? `${myLinks.length} գնորդ` : formatAmd(myDebt)}
              sub={s.moneyHidden ? undefined : 'ընդհանուր պարտք'} onPress={s.moneyHidden ? undefined : () => router.push(`/lists?kind=debts&scope=${seesAll ? 'firm' : 'mine'}`)} />
            {requests.map((l) => <JoinRequest key={l.shopId} shopId={l.shopId} />)}
            {/* §154. 📲 հրավեր՝ WhatsApp / Viber / SMS, հղումով գրանցվածը՝ միանգամից հայտ ձեզ */}
            {firm ? (
              <Card style={{ gap: 8 }}>
                <Text style={head()}>Հրավիրել գնորդին</Text>
                <Text style={[styles.muted, { fontSize: 13 }]}>Ուղարկեք հղումը։ Գրանցվելուն պես նա կհայտնվի այստեղ՝ որպես միանալու հայտ։</Text>
                <InviteSend code="" phone="" firm={firm.name} text={shopInviteText(firm.name, firm.id, me.id)} />
              </Card>
            ) : null}
            <TextInput accessibilityLabel="Փնտրել գնորդ" value={shopQ} onChangeText={setShopQ} placeholder="🔎 Փնտրել գնորդ…" placeholderTextColor={colors.textMuted} importantForAutofill="no"
              style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text, fontSize: 15 }} />
            {myLinks.length === 0 ? <Text style={styles.muted}>Դեռ գնորդ չունեք։ Գտեք նոր հաճախորդներ ներքևի կոճակով</Text> : null}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              {myShops.map(({ link: l, shop, debt }) => (
                <Pressable key={l.shopId} accessibilityRole="button" accessibilityLabel={shop?.name} onPress={() => router.push(`/firm/shop/${l.shopId}`)}
                  style={{ width: '48%', flexGrow: 1, maxWidth: '49%', aspectRatio: 1, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card, padding: 12, alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                  <ShopLogo name={shop?.name ?? ''} uri={shop?.logoUrl} size={56} />
                  <Text style={[styles.strong, { textAlign: 'center' }]} numberOfLines={2}>{shop?.name}</Text>
                  <Text style={[styles.muted, { fontSize: 12, textAlign: 'center' }]} numberOfLines={1}>{shop?.district ?? ''}</Text>
                  {debt > 0 ? <Text style={{ color: colors.brandText, fontSize: 12, fontWeight: '400' }}>Պարտք՝ {formatAmd(debt)}</Text> : null}
                </Pressable>
              ))}
            </View>
            {shopQ && !myShops.length && myLinks.length ? <Text style={styles.muted}>Չգտնվեց</Text> : null}
          </>
        ) : null}

        {tab === 'line' ? <HelpBox id="areas" /> : null}
        {tab === 'line' ? (
          <View style={[styles.card, { gap: 8 }]}>
            <Text style={head()}>Իմ թաղամասերը</Text>
            <Text style={styles.muted}>Այս թաղամասերի գնորդների հայտերը կգան ձեզ, և գնորդները որոնման մեջ ձեզ կտեսնեն որպես իրենց մենեջեր</Text>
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
                      s.patch((x) => ({ employees: x.employees.map((e) => (e.id === me.id ? { ...e, districts: next } : e)) }));
                      const { error } = await supabase.rpc('set_my_districts', { p_districts: next });
                      if (error) s.reload();
                      else s.sync();
                    }}
                    style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', backgroundColor: on ? colors.dark : colors.card, borderWidth: 1, borderColor: on ? colors.dark : colors.borderStrong }}>
                    <Text style={{ color: on ? '#FFFFFF' : colors.text }}>{on ? '✓ ' : ''}{d}</Text>
                  </Pressable>
                );
              })}
            </View>
            {s.perms.includes('lines') ? <Button kind="dark" label="⚙️ Գծեր, առաքման օրեր և վերջնաժամ" onPress={() => router.push('/firm/lines')} /> : null}
            <Button kind="outline" label="🔍 Գտնել վարորդ" onPress={() => router.push('/firm/drivers')} />
          </View>
        ) : null}
        {/* §58. գծերը՝ փակ քարտեր; սեղմելիս՝ գծի գնորդները (միայն դիտելու, գիծը դնում են գնորդի էջից) */}
        {tab === 'line'
          ? [...s.lines.filter((x) => x.firmId === me.firmId).map((x) => ({ key: x.id, line: x, shops: myLinks.filter((l) => l.lineId === x.id) })),
             { key: 'none', line: null, shops: myLinks.filter((l) => !l.lineId || !s.lines.some((x) => x.id === l.lineId)) }]
              .filter((g) => g.line || g.shops.length)
              .map((g) => {
                const isOpen = openLine === g.key;
                return (
                  <View key={g.key} style={[styles.card, { gap: 8 }, g.line ? null : { borderColor: colors.warnText }]}>
                    <Pressable accessibilityRole="button" accessibilityState={{ expanded: isOpen }} onPress={() => setOpenLine(isOpen ? null : g.key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.strong, g.line ? null : { color: colors.warnText }]}>{g.line ? `🛣 ${g.line.name}` : '⚠️ Գծում չեն'}</Text>
                        {g.line ? (
                          <Text style={styles.muted}>
                            {g.line.deliveryDays.length ? g.line.deliveryDays.map((d) => dayShort[d]).join(', ') : 'ամեն օր'}
                            {g.line.orderCutoff ? ` · մինչև ${g.line.orderCutoff}` : ''}
                          </Text>
                        ) : null}
                      </View>
                      <Text style={styles.muted}>{g.shops.length} գնորդ {isOpen ? '▴' : '▾'}</Text>
                    </Pressable>
                    {isOpen
                      ? g.shops.length
                        ? g.shops.map((l) => {
                            const shop = s.shops.find((x) => x.id === l.shopId);
                            return <RowCard key={l.shopId} left={<ShopLogo name={shop?.name ?? ''} uri={shop?.logoUrl} />} title={shop?.name ?? ''} sub={placeLine(shop?.district, shop?.address, ' · ')} onPress={() => router.push(`/firm/shop/${l.shopId}`)} />;
                          })
                        : <Text style={styles.muted}>Այս գծում ձեր գնորդներից չկա</Text>
                      : null}
                  </View>
                );
              })
          : null}
        {tab === 'line' && !s.lines.some((x) => x.firmId === me.firmId) ? <Text style={styles.muted}>Գծեր դեռ չկան. ստեղծեք «⚙️ Գծեր»-ում</Text> : null}

        {tab === 'payments' ? <HelpBox id="debts" /> : null}
        {tab === 'payments' ? (
          <>
            {/* §173. մենեջերը՝ իր գնորդներին, տնօրենը/հաշվապահը՝ բոլորին */}
            {isManager || s.perms.includes('payments_confirm') ? (
              <RecordPayment shops={s.links.filter((l) => l.firmId === me.firmId && l.status === 'active' && (!isManager || seesAll || l.managerId === me.id))
                .map((l) => ({ id: l.shopId, name: s.shops.find((x) => x.id === l.shopId)?.name ?? '', debt: s.debts.find((d) => d.shopId === l.shopId && d.firmId === me.firmId)?.debt ?? 0 }))
                .sort((a, b) => a.name.localeCompare(b.name))} />
            ) : null}
            {pendingPayments.length === 0 ? <Text style={styles.muted}>Հաստատման սպասող վճարում չկա</Text> : null}
            {pendingPayments.map((p) => <PaymentCard key={p.id} payment={p} me={me} />)}
            <UndoPanel kinds={['payment']} />
          </>
        ) : null}
      </RefreshScroll>
    </Screen>
  );
}

// §117. 🖨 պատվերի թերթիկ՝ «Տրված» դատարկ սյունով (նույնը, ինչ գնորդի պահեստում)
