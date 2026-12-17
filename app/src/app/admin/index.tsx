// Ղեկավար. կարգավորում է գծերը (վարորդ), խմբերը (անդամներ) և գնորդները (մենեջեր, գիծ)։
// Պարզության կանոն. սա մեկ անգամ կարգավորվող էջ է, սովորական աշխատողը այն չի տեսնում։
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { RewardBadge, useTeamBadges } from '@/components/reward';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { formatAmd, normalizePhone, toISODate } from '@/lib/rules';
import { RefreshScroll } from '@/components/refresh-scroll';
import { InvitesCard } from '@/components/invites-card';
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
import { Button, Card, Chips, confirm, CopyRow, Field, Logo, say, Screen, styles, Title } from '@/lib/ui';
import { cap, head, thin } from '@/components/thin';
import { inviteLink } from '@/lib/links';
import { JoinRequests } from '@/components/join-requests';
import { InviteHint, InviteSend } from '@/components/invite-send';
import { MergedWork } from '@/components/merged-work';
import { ExcelImport } from '@/components/excel-import';
import { type Col } from '@/lib/excel';
import { exportCsv } from '@/lib/export';
import { ArchiveButton } from '@/components/archive-kit';
import { BranchSwitcher } from '@/components/branch-switcher';
import { RowCard } from '@/components/home-kit';
import { DHeader, FocusCards, monthDistinct, Tiles, useMonthStats } from '@/components/d-home';
import { MonthRing } from '@/components/hero-card';
import { HelpBox, RoleStart, TourCard } from '@/components/guide';
import { bossTour } from '@/lib/guide';


const ADMIN_TABS = ['today', 'lines', 'shops', 'people', 'firm'] as const;
type AdminTab = (typeof ADMIN_TABS)[number];

const STAFF_COLS: Col[] = [
  { key: 'name', label: 'Անուն', alias: ['name'], required: true },
  { key: 'role', label: 'Պաշտոն', alias: ['role', 'դեր'], required: true },
  { key: 'department', label: 'Բաժին', alias: ['department'] },
  { key: 'phone', label: 'Հեռախոս', alias: ['phone'] },
];
/** Excel-ի պաշտոն → դեր + պաշտոն առաքման խմբում (SPEC §70) */
const ROLE_OF: Record<string, ['manager' | 'staff' | 'driver', string]> = {
  'մենեջեր': ['manager', ''], 'աշխատող': ['staff', ''], 'ներքին աշխատող': ['staff', ''], 'վարորդ': ['driver', ''], 'առաքիչ': ['driver', 'Առաքիչ'], 'բանվոր': ['driver', 'Բանվոր'],
};

