// Ղեկավար. կարգավորում է գծերը (վարորդ), խմբերը (անդամներ) և խանութները (մենեջեր, գիծ)։
// Պարզության կանոն. սա մեկ անգամ կարգավորվող էջ է, սովորական աշխատողը այն չի տեսնում։
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Linking, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { formatAmd, normalizePhone, toISODate } from '@/lib/rules';
import { PlatformLink } from '@/components/chat-button';
import { DepartmentsEditor } from '@/components/departments-editor';
import { Territories } from '@/components/territories';
import { WarehouseLocation } from '@/components/warehouse-location';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { pickAndUpload } from '@/lib/media';
import { LinesEditor, LinesExplainer } from '@/components/lines-editor';
import { ActivationCard } from '@/components/activation-card';
import { PaymentCard } from '@/components/payment-card';
import { FirmProfile } from '@/components/firm-profile';
import { Button, Card, Chips, CopyRow, Field, Logo, Screen, styles, Title } from '@/lib/ui';
import { inviteLink } from '@/lib/links';
import { JoinRequests } from '@/components/join-requests';
import { WorkLink } from '@/components/work-link';
import { DHeader, FloatNav, FocusCards, Ring, Tiles, tint, YELLOW } from '@/components/d-home';
import { useChatBadge } from '@/components/home-kit';

const dayShort = ['', 'երկ', 'երք', 'չրք', 'հնգ', 'ուրբ', 'շբթ', 'կիր'];

