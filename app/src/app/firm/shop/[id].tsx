// Գնորդի քարտ (ֆիրմայի կողմից). վերջին 30 օրվա ամփոփում, պայմաններ (զեղչ, սահմանաչափ, գիծ, մենեջեր), 📒 հաշվի պատմություն
// Ղեկավարը փոխում է ամեն ինչ, մենեջերը՝ իր գնորդի պայմանները (թույլտվությունները՝ բազայում)
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { supabase } from '@/lib/supabase';
import { Linking, Pressable, ScrollView, Text, View } from 'react-native';

import { DebtStatement } from '@/components/debt-statement';
import { RecordPayment } from '@/components/record-payment';
import { BadgeLine, RateCard } from '@/components/score';
import { staffKind } from '@/lib/flow';
import { formatAmd, placeLine } from '@/lib/rules';
import { CreditBar } from '@/components/credit-bar';
import { FirmHides } from '@/components/product-hides';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { linePrice, lineQty, type Order, type Perm } from '@/lib/types';
import { openChat } from '@/lib/chat';
import { Button, Card, Chips, Field, Screen, ShopLogo, styles } from '@/lib/ui';

const dayShort: Record<number, string> = { 1: 'երկ', 2: 'երք', 3: 'չրք', 4: 'հնգ', 5: 'ուրբ', 6: 'շբթ', 7: 'կիր' };
const orderTotal = (o: Order) => o.items.reduce((s, i) => s + lineQty(i) * linePrice(i), 0);