export default function Admin() {
  const codes = useRef<string[][]>([]);
  const { session, employees, firms, shops, links, lines, orders, debts, payments, products, inviteEmployee, updateFirm, signOut, reload, departments } = useStore();
  const month = useMonthStats();
  // ներդիրը պահվում է հասցեում (?tab=…), որ ներքևի գոտին և էջի կոճակները համաձայն լինեն (SPEC §52)
  const { tab: tabParam } = useLocalSearchParams<{ tab?: string }>();
  const badges = useTeamBadges();   // §142. ⭐ աստղերը
  const tab: AdminTab = ADMIN_TABS.includes(tabParam as AdminTab) ? (tabParam as AdminTab) : 'today';
  const setTab = (t: AdminTab) => router.setParams({ tab: t });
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
  const staff = employees.filter((e) => e.firmId === me.firmId && e.id !== me.id && !e.pending && e.active !== false);
  const managers = staff.filter((e) => e.role === 'manager');
  const firmLines = lines.filter((l) => l.firmId === me.firmId);
  const firmLinks = links.filter((l) => l.firmId === me.firmId);
  const run = async (p: Promise<string | null>) => setError(await p);
  const roleName = (r: string, d?: string) => d ?? ({ manager: 'մենեջեր', driver: 'վարորդ', staff: 'աշխատող', admin: 'ղեկավար' } as Record<string, string>)[r];

  // Նոր ֆիրմա. գործիքները բաց են միայն բանկային ստուգումից հետո
  if (firm.verified === false) {
    return (
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1 }}><Title sub={`${firm.name} · ղեկավար`}>Բարի գալուստ</Title></View>
          {/* ստուգված ճյուղ ունի՞ (տնօրենի կոդով, §63)՝ կարող է անցնել այնտեղ */}
          <BranchSwitcher />
        </View>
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
        <DHeader sub={firm.name} right={<BranchSwitcher />} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Գլխավոր" onPress={() => setTab('today')} hitSlop={12}>
            <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
          </Pressable>
          <View style={{ flex: 1, gap: 2, marginBottom: 12 }}>
            <Text style={styles.sub}>{`${firm.name} · ղեկավար`}</Text>
            <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }}>{({ lines: 'Գծեր', shops: 'Գնորդներ', people: 'Թիմ', firm: 'Ֆիրմա', today: '' } as Record<string, string>)[tab]}</Text>
          </View>
        </View>
      )}
      {tab === 'today' || tab === 'people' ? <JoinRequests firmId={me.firmId} /> : null}

      {error ? <Text style={{ color: colors.warnText, marginBottom: 8 }}>{error}</Text> : null}

      <RefreshScroll contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {tab === 'today' ? <InvitesCard /> : null}
        {/* §168. 👑 տնօրենի առաջին քայլերը (իրական տվյալից ✓) */}
        {tab === 'today' ? (
          <RoleStart who="boss" steps={[
            { label: '🏢 Լոգո և ֆիրմայի տվյալներ', done: !!firm.logoUrl, soft: true, onPress: () => setTab('firm') },
            { label: '🛒 Ավելացրեք ապրանքները', done: products.some((p) => p.firmId === me.firmId), onPress: () => router.push('/firm/products') },
            { label: '🛣 Գիծ և առաքման օրեր', done: firmLines.length > 0, onPress: () => setTab('lines') },
            { label: '💼 Հրավիրեք մենեջեր', done: managers.length > 0, onPress: () => setTab('people') },
            { label: '📦 Հրավիրեք պահեստ կամ վարորդ', done: staff.some((e) => e.role === 'staff' || e.role === 'driver'), soft: true, onPress: () => setTab('people') },
            { label: '🧾 Առաջին պատվերը', done: orders.some((o) => o.firmId === me.firmId), onPress: () => setTab('shops') },
          ]} />
        ) : null}
        {tab === 'today' ? <TourCard who="boss" groups={bossTour} /> : null}
        {/* Հիշեցում. պահեստի տեղը (վարորդի կմ և երթուղի) */}
        {tab === 'today' && firm.baseLat == null ? (
          <Pressable accessibilityRole="button" onPress={() => setTab('firm')} style={[thin(), { backgroundColor: colors.warmBg, borderColor: colors.warmBg }]}>
            <Text style={[styles.strong, { color: colors.warnText }]}>📍 Նշեք պահեստի տեղը</Text>
            <Text style={styles.body}>վարորդի կիլոմետրերը և երթուղին հաշվելու համար · «Ֆիրմա» ներդիր →</Text>
          </Pressable>
        ) : null}
        {tab === 'today' ? (
          (() => {
            const today = toISODate(new Date());
            const fo = orders.filter((o) => o.firmId === me.firmId);
            const todayOrders = fo.filter((o) => toISODate(new Date(o.createdAt)) === today);
            const pend = payments.filter((p) => p.firmId === me.firmId && !p.confirmed);
            const totalDebt = debts.filter((d) => d.firmId === me.firmId).reduce((a, d) => a + d.debt, 0);
            return (
              <>
                <MonthRing tone="ceoFirm" title="Ընկերության վաճառք" stats={month} goldLabel="Ոսկե մատակարար"
                  subject={{ kind: 'firm', id: me.firmId, fix: () => setTab('firm') }}
                  chips={[
                    { value: monthDistinct(fo, (o) => o.createdAt, (o) => o.shopId), label: 'գնորդ', onPress: () => setTab('shops') },
                    { value: managers.length, label: 'մենեջեր', onPress: () => router.push('/lists?kind=managers&scope=firm') },
                    { value: formatAmd(Math.max(0, totalDebt)), label: 'պարտք', warn: totalDebt > 0, onPress: () => router.push('/lists?kind=debts&scope=firm') },
                  ]}
                  onPress={() => router.push({ pathname: '/reports', params: { from: `${today.slice(0, 8)}01`, to: today } })}
                />
                <FocusCards items={fo.filter((o) => o.status === 'sent').slice(0, 5).map((o) => ({
                  key: o.id,
                  label: 'ՍՊԱՍՈՒՄ Է ՄԵՆԵՋԵՐԻՆ',
                  title: shops.find((x) => x.id === o.shopId)?.name ?? '',
                  sub: [employees.find((e) => e.id === o.managerId)?.name, `${o.items.length} ապրանք`].filter(Boolean).join(' · '),
                  primary: { label: '👁 Դիտել', onPress: () => router.push('/manager?tab=orders') },
                }))} />
                <Tiles items={[
                  { icon: '👥', title: 'Թիմ', sub: `${staff.length} մարդ`, onPress: () => setTab('people') },
                  { icon: '🛣', title: 'Գծեր', sub: `${firmLines.length} գիծ`, onPress: () => setTab('lines') },
                  { icon: '🏪', title: 'Գնորդներ', sub: 'տարածքներ, մենեջերներ', onPress: () => setTab('shops') },
                  { icon: '💳', title: 'Վճարումներ', sub: pend.length ? `${pend.length} սպասում է հաստատման` : totalDebt >= 0 ? `պարտք՝ ${formatAmd(totalDebt)}` : `կանխավճար՝ ${formatAmd(-totalDebt)}`, warn: pend.length > 0, onPress: () => router.push('/manager?tab=payments') },
                  { icon: '📦', title: 'Պահեստ', sub: 'մնացորդ, մուտք, գույքագրում', onPress: () => router.push('/firm/stock') },
                  // §158. «🏢 Ֆիրմա»-ի տեղում՝ Հետախույզ (Ֆիրման՝ ներքևի գոտում)
                  { icon: '🕵️', title: 'Հետախույզ օգնական', sub: 'նոր գնորդներ', onPress: () => router.push('/firm/shops?demand=1') },
                  { icon: '⭐', title: 'Առաջադրել', sub: 'լավագույն աշխատող կամ գնորդ', onPress: () => router.push('/firm/nominate') },
                ]} />
                <Text style={[head(), { marginTop: 6 }]}>Մենեջերներ</Text>
                {managers.map((m) => (
                  <View key={m.id} style={[thin(), { flexDirection: 'row', justifyContent: 'space-between' }]}>
                    <Text style={head()}>{m.name}</Text>
                    <Text style={styles.muted}>
                      սպասում՝ {fo.filter((o) => o.managerId === m.id && o.status === 'sent').length} · այսօր՝ {todayOrders.filter((o) => o.managerId === m.id).length}
                    </Text>
                  </View>
                ))}
                <Text style={[head(), { marginTop: 6 }]}>Վարորդներ</Text>
                {drivers.map((d) => (
                  <View key={d.driver_id} style={[thin(), { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
                    <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: d.checked_in ? colors.live : colors.borderStrong }} />
                    <Text style={[head(), { flex: 1 }]}>{d.name}</Text>
                    <Text style={styles.muted}>{d.checked_in ? 'գործի է' : 'դեռ ոչ'} · {d.open_orders} պատվեր</Text>
                  </View>
                ))}
                {pend.length ? <Text style={[head(), { marginTop: 6 }]}>Վճարումներ՝ սպասում են հաստատման</Text> : null}
                {/* Ղեկավարը հաստատում է միայն եթե ինքն իրեն նշել է «հաստատում է վճարումներ» (Աշխատողներ ներդիր) */}
                {pend.map((p) => <PaymentCard key={p.id} payment={p} me={me} />)}
              </>
            );
          })()
        ) : null}

        {tab === 'people' ? <HelpBox id="team" /> : null}
        {tab === 'people' ? (
          <>
            {/* §192. վերևում՝ գործիքներ, հետո՝ թիմը, ներքևում՝ նոր աշխատող և բաժիններ */}
            <View style={{ gap: 8 }}>
              <Button kind="dark" label="🔐 Թույլտվություններ (ում ինչ կարելի է)" onPress={() => router.push('/firm/permissions')} />
              <Button kind="outline" label="🔍 Գտնել վարորդ հավելվածում" onPress={() => router.push('/firm/drivers')} />
            </View>
            <Text style={[cap(), { marginTop: 6, marginLeft: 4 }]}>ԹԻՄԸ · {staff.length + 1}</Text>
            {[me, ...staff].map((e) => (
              <View key={e.id} style={[thin(), { gap: 6 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Text style={[head(), { flex: 1 }]}>{e.name}{e.id === me.id ? ' (դուք)' : ''}</Text>
                  <Text style={styles.muted}>{roleName(e.role, e.department)}</Text>
                </View>
                {badges[e.id] ? <RewardBadge star={badges[e.id]} /> : null}
                {e.role === 'manager' ? <MergedWork employeeId={e.id} /> : null}
                {e.id !== me.id && e.role !== 'admin' ? (
                  <ArchiveButton kind="employee" refId={e.id} title={`🗄 Հեռացնել՝ ${e.name}`}>
                    <Text style={{ color: colors.warnText }}>🗄 Հեռացնել թիմից</Text>
                  </ArchiveButton>
                ) : null}
                {/* §179. ղեկավարությունը՝ մենեջերին կամ ներքին աշխատողին, ինքը՝ արխիվ */}
                {(e.role === 'manager' || e.role === 'staff') && e.hasAccount && !e.pending ? (
                  <Pressable accessibilityRole="button" hitSlop={6}
                    onPress={() => confirm(`Փոխանցե՞լ ղեկավարությունը՝ ${e.name}։ Դուք կանցնեք արխիվ և կկորցնեք ղեկավարի իրավունքները։`, async () => {
                      const { error } = await supabase.rpc('firm_transfer_admin', { p_employee: e.id });
                      if (error) return say(error.message);
                      await reload();
                      router.replace('/');
                    })}>
                    <Text style={{ color: colors.primaryText, fontWeight: '700' }}>👑 Փոխանցել ղեկավարությունը</Text>
                  </Pressable>
                ) : null}

              </View>
            ))}
            <Card style={{ ...thin(), gap: 10 }}>
              <Text style={head()}>Նոր աշխատող (կոդով)</Text>
              <Field label="Անուն" value={inv.name} onChangeText={(v) => setInv({ ...inv, name: v })} />
              <Chips
                options={[{ value: 'manager', label: 'Մենեջեր' }, { value: 'staff', label: 'Ներքին աշխատող' }, { value: 'driver', label: 'Առաքում' }]}
                value={inv.role}
                onChange={(v) => setInv({ ...inv, role: v as typeof inv.role, department: '' })}
              />
              {inv.role === 'driver' ? (
                // SPEC §70. առաքման խումբ՝ նույն կերպ, տարբերությունը՝ պաշտոնը
                <Chips options={[{ value: '', label: '🚗 Վարորդ' }, { value: 'Առաքիչ', label: '🚶 Առաքիչ' }, { value: 'Բանվոր', label: '💪 Բանվոր' }]} value={inv.department} onChange={(v) => setInv({ ...inv, department: v })} />
              ) : null}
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
              <InviteHint />
              <ExcelImport name="Աշխատողներ" cols={STAFF_COLS} hint="Շատ աշխատող՝ ցանկով. ամեն մեկի կոդը կներբեռնվի Excel-ով (ուղարկեք նրանց)"
                template={[['Արամ Պետրոսյան', 'վարորդ', '', '+37491000000'], ['Անի Սարգսյան', 'աշխատող', 'Պահեստ', ''], ['Գոռ Հակոբյան', 'մենեջեր', '', '']]}
                check={(r) => (ROLE_OF[r.role.toLowerCase()] ? null : `«${r.role}»՝ պաշտոնը գրեք՝ մենեջեր, աշխատող, վարորդ, առաքիչ կամ բանվոր`)}
                onRow={async (r) => {
                  const [role, dep] = ROLE_OF[r.role.toLowerCase()];
                  const res = await inviteEmployee(r.name, role, dep || r.department, r.phone);
                  if (res.code) codes.current.push([r.name, r.phone, res.code, inviteLink(res.code)]);
                  return res.error ?? null;
                }}
                onDone={async () => {
                  // կոդերը՝ նաև սխալի դեպքում (արդեն հրավիրվածները չկորչեն)
                  if (codes.current.length) await exportCsv('Հրավերներ', [['Անուն', 'Հեռախոս', 'Կոդ', 'Հղում'], ...codes.current]);
                  codes.current = [];
                }} />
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
          </>
        ) : null}

        {tab === 'firm' ? <HelpBox id="firm" /> : null}
        {tab === 'firm' ? <RowCard title="📣 Գովազդ" sub="Live շուկա, Առաջարկվող, որոնում, ծանուցում" onPress={() => router.push('/firm/ads')} /> : null}
        {tab === 'firm' ? (
          <Card style={{ ...thin(), gap: 12 }}>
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
            {/* Գնորդները սա տեսնում են «Բոլոր մատակարարները» էջում */}
            <FirmProfile firm={firm} />
            <WarehouseLocation firm={firm} />
          </Card>
        ) : null}


        {tab === 'lines' ? <HelpBox id="lines" /> : null}
        {tab === 'lines' ? (
          <>
            <LinesExplainer />
            <LinesEditor lines={firmLines} firmId={me.firmId} canCreate shopIds={firmLinks.map((l) => l.shopId)} />
          </>
        ) : null}

        {tab === 'shops' ? <HelpBox id="territories" /> : null}
        {tab === 'shops' ? <Territories firmId={me.firmId} /> : null}
        {tab === 'shops'
          ? // Գնորդները՝ ըստ թաղամասերի. սեղմելով՝ գնորդի քարտ (ամփոփում, պայմաններ, պատվերներ)
            [...new Set(firmLinks.map((l) => shops.find((x) => x.id === l.shopId)?.district || 'Առանց թաղամասի'))].sort().map((dist) => {
              const inDist = firmLinks.filter((l) => (shops.find((x) => x.id === l.shopId)?.district || 'Առանց թաղամասի') === dist);
              return (
                <View key={dist} style={{ gap: 6 }}>
                  <Text style={[cap(), { marginTop: 6, marginLeft: 4 }]}>
                    {dist} · {inDist.length} գնորդ
                  </Text>
                  {inDist.map((l) => {
                    const shop = shops.find((x) => x.id === l.shopId);
                    const debt = debts.find((d) => d.shopId === l.shopId && d.firmId === l.firmId)?.debt ?? 0;
                    return (
                      <Pressable
                        key={l.shopId}
                        accessibilityRole="button"
                        onPress={() => router.push(`/firm/shop/${l.shopId}`)}
                        style={[thin(), { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }]}>
                        <View style={{ flex: 1 }}>
                          <Text style={head()}>{shop?.name}</Text>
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
      </RefreshScroll>
    </Screen>
  );
}