export default function Admin() {
  const { session, employees, firms, shops, links, lines, orders, issues, debts, payments, setLineDriver, setLineCutoff, setLinkManager, setLinkLine, inviteEmployee, setLinkTerms, updateFirm, signOut, reload, departments } = useStore();
  const chatBadge = useChatBadge();
  const [tab, setTab] = useState<'today' | 'lines' | 'shops' | 'people' | 'firm'>('today');
  const [inv, setInv] = useState<{ name: string; role: 'manager' | 'staff' | 'driver'; department: string; phone: string }>({ name: '', role: 'driver', department: '', phone: '' });
  const [code, setCode] = useState<{ code: string; phone: string; name: string } | null>(null);
  const [drivers, setDrivers] = useState<{ driver_id: string; name: string; checked_in: boolean; open_orders: number }[]>([]);
  useEffect(() => {
    if (tab === 'today') supabase.rpc('driver_load').then(({ data }) => setDrivers(data ?? []));
  }, [tab, orders]);
  const [error, setError] = useState<string | null>(null);
  if (session?.kind !== 'employee') return <Redirect href="/" />;
  const me = employees.find((e) => e.id === session.employeeId)!;
  const firm = firms.find((f) => f.id === me.firmId)!;
  const staff = employees.filter((e) => e.firmId === me.firmId && e.id !== me.id && !e.pending);
  const driverList = staff.filter((e) => e.role === 'driver');
  const managers = staff.filter((e) => e.role === 'manager');
  const firmLines = lines.filter((l) => l.firmId === me.firmId);
  const firmLinks = links.filter((l) => l.firmId === me.firmId);
  const run = async (p: Promise<string | null>) => setError(await p);
  const roleName = (r: string, d?: string) => d ?? ({ manager: 'մենեջեր', driver: 'վարորդ', staff: 'աշխատող', admin: 'ղեկավար' } as Record<string, string>)[r];

  // Նոր ֆիրմա. գործիքները բաց են միայն բանկային ստուգումից հետո
  if (firm.verified === false) {
    return (
      <Screen>
        <Title sub={`${firm.name} · ղեկավար`}>Բարի գալուստ</Title>
        <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
          <ActivationCard code={firm.verificationCode} paidAt={firm.verificationPaidAt} />
          <Button kind="outline" label="Թարմացնել" onPress={() => reload()} />
          <Button kind="outline" label="Դուրս գալ" onPress={() => { signOut(); router.replace('/'); }} />
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      {tab === 'today' ? (
        <DHeader sub={`${firm.name} · ղեկավար`} name={me.name} right={<View style={{ flexDirection: 'row', gap: 12 }}><PlatformLink /><WorkLink /></View>} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Գլխավոր" onPress={() => setTab('today')} hitSlop={12}>
            <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
          </Pressable>
          <Title sub={`${firm.name} · ղեկավար`}>Կարգավորումներ</Title>
        </View>
      )}
      <JoinRequests firmId={me.firmId} />

      <View style={{ marginBottom: 12, display: tab === 'today' ? 'none' : 'flex' }}>
        <Chips
          options={[
            { value: 'today', label: 'Այսօր' },
            { value: 'lines', label: 'Գծեր' },
            { value: 'shops', label: 'Խանութներ' },
            { value: 'people', label: 'Աշխատողներ' },
            { value: 'firm', label: 'Ֆիրմա' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {error ? <Text style={{ color: colors.warnText, marginBottom: 8 }}>{error}</Text> : null}

      <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {/* Հիշեցում. պահեստի տեղը (հեռավորության համար) */}
        {tab === 'today' && firm.baseLat == null ? (
          <Pressable accessibilityRole="button" onPress={() => setTab('firm')} style={[styles.card, { backgroundColor: colors.warmBg, borderColor: colors.warmBg }]}>
            <Text style={[styles.strong, { color: colors.warnText }]}>📍 Նշեք պահեստի տեղը</Text>
            <Text style={styles.body}>որ խանութները տեսնեն՝ որքան մոտ եք · «Ֆիրմա» ներդիր →</Text>
          </Pressable>
        ) : null}
        {tab === 'today' ? (
          (() => {
            const today = toISODate(new Date());
            const fo = orders.filter((o) => o.firmId === me.firmId);
            const todayOrders = fo.filter((o) => toISODate(new Date(o.createdAt)) === today);
            const pend = payments.filter((p) => p.firmId === me.firmId && !p.confirmed);
            // բոլորը՝ այսօրվա պատվերներից (նույն բազմությունը, ինչ կենտրոնի թիվը)
            const deliveredToday = todayOrders.filter((o) => o.status === 'delivered').length;
            const inWork = todayOrders.filter((o) => ['accepted', 'preparing', 'on_the_way'].includes(o.status)).length;
            const waitingMgr = todayOrders.filter((o) => o.status === 'sent').length;
            const issues3 = issues.filter((i) => fo.some((o) => o.id === i.orderId) && Date.now() - new Date(i.createdAt).getTime() < 3 * 86400000).length;
            const totalDebt = debts.filter((d) => d.firmId === me.firmId).reduce((a, d) => a + d.debt, 0);
            return (
              <>
                <Ring
                  segments={[{ value: deliveredToday, color: colors.primary }, { value: inWork, color: YELLOW }, { value: waitingMgr, color: colors.borderStrong }]}
                  center={todayOrders.length}
                  sub={'պատվեր\nայսօր'}
                  legend={[
                    { color: colors.primary, text: `${deliveredToday} առաքված` },
                    { color: YELLOW, text: `${inWork} ընթացքում` },
                    { color: colors.borderStrong, text: `${waitingMgr} սպասում են մենեջերին` },
                    ...(issues3 ? [{ icon: '⚠️', text: `${issues3} խնդիր (3 օր)`, warn: true }] : []),
                  ]}
                />
                <FocusCards items={fo.filter((o) => o.status === 'sent').slice(0, 5).map((o) => ({
                  key: o.id,
                  label: 'ՍՊԱՍՈՒՄ Է ՄԵՆԵՋԵՐԻՆ',
                  title: shops.find((x) => x.id === o.shopId)?.name ?? '',
                  sub: [employees.find((e) => e.id === o.managerId)?.name, `${o.items.length} ապրանք`].filter(Boolean).join(' · '),
                  primary: { label: '👁 Դիտել', onPress: () => router.push('/manager') },
                }))} />
                <Tiles items={[
                  { icon: '👥', title: 'Աշխատողներ', sub: `${staff.length} մարդ`, tint: tint.bordo, onPress: () => setTab('people') },
                  { icon: '🛣', title: 'Գծեր', sub: `${firmLines.length} գիծ`, tint: tint.yellow, onPress: () => setTab('lines') },
                  { icon: '🏪', title: 'Խանութներ', sub: 'տարածքներ, մենեջերներ', tint: tint.green, onPress: () => setTab('shops') },
                  { icon: '💳', title: 'Պարտքեր', sub: formatAmd(totalDebt), warn: pend.length > 0, tint: tint.orange, onPress: () => router.push('/manager') },
                  { icon: '📦', title: 'Պահեստ', sub: 'մնացորդ', tint: tint.blue, onPress: () => router.push('/firm/stock') },
                  { icon: '🏢', title: 'Ֆիրմա', sub: 'պրոֆիլ, պահեստի տեղը', tint: tint.bordo, onPress: () => setTab('firm') },
                ]} />
                <Text style={[styles.strong, { fontSize: 15, marginTop: 6 }]}>Մենեջերներ</Text>
                {managers.map((m) => (
                  <View key={m.id} style={[styles.card, { flexDirection: 'row', justifyContent: 'space-between' }]}>
                    <Text style={styles.strong}>{m.name}</Text>
                    <Text style={styles.muted}>
                      սպասում՝ {fo.filter((o) => o.managerId === m.id && o.status === 'sent').length} · այսօր՝ {todayOrders.filter((o) => o.managerId === m.id).length}
                    </Text>
                  </View>
                ))}
                <Text style={[styles.strong, { fontSize: 15, marginTop: 6 }]}>Վարորդներ</Text>
                {drivers.map((d) => (
                  <View key={d.driver_id} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: d.checked_in ? colors.live : colors.borderStrong }} />
                    <Text style={[styles.strong, { flex: 1 }]}>{d.name}</Text>
                    <Text style={styles.muted}>{d.checked_in ? 'գործի է' : 'դեռ ոչ'} · {d.open_orders} պատվեր</Text>
                  </View>
                ))}
                {pend.length ? <Text style={[styles.strong, { fontSize: 15, marginTop: 6 }]}>Վճարումներ՝ սպասում են հաստատման</Text> : null}
                {/* Ղեկավարը հաստատում է միայն եթե ինքն իրեն նշել է «հաստատում է վճարումներ» (Աշխատողներ ներդիր) */}
                {pend.map((p) => <PaymentCard key={p.id} payment={p} me={me} />)}
              </>
            );
          })()
        ) : null}

        {tab === 'people' ? (
          <>
            <Card style={{ gap: 10 }}>
              <Button kind="dark" label="🔐 Թույլտվություններ (ում ինչ կարելի է)" onPress={() => router.push('/firm/permissions')} />
              <Button kind="outline" label="🔍 Գտնել վարորդ հավելվածում" onPress={() => router.push('/firm/drivers')} />
              <Text style={styles.strong}>Նոր աշխատող (կոդով)</Text>
              <Field label="Անուն" value={inv.name} onChangeText={(v) => setInv({ ...inv, name: v })} />
              <Chips
                options={[{ value: 'manager', label: 'Մենեջեր' }, { value: 'staff', label: 'Ներքին աշխատող' }, { value: 'driver', label: 'Վարորդ' }]}
                value={inv.role}
                onChange={(v) => setInv({ ...inv, role: v as typeof inv.role })}
              />
              {inv.role === 'staff' ? (
                departments.length ? (
                  <>
                    <Text style={styles.muted}>Բաժին</Text>
                    <Chips options={[...departments.map((d) => ({ value: d, label: d })), { value: '', label: 'Առանց բաժնի' }]} value={inv.department} onChange={(v) => setInv({ ...inv, department: v })} />
                  </>
                ) : (
                  <Field label="Բաժին (օր.՝ Պահեստ, Հաշվապահություն)" value={inv.department} onChangeText={(v) => setInv({ ...inv, department: v })} />
                )
              ) : null}
              <Field label="Հեռախոս" value={inv.phone} onChangeText={(v) => setInv({ ...inv, phone: v })} keyboardType="phone-pad" />
              <Button
                label="Ստանալ հրավերի կոդ"
                disabled={!inv.name.trim()}
                onPress={async () => {
                  const r = await inviteEmployee(inv.name.trim(), inv.role, inv.department, inv.phone);
                  setError(r.error ?? null);
                  if (r.code) { setCode({ code: r.code, phone: normalizePhone(inv.phone), name: inv.name.trim() }); setInv({ name: '', role: 'driver', department: '', phone: '' }); }
                }}
              />
              {code ? (
                <View style={{ backgroundColor: colors.primarySoft, borderRadius: 12, padding: 12, gap: 8 }}>
                  <Text style={styles.body}>Ուղարկեք կոդը {code.name}-ին{code.phone.length > 4 ? ` (${code.phone})` : ''}՝</Text>
                  {/* Հեռախոսի հաղորդագրությունը բացվում է պատրաստի տեքստով, մնում է սեղմել «Ուղարկել» */}
                  <InviteSend code={code.code} phone={code.phone} firm={firm.name} />
                  <CopyRow label="Հղում" value={inviteLink(code.code)} />
                  <CopyRow label="Կոդ" value={code.code} />
                  <Text style={styles.muted}>Մեկ անգամյա է և գործում է 48 ժամ։</Text>
                </View>
              ) : null}
            </Card>
            <DepartmentsEditor firmId={me.firmId} />
            {[me, ...staff].map((e) => (
              <View key={e.id} style={[styles.card, { gap: 6 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={[styles.strong, { flex: 1 }]}>{e.name}{e.id === me.id ? ' (դուք)' : ''}</Text>
                  <Text style={styles.muted}>{roleName(e.role, e.department)}</Text>
                </View>

              </View>
            ))}
          </>
        ) : null}

        {tab === 'firm' ? (
          <Card style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Logo name={firm.name} uri={firm.logoUrl} bg={firm.color.bg} fg={firm.color.fg} size={64} />
              <Button
                kind="outline"
                label="Փոխել լոգոն"
                onPress={async () => {
                  const r = await pickAndUpload(`firm/${firm.id}`);
                  if (r.url) run(updateFirm({ logo_url: r.url }));
                  if (r.error) setError(r.error);
                }}
              />
            </View>
            {/* Խանութները սա տեսնում են «Բոլոր մատակարարները» էջում */}
            <FirmProfile firm={firm} />
            <WarehouseLocation firm={firm} />
            <Button kind="dark" label="Ապրանքներ →" onPress={() => router.push('/firm/products')} />
            <Button kind="outline" label="📦 Պահեստ →" onPress={() => router.push('/firm/stock')} />
          </Card>
        ) : null}

        {tab === 'lines' ? (
          <>
            <LinesExplainer />
            <LinesEditor lines={firmLines} firmId={me.firmId} canCreate shopIds={firmLinks.map((l) => l.shopId)} />
          </>
        ) : null}

        {tab === 'shops' ? <Button kind="dark" label="🏪 Բոլոր խանութները (նոր հաճախորդներ)" onPress={() => router.push('/firm/shops')} /> : null}
        {tab === 'shops' ? <Button kind="outline" label="🟢 Live շուկա" onPress={() => router.push('/market')} /> : null}
        {tab === 'shops' ? <Territories firmId={me.firmId} /> : null}
        {tab === 'shops'
          ? // Խանութները՝ ըստ թաղամասերի. սեղմելով՝ խանութի քարտ (ամփոփում, պայմաններ, պատվերներ)
            [...new Set(firmLinks.map((l) => shops.find((x) => x.id === l.shopId)?.district || 'Առանց թաղամասի'))].sort().map((dist) => {
              const inDist = firmLinks.filter((l) => (shops.find((x) => x.id === l.shopId)?.district || 'Առանց թաղամասի') === dist);
              return (
                <View key={dist} style={{ gap: 6 }}>
                  <Text style={[styles.strong, { color: colors.textMuted, fontSize: 14, marginTop: 6 }]}>
                    {dist} · {inDist.length} խանութ
                  </Text>
                  {inDist.map((l) => {
                    const shop = shops.find((x) => x.id === l.shopId);
                    const debt = debts.find((d) => d.shopId === l.shopId && d.firmId === l.firmId)?.debt ?? 0;
                    return (
                      <Pressable
                        key={l.shopId}
                        accessibilityRole="button"
                        onPress={() => router.push(`/firm/shop/${l.shopId}`)}
                        style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.strong}>{shop?.name}</Text>
                          <Text style={styles.muted}>
                            {managers.find((m) => m.id === l.managerId)?.name ?? ''}
                            {l.discountPct ? ` · զեղչ ${l.discountPct}%` : ''}
                          </Text>
                        </View>
                        {debt > 0 ? <Text style={{ color: colors.brandText, fontWeight: '700' }}>{formatAmd(debt)}</Text> : null}
                        <Text style={{ color: colors.textMuted }}>›</Text>
                      </Pressable>
                    );
                  })}
                </View>
              );
            })
          : null}
      </ScrollView>
      <FloatNav active={tab === 'today' ? 'home' : tab}
        items={[
          { key: 'home', icon: '🏠', label: 'Գլխավոր', onPress: () => setTab('today') },
          { key: 'people', icon: '👥', label: 'Թիմ', onPress: () => setTab('people') },
          { key: 'chat', icon: '💬', label: 'Չաթ', onPress: () => router.push('/chats'), badge: chatBadge || undefined },
          { key: 'me', icon: '👤', label: 'Ես', onPress: () => router.push('/account') },
        ]}
        center={{ icon: '🧾', label: 'Պատվերներ', onPress: () => router.push('/manager') }} />
    </Screen>
  );
}

/** Հրավերի կոդը՝ SMS / WhatsApp / Viber-ով, պատրաստի տեքստով (ավտոմատ SMS՝ հետո, SMS ծառայությամբ) */
function InviteSend({ code, phone, firm }: { code: string; phone: string; firm: string }) {
  const text = `Բարև։ ${firm}-ը հրավիրում է ձեզ «Մատակարար» հավելված։ Գրանցվեք այս հղումով (գործում է 48 ժամ)՝ ${inviteLink(code)}`;
  const t = encodeURIComponent(text);
  const digits = phone.replace(/\D/g, '');
  const has = digits.length > 4;
  const open = (url: string) => Linking.openURL(url).catch(() => {});
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      <Button label="SMS" onPress={() => open(`sms:${has ? `+${digits}` : ''}${Platform.OS === 'ios' ? '&' : '?'}body=${t}`)} style={{ flex: 1 }} />
      <Button label="WhatsApp" onPress={() => open(has ? `https://wa.me/${digits}?text=${t}` : `https://wa.me/?text=${t}`)} style={{ flex: 1 }} />
      <Button label="Viber" onPress={() => open(`viber://forward?text=${t}`)} style={{ flex: 1 }} />
    </View>
  );
}