export default function FirmShopCard() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, employees, shops, links, lines, orders, payments, debts, perms, setLinkTerms, setLinkLine, setLinkManager, setLinkBlocked } = useStore();
  const [now] = useState(() => Date.now());   // էջը բացելու պահը (§166)
  const [reason, setReason] = useState('');
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    supabase.from('link_block_notes').select('reason').eq('shop_id', id).maybeSingle().then(({ data }) => setNote(data?.reason ?? null));
  }, [id, links]);
  const can = (p: Perm) => perms.includes(p);
  const [discount, setDiscount] = useState<string | null>(null);
  const [limit, setLimit] = useState<string | null>(null);
  const [days, setDays] = useState<string | null>(null);
  // §83. ☐ արգելել սահմանաչափից հետո (null՝ չի փոխվել)
  const [blk, setBlk] = useState<boolean | null>(null);
  const [rdays, setRdays] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [pickLine, setPickLine] = useState(false);
  const [lineSel, setLineSel] = useState<string | null>(null);
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  if (!me) return <Redirect href="/" />;
  const shop = shops.find((s) => s.id === id);
  const link = links.find((l) => l.shopId === id && l.firmId === me.firmId);
  if (!shop || !link) return null;
  const isAdmin = me.role === 'admin';
  // վարորդն ու պահեստը գումարներ չեն տեսնում
  const money = me.role !== 'driver' && staffKind(me.department) !== 'warehouse';

  const since = now - 30 * 86400000;
  const mine = orders.filter((o) => o.shopId === id && o.firmId === me.firmId).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const month = mine.filter((o) => new Date(o.createdAt).getTime() >= since && o.status !== 'returned');
  const ordered = month.reduce((s, o) => s + orderTotal(o), 0);
  const paid = payments.filter((p) => p.shopId === id && p.firmId === me.firmId && p.confirmed && p.markedAt && new Date(p.markedAt).getTime() >= since).reduce((s, p) => s + p.amount, 0);
  const dRow = debts.find((x) => x.shopId === id && x.firmId === me.firmId);
  const debt = dRow?.debt ?? 0;
  const run = async (p: Promise<string | null>) => setMsg(await p);

  const d = discount ?? String(link.discountPct ?? 0);
  const lim = limit ?? (link.creditLimit != null ? String(link.creditLimit) : '');
  const pd = days ?? (link.paymentDays != null ? String(link.paymentDays) : '');
  const rd = rdays ?? String(link.returnDays ?? 10);
  const block = blk ?? !!link.blockOverLimit;
  const changed = block !== !!link.blockOverLimit || rd !== String(link.returnDays ?? 10) || d !== String(link.discountPct ?? 0) || lim !== (link.creditLimit != null ? String(link.creditLimit) : '') || pd !== (link.paymentDays != null ? String(link.paymentDays) : '');
  const summary = `Զեղչ ${link.discountPct ?? 0}% · սահմանաչափ ${link.creditLimit != null ? `${formatAmd(link.creditLimit)}${link.blockOverLimit ? ' (արգելում է)' : ''}` : 'չկա'} · վճարում՝ ${link.paymentDays != null ? `առաքումից ${link.paymentDays} օրում` : 'ժամկետ չկա'} · խնդիր/վերադարձ՝ ${link.returnDays ?? 10} օրում`;
  const curLine = lines.find((x) => x.id === link.lineId);
  const firmLines = lines.filter((x) => x.firmId === me.firmId);
  const canLine = can('lines') || can('shop_terms') || me.role === 'manager' || isAdmin;

  const thin = { borderWidth: 1, borderColor: colors.border, borderRadius: 22, backgroundColor: colors.card, padding: 16 } as const;
  const cap = { fontSize: 12, color: colors.textMuted, letterSpacing: 0.4 } as const;
  const head = { fontSize: 17, color: colors.text } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <ShopLogo name={shop.name} uri={shop.logoUrl} size={44} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.sub} numberOfLines={2}>{`${placeLine(shop.district, shop.address)}${shop.addrCheckedAt ? ' · ✓ հասցեն ստուգված' : shop.addrOffM ? ` · ⚠️ վարորդը իջեցրեց ${shop.addrOffM} մ հեռու` : ''}`}</Text>
          <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }} numberOfLines={2}>{shop.name}</Text>
        </View>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <BadgeLine kind="shop" id={shop.id} />
        {/* 👍/👎 վերջին առաքված պատվերի համար (մենեջերը՝ գնորդին) */}
        <RateCard pending orderId={mine.find((o) => o.status === 'delivered')?.id} />
        {/* §57. արագ գործողություններ՝ գրել, նոր պատվեր */}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="dark" label="💬 Գրել" style={{ flex: 1 }} onPress={async () => {
            const { data: uid } = await supabase.rpc('shop_chat_user', { p_shop: shop.id });
            if (!uid) return setMsg('Գնորդի հետ չաթ դեռ հնարավոր չէ');
            const r = await openChat(uid as string);
            if (r.id) router.push(`/chat/${r.id}`);
            else setMsg(r.error ?? null);
          }} />
          {me.role === 'manager' || isAdmin ? (
            <Button kind="outline" label="➕ Նոր պատվեր" style={{ flex: 1 }} onPress={() => router.push(`/manager/new-order/${shop.id}`)} />
          ) : null}
        </View>
        {shop.phone ? (
          <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${shop.phone}`)}>
            <Text style={{ color: colors.primaryText, fontWeight: '600' }}>📞 {shop.phone}{shop.contactPerson ? ` · ${shop.contactPerson}` : ''}</Text>
          </Pressable>
        ) : null}

        {/* §188. «Վերջին 30 օր»՝ մեկ թվերի տող (նուրբ ոճ) */}
        <View style={[thin, { paddingHorizontal: 4, paddingVertical: 12, gap: 8 }]}>
          <Text style={[cap, { textAlign: 'center' }]}>ՎԵՐՋԻՆ 30 ՕՐ</Text>
          <View style={{ flexDirection: 'row' }}>
            {([
              ['պատվիրել է', ordered, colors.text],
              ['վճարել է', paid, colors.primaryText],
              ['պարտք', debt, Number(debt) > 0 ? colors.brandText : colors.text],
            ] as const).map(([k, v, c], i) => (
              <View key={k} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? 1 : 0, borderColor: colors.border, paddingHorizontal: 4 }}>
                <Text style={{ fontSize: 18, fontWeight: '300', color: c }} numberOfLines={1} adjustsFontSizeToFit>{formatAmd(Number(v))}</Text>
                <Text style={cap}>{k}</Text>
              </View>
            ))}
          </View>
        </View>

        <CreditBar shopId={id} firmId={me.firmId} />
        {dRow?.overdue ? (
          <Text style={{ color: colors.warnText, fontWeight: '600' }}>⏰ Ժամկետանց՝ {formatAmd(dRow.overdue)} · {dRow.daysLate} օր ուշացում</Text>
        ) : null}
        <Card style={{ ...thin, gap: 10 }}>
          <Text style={head}>Պայմաններ</Text>
          {can('shop_terms') ? (
          <>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
            <View style={{ flex: 1 }}>
              <Field label="Զեղչ, %" value={d} onChangeText={(v) => setDiscount(v.replace(/[^\d.]/g, '').slice(0, 5))} keyboardType="number-pad" />
            </View>
            <View style={{ flex: 1 }}>
              <Field label="Պարտքի սահմանաչափ, ֏" value={lim} onChangeText={(v) => setLimit(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="Չկա" />
            </View>
          </View>
          {lim ? (
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: block }} onPress={() => setBlk(!block)} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Text style={{ fontSize: 20, color: colors.text }}>{block ? '☑' : '☐'}</Text>
              <Text style={[styles.body, { flex: 1 }]}>Սահմանաչափն անցնելուց հետո չթողնել պատվիրել</Text>
            </Pressable>
          ) : null}
          <Field label="Վճարման ժամկետ՝ առաքումից քանի օր հետո" value={pd} onChangeText={(v) => setDays(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" placeholder="Չկա (օր.՝ 7)" />
          <Field label="Խնդիր / վերադարձ՝ առաքումից քանի օրում" value={rd} onChangeText={(v) => setRdays(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder="10" />
          {/* «Պահել»՝ միայն երբ ինչ-որ բան փոխվել է; այլապես՝ ամփոփում */}
          {changed ? (
          <Button
            label="Պահել պայմանները"
            disabled={Number(d) > 100 || Number(pd) > 180 || Number(rd) > 60}
            onPress={async () => {
              await run(setLinkTerms(id, me.firmId, Number(d) || 0, lim ? Number(lim) : null, pd ? Number(pd) : null, rd === '' ? null : Number(rd), lim ? block : false));
              setDiscount(null);
              setRdays(null);
              setLimit(null);
              setDays(null);
              setBlk(null);
            }}
          />
          ) : (
            <Text style={{ color: colors.primaryText }}>✓ {summary}</Text>
          )}
          </>
          ) : (
            <Text style={styles.body}>{summary}</Text>
          )}
          {/* §58. գիծ՝ «Գծում չէ» → «➕ Ավելացնել գծի մեջ» → միայն գծերի անունները → Պահպանել */}
          <View style={{ marginTop: 8, gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
            {curLine ? (
              <Text style={{ color: colors.primaryText, fontWeight: '700' }}>
                ✓ Գիծ՝ {curLine.name} · {curLine.deliveryDays.length ? curLine.deliveryDays.map((x) => dayShort[x]).join(', ') : 'ամեն օր'}
                {curLine.orderCutoff ? ` · մինչև ${curLine.orderCutoff}` : ''}
                {curLine.driverId ? ` · ${employees.find((e) => e.id === curLine.driverId)?.name ?? ''}` : ''}
              </Text>
            ) : (
              <Text style={{ color: colors.warnText, fontWeight: '700' }}>Գծում չէ</Text>
            )}
            {canLine && !pickLine ? (
              <Button kind="outline" label={curLine ? '✏️ Փոխել գիծը' : '➕ Ավելացնել գծի մեջ'} onPress={() => { setPickLine(true); setLineSel(link.lineId ?? null); }} />
            ) : null}
            {canLine && pickLine ? (
              firmLines.length ? (
                <>
                  <Chips options={[...firmLines.map((x) => ({ value: x.id, label: x.name })), ...(link.lineId ? [{ value: 'none', label: 'Հանել գծից' }] : [])]} value={lineSel ?? undefined} onChange={setLineSel} />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button kind="outline" label="Չեղարկել" style={{ flex: 1 }} onPress={() => setPickLine(false)} />
                    <Button label="Պահպանել" style={{ flex: 1 }} disabled={!lineSel || lineSel === (link.lineId ?? null)}
                      onPress={async () => { const err = await setLinkLine(id, me.firmId, lineSel === 'none' ? null : lineSel); setMsg(err); if (!err) setPickLine(false); }} />
                  </View>
                </>
              ) : (
                <Text style={styles.muted}>Գծեր դեռ չկան. ստեղծեք «🛣 Իմ գիծը» → «⚙️ Գծեր»-ում</Text>
              )
            ) : null}
          </View>
          {isAdmin && employees.some((e) => e.firmId === me.firmId && e.role === 'manager' && !e.pending && e.active !== false) ? (
            <>
              <Text style={[styles.muted, { marginTop: 6 }]}>Մենեջեր · պահվում է սեղմելիս</Text>
              <Chips
                options={employees.filter((e) => e.firmId === me.firmId && e.role === 'manager' && !e.pending && e.active !== false).map((m) => ({ value: m.id, label: m.name }))}
                value={link.managerId}
                onChange={(v) => run(setLinkManager(id, me.firmId, v))}
              />
            </>
          ) : null}
          {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
        </Card>

        {/* §163. 🚫 ապրանքներ, որոնք այս գնորդի համար փակ են */}
        {can('products') ? <FirmHides shopId={id} firmId={me.firmId} /> : null}

        {/* ⛔ Սև ցուցակ. գնորդը չի կարող պատվիրել (միայն վճարել); պատճառը տեսնում է միայն ֆիրման */}
        {can('blacklist') || link.blocked ? (
          <Card style={{ ...thin, gap: 8, borderColor: link.blocked ? colors.warnText : colors.border }}>
            <Text style={head}>{link.blocked ? '⛔ Սև ցուցակում է' : '⛔ Սև ցուցակ'}</Text>
            {link.blocked && note ? <Text style={styles.body}>Պատճառը՝ {note}</Text> : null}
            {can('blacklist') ? (
              link.blocked ? (
                <Button kind="outline" label="✅ Հանել սև ցուցակից" onPress={() => run(setLinkBlocked(id, me.firmId, false, null))} />
              ) : (
                <>
                  <Field label="Պատճառը (տեսնում է միայն ֆիրման)" value={reason} onChangeText={setReason} autoComplete="off" />
                  <Button kind="outline" label="⛔ Ավելացնել սև ցուցակ" disabled={!reason.trim()} onPress={() => run(setLinkBlocked(id, me.firmId, true, reason.trim()))} />
                </>
              )
            ) : null}
          </Card>
        ) : null}

        {/* §104. 📒 Հաշվի պատմություն. ինչից է գոյացել պարտքը (պատվեր №-ով → պարունակությունը) */}
        {money ? (
          <>
            {me.role === 'admin' || me.role === 'manager' || perms.includes('payments_confirm') ? <RecordPayment fixed shops={[{ id, name: shop.name, debt }]} /> : null}
            <Text style={[head, { marginTop: 6 }]}>📒 Հաշվի պատմություն</Text>
            <DebtStatement shopId={id} firmId={me.firmId} side="firm" name={shop.name} />
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
