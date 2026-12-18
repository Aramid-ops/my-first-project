// 🏢 Իմ բիզնեսը (SPEC §46, §76). տնօրեն + կետեր + պահեստ, ճյուղի աշխատողներ, հաշվետար/պահեստապետ, հայտեր, ամփոփում
// Կետի տերը դառնում է տնօրեն «👑 Դառնալ տնօրեն»-ով։ Հաշվետարի/պահեստապետի համար՝ գլխավոր էջ։
import { t } from '@/lib/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Share, Text, TextInput, View } from 'react-native';

import { monthDistinct, useMonthStats } from '@/components/d-home';
import { MonthRing } from '@/components/hero-card';
import { RefreshScroll } from '@/components/refresh-scroll';
import { InvitesCard } from '@/components/invites-card';
import { DataSheet } from '@/components/my-data';
import { ThemeSwitch } from '@/components/theme-switch';
import { PLACE_KEY } from '@/lib/data';
import { inviteText } from '@/lib/links';
import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { RowCard } from '@/components/home-kit';
import { ArchiveButton } from '@/components/archive-kit';
import { DangerZone } from '@/components/danger-zone';
import { DirectorInvite } from '@/components/director-invite';
import { StaffPerms } from '@/components/staff-perms';
import { supabase } from '@/lib/supabase';
import { WH_CATS, whCatsLabel } from '@/lib/warehouse';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, confirm, Field, Screen, styles } from '@/lib/ui';
import { head, StatRow, thin, big } from '@/components/thin';

type Place = { id: string; name: string; code: string | null; address: string | null; warehouse: boolean; member: boolean; categories: string[]; open: boolean };
type Staff = { id: string; role: 'accountant' | 'storekeeper' | 'worker'; place_id: string | null; name: string | null; user_id: string | null; code: string | null; expires: string | null; person_code: string | null; invited?: boolean; declined?: boolean; perms?: string[] };
type Biz = { id: string; name: string; role: 'owner' | 'accountant' | 'storekeeper' | 'member'; my_perms?: string[] | null; places: Place[]; staff: Staff[]; requests: { id: string; shop: string; code: string }[] };

const roleName = { owner: '👑 Տնօրեն', accountant: '🧮 Հաշվետար', storekeeper: '🗝 Գլխավոր պահեստապետ', member: '🏪 Ճյուղ' };
const inviteRole = { accountant: 'հաշվետար', storekeeper: 'գլխավոր պահեստապետ', worker: 'աշխատող' };

export default function Business() {
  const { session, shops, orders, debts, reload, sync, signOut } = useStore();
  const month = useMonthStats();
  const [list, setList] = useState<Biz[] | null>(null);
  const [incoming, setIncoming] = useState<{ id: string; business: string; shop: string }[]>([]);
  const [add, setAdd] = useState<null | 'new' | 'code' | 'wh'>(null);
  const [form, setForm] = useState({ name: '', address: '', code: '' });
  const [cats, setCats] = useState<string[]>([]);
  // պահեստի կատեգորիաների խմբագրում (տնօրեն)
  const [editCats, setEditCats] = useState<{ id: string; cats: string[] } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const load = useCallback(async () => {
    const [{ data }, { data: r }] = await Promise.all([supabase.rpc('my_businesses'), supabase.rpc('my_business_requests')]);
    setList((data ?? []) as Biz[]);
    setIncoming((r ?? []) as typeof incoming);
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);
  const run = async (p: PromiseLike<{ error: { message: string } | null; data?: unknown }>, ok?: string) => {
    const { error } = await p;
    setMsg(error ? { ok: false, text: error.message } : ok ? { ok: true, text: ok } : null);
    if (!error) { setAdd(null); setForm({ name: '', address: '', code: '' }); setCats([]); setEditCats(null); load(); sync(); }
    return !error;
  };
  const shopId = session?.kind === 'shop' ? session.shopId : undefined;
  const open = async (id: string) => {
    await AsyncStorage.setItem(PLACE_KEY, id);
    await reload();
    router.replace('/');
  };
  const invite = async (b: Biz, role: Staff['role'], place?: string) => {
    const { data, error } = await supabase.rpc('business_invite', { p_business: b.id, p_role: role, p_place: place ?? null });
    if (error) return setMsg({ ok: false, text: error.message });
    await share(String(data), role);
    load();
  };
  // 📨 ուղղակի հրավեր P- կոդով (SPEC §98)
  const invitePerson = async (b: Biz, role: Staff['role'], code: string, place?: string) => {
    const { error } = await supabase.rpc('business_invite_person', { p_business: b.id, p_role: role, p_place: place ?? null, p_code: code });
    setMsg(error ? { ok: false, text: `✕ ${error.message}` } : { ok: true, text: t('📨 Հրավերն ուղարկված է՝ {a}', { a: code.toUpperCase() }) });
    if (!error) load();
    return !error;
  };
  const share = async (code: string, role: Staff['role']) => {
    const text = inviteText(t('Հրավեր՝ {r}', { r: t(inviteRole[role]) }), code);
    try { await Share.share({ message: text }); } catch { await Clipboard.setStringAsync(code); setMsg({ ok: true, text: t('Կոդը պատճենվեց՝ {code}', { code }) }); }
  };
  const bizSession = session?.kind === 'biz';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {!bizSession ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
            <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
          </Pressable>
        ) : null}
        <View style={{ flex: 1, gap: 2, marginBottom: 12 }}>
          <Text style={styles.sub}>{t('Կետեր, պահեստ, հաշվետար')}</Text>
          <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }}>{t('Իմ բիզնեսը')}</Text>
        </View>
      </View>
      <RefreshScroll onRefresh={load} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        {/* §194. տնօրենի «Իմ տվյալները»՝ բիզնեսի անուն, մուտք, գաղտնաբառ */}
        {bizSession && list?.[0] ? (
          <DataSheet title={t("Իմ տվյալները")} name={list[0].name} login line={t('{a} կետ/պահեստ', { a: list[0].places.length })}
            rows={[[t('Բիզնես'), list[0].name], [t('Դեր'), t(roleName[list[0].role])]]} />
        ) : null}
        <InvitesCard />
        {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}

        {incoming.map((r) => (
          <Card key={r.id} style={{ gap: 10, borderColor: colors.dark }}>
            <Text style={head()}>{t('«{a}»-ը ուզում է միացնել «{b}»-ը իր բիզնեսին', { a: r.business, b: r.shop })}</Text>
            <Text style={styles.muted}>{t('Միանալուց հետո տնօրենը և հաշվետարը կտեսնեն կետի մուտքերը, թափոնը և գույքագրումները')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="outline" label={t("✕ Մերժել")} onPress={() => run(supabase.rpc('answer_business_request', { p_id: r.id, p_accept: false }))} style={{ flex: 1 }} />
              <Button label={t("✓ Ընդունել")} onPress={() => run(supabase.rpc('answer_business_request', { p_id: r.id, p_accept: true }), t('Կետը միացավ ✓'))} style={{ flex: 1 }} />
            </View>
          </Card>
        ))}

        {list && !list.length && shopId ? (
          <Card style={{ ...thin(), gap: 10 }}>
            <Text style={head()}>{t('Դարձեք տնօրեն')}</Text>
            <Text style={styles.body}>{t('• բացեք մի քանի կետ (ճյուղ) և պահեստ\n• ամեն ճյուղին նշանակեք աշխատող կամ ամեն ինչ արեք ինքներդ\n• մեկ էջում տեսեք՝ ով, ինչ և որտեղից է պատվիրում\n• մուտքեր, թափոն, վերադարձ, գույքագրում, հաշվետար')}</Text>
            <Button kind="dark" label={t("👑 Դառնալ տնօրեն")} onPress={() => run(supabase.rpc('business_enable', { p_shop: shopId }), t('Դուք տնօրեն եք ✓'))} />
          </Card>
        ) : null}
        {list && !list.length && !shopId ? <Text style={styles.muted}>{t('Դեռ բիզնես չկա։ Եթե ձեզ հրավիրել են, գրեք կոդը «Ես» էջի «🔑 Կոդ»-ում։')}</Text> : null}

        {(list ?? []).map((b) => {
          const owner = b.role === 'owner';
          // §82. գլխավոր պահեստապետը պահեստներում՝ ինչպես տնօրենը
          const whBoss = owner || b.role === 'storekeeper';
          const whs = b.places.filter((p) => p.warehouse);
          const shopCount = b.places.filter((p) => !p.warehouse).length;
          return (
            <View key={b.id} style={{ gap: 12 }}>
              <Text style={{ fontSize: 20, fontWeight: '300', color: colors.text }}>{b.name} <Text style={styles.muted}>· {t(roleName[b.role])}</Text></Text>
              {/* §192. թվերի տող */}
              <StatRow side="shop" items={[
                { label: t('կետ'), value: String(shopCount) },
                { label: t('պահեստ'), value: String(whs.length) },
                { label: t('աշխատող'), value: String(b.staff.filter((x) => x.user_id).length), color: colors.primaryText },
              ]} />
              {owner || b.my_perms?.includes('reports') ? (() => {
                // §125. 👑 բիզնեսի տնօրեն՝ մուգ զմրուխտ քարտ, բոլոր ճյուղերի գնումները
                const ids = b.places.filter((p) => !p.warehouse).map((p) => p.id);
                const debt = debts.filter((d) => ids.includes(d.shopId)).reduce((a, d) => a + Math.max(0, d.debt), 0);
                return (
                  <MonthRing tone="ceoShop" title={t("Բոլոր ճյուղերի գնումներ")} stats={month} goldLabel={t("Ոսկե գնորդ")}
                    subject={{ kind: 'shop', id: ids[0], fix: () => router.push('/shop/profile') }}
                    chips={[
                      { value: shopCount, label: t('ճյուղ'), onPress: () => router.push('/business-overview') },
                      { value: monthDistinct(orders.filter((o) => ids.includes(o.shopId)), (o) => o.createdAt, (o) => o.firmId), label: t('մատակարար'), onPress: () => router.push(`/lists?kind=suppliers&scope=biz&ids=${ids.join(',')}`) },
                      { value: formatAmd(debt), label: t('պարտք'), warn: debt > 0, onPress: () => router.push(`/lists?kind=debts&scope=biz&ids=${ids.join(',')}`) },
                    ]}
                    onPress={() => router.push('/business-overview')}
                  />
                );
              })() : null}
              {b.role !== 'member' && whs.length ? (
                <Button kind="dark" label={t("🗝 Բոլոր պահեստները՝ պատվերներ, մնացորդ, տեղափոխում")} onPress={() => router.push({ pathname: '/warehouses', params: { b: b.id } })} />
              ) : null}
              {b.role !== 'member' ? (
                <Button kind="outline" label={t("📊 Ամփոփում՝ ով, ինչ, որտեղից")} onPress={() => router.push({ pathname: '/business-overview', params: { b: b.id } })} />
              ) : null}
              {b.places.map((p) => (
                <Card key={p.id} style={{ gap: 8, borderColor: p.id === shopId ? colors.primary : colors.border }}>
                  <Text style={big()}>{p.warehouse ? '📦' : '🏪'} {p.name} <Text style={styles.muted}>· {p.code}</Text></Text>
                  {p.address ? <Text style={styles.muted}>{p.address}</Text> : null}
                  {p.warehouse ? (
                    editCats?.id === p.id ? (
                      <>
                        <CatPicker value={editCats.cats} onChange={(c) => setEditCats({ id: p.id, cats: c })} />
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <Button kind="outline" label={t("Չեղարկել")} onPress={() => setEditCats(null)} style={{ flex: 1 }} />
                          <Button label={t("✓ Պահել")} onPress={() => run(supabase.rpc('set_warehouse_categories', { p_place: p.id, p_categories: editCats.cats }), t('Պահված է ✓'))} style={{ flex: 1 }} />
                        </View>
                      </>
                    ) : (
                      <Pressable accessibilityRole="button" disabled={!whBoss} onPress={() => setEditCats({ id: p.id, cats: p.categories ?? [] })}>
                        <Text style={styles.body}>{whCatsLabel(p.categories) || t('📦 Ընդհանուր')}{whBoss ? <Text style={{ color: colors.primaryText }}>  ✎</Text> : null}</Text>
                      </Pressable>
                    )
                  ) : null}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button kind="outline" label={p.warehouse ? t('📦 Պահեստ') : t('📒 Մուտքեր, թափոն')} onPress={() => router.push(`/place/${p.id}`)} style={{ flex: 1 }} />
                    {/* պահեստի համար պատվերը՝ «Մատակարարներ» էջից («Ում համար»), SPEC §49 */}
                    {p.member && p.id !== shopId && !p.warehouse ? <Button label={t("Բացել →")} onPress={() => open(p.id)} style={{ flex: 1 }} /> : null}
                    {p.id === shopId ? <Text style={[styles.muted, { alignSelf: 'center', color: colors.primaryText }]}>{t('✓ Հիմա բաց է')}</Text> : null}
                  </View>
                  {p.warehouse && whBoss ? (
                    <Chips options={[{ value: 'closed', label: t('🔒 Մուտքը՝ պահեստապետը') }, { value: 'open', label: t('🔓 Մուտքը՝ աշխատողները') }]} value={p.open ? 'open' : 'closed'}
                      onChange={(v) => run(supabase.rpc('set_warehouse_open', { p_place: p.id, p_open: v === 'open' }), v === 'open' ? t('🔓 Պահեստի աշխատողներն իրենք են անում մուտք, թափոն, շարժ') : t('🔒 Մուտքը, թափոնը, շարժը՝ գլխավոր պահեստապետը'))} />
                  ) : null}
                  {owner || (p.warehouse && whBoss) ? (
                    <Workers staff={b.staff.filter((x) => x.role === 'worker' && x.place_id === p.id)} onInvite={() => invite(b, 'worker', p.id)} onShare={(c) => share(c, 'worker')}
                      onPerson={(c) => invitePerson(b, 'worker', c, p.id)} />
                  ) : null}
                  {owner && (p.warehouse || shopCount > 1) ? <ArchiveButton kind={p.warehouse ? 'warehouse' : 'shop'} refId={p.id} title={t('🗄 Արխիվացնել՝ {a}', { a: p.name })} /> : null}
                </Card>
              ))}
              {b.requests.map((r) => (
                <Text key={r.id} style={styles.muted}>{t('⏳ {a} ({b})՝ սպասում է կետի հաստատմանը', { a: r.shop, b: r.code })}</Text>
              ))}

              {owner ? (
                <Card style={{ ...thin(), gap: 10 }}>
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button kind={add === 'new' || add === 'code' ? 'dark' : 'outline'} label={t("+ Ավելացնել կետ")} onPress={() => { setAdd(add === 'new' || add === 'code' ? null : 'new'); setMsg(null); }} style={{ flex: 1 }} />
                    <Button kind={add === 'wh' ? 'dark' : 'outline'} label={t("+ Պահեստ")} onPress={() => { setAdd(add === 'wh' ? null : 'wh'); setMsg(null); }} style={{ flex: 1 }} />
                  </View>
                  {add === 'new' || add === 'code' ? (
                    <Chips options={[{ value: 'new', label: t('Նոր կետ') }, { value: 'code', label: t('Միացնել եղածը (կոդով)') }]} value={add} onChange={(v) => setAdd(v)} />
                  ) : null}
                  {add === 'new' || add === 'wh' ? (
                    <>
                      <Field label={add === 'wh' ? t('Պահեստի անուն') : t('Կետի անուն')} placeholder={add === 'wh' ? t('Պահեստ {a}', { a: whs.length + 1 }) : undefined} value={form.name} onChangeText={(v) => setForm({ ...form, name: v })} />
                      {add === 'wh' ? (
                        <>
                          <Text style={styles.muted}>{t('Ինչ է պահվում այստեղ (մի քանիսը կարելի է). մատակարարի պատվերը կառաջարկվի ճիշտ պահեստին')}</Text>
                          <CatPicker value={cats} onChange={setCats} />
                        </>
                      ) : null}
                      <Field label={t("Հասցե")} value={form.address} onChangeText={(v) => setForm({ ...form, address: v })} autoComplete="off" />
                      <Button label={t("Ավելացնել")} disabled={!form.name.trim()}
                        onPress={() => run(supabase.rpc('business_add_place', { p_business: b.id, p_name: form.name, p_address: form.address, p_warehouse: add === 'wh', p_categories: add === 'wh' ? cats : [] }), t('Ավելացվեց ✓'))} />
                    </>
                  ) : null}
                  {add === 'code' ? (
                    <>
                      <Field label={t("Կետի կոդը (S-…)")} value={form.code} onChangeText={(v) => setForm({ ...form, code: v.toUpperCase() })} />
                      <Button label={t("Ուղարկել հայտ")} disabled={!form.code.trim()}
                        onPress={async () => {
                          const { data, error } = await supabase.rpc('business_join_shop', { p_business: b.id, p_code: form.code });
                          if (error) return setMsg({ ok: false, text: error.message });
                          setMsg({ ok: true, text: data === 'joined' ? t('Միացավ ✓') : t('Հայտն ուղարկված է. կետը պետք է հաստատի') });
                          setAdd(null); setForm({ name: '', address: '', code: '' }); load(); sync();
                        }} />
                    </>
                  ) : null}
                </Card>
              ) : null}

              {(['accountant', 'storekeeper'] as const).filter((r) => (owner || b.role === 'accountant') && (r === 'accountant' || whs.length)).map((role) => {
                const assigned = b.staff.filter((x) => x.role === role && x.user_id);
                const pending = b.staff.find((x) => x.role === role && !x.user_id && x.code);
                return (
                  <Card key={role} style={{ gap: 8 }}>
                    <Text style={head()}>{role === 'accountant' ? t('🧮 Հաշվետար') : t('🗝 Գլխավոր պահեստապետ')}</Text>
                    {role === 'storekeeper' ? <Text style={styles.muted}>{t('Տեսնում է բոլոր պահեստների պատվերները. ամեն պահեստ ունի իր աշխատողը (պահեստի քարտում)')}</Text> : null}
                    {assigned.map((x) => (
                      <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={[styles.body, { flex: 1 }]}><Text style={{ color: colors.primaryText, fontWeight: '400' }}>✓</Text> 👤 {x.name ?? x.person_code}{x.person_code ? <Text style={styles.muted}> · {x.person_code}</Text> : null}</Text>
                        {owner ? (
                          <ArchiveButton kind="staff" refId={x.id} title={t('🗄 Հեռացնել՝ {a}', { a: x.name ?? x.person_code ?? '' })}>
                            <Text style={{ color: colors.warnText }}>{t('🗄 Հեռացնել')}</Text>
                          </ArchiveButton>
                        ) : null}
                      </View>
                    ))}
                    {!assigned.length ? <Text style={styles.muted}>{t('👤 Ինքս եմ անում{a}', { a: role === 'accountant' ? t(' (գույքագրումը փակում է տնօրենը)') : '' })}</Text> : null}
                    <InviteStatus staff={b.staff.filter((x) => x.role === role)} />
                    {owner && pending?.code ? (
                      <Pressable accessibilityRole="button" onPress={() => share(pending.code!, role)}
                        style={{ padding: 10, borderRadius: radius.md, backgroundColor: colors.warmBg }}>
                        <Text style={styles.body}>{t('🔗 Հրավերի կոդ՝')} <Text style={styles.strong}>{pending.code}</Text> {t('· 📤 Ուղարկել')}</Text>
                        <Text style={styles.muted}>{t('Գործում է 48 ժամ, մեկ անգամ')}</Text>
                      </Pressable>
                    ) : null}
                    {owner ? (
                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <Button kind="outline" label={t("🔗 Հրավիրել")} onPress={() => invite(b, role)} style={{ flex: 1 }} />
                        <Button kind="outline" label={t("💼 Գտնել")} onPress={() => router.push('/work')} style={{ flex: 1 }} />
                      </View>
                    ) : null}
                    {owner ? <PersonInvite onSend={(c) => invitePerson(b, role, c)} /> : null}
                  </Card>
                );
              })}

              {owner ? <StaffPerms staff={b.staff.filter((x) => x.user_id).map((x) => ({ ...x, place: b.places.find((p) => p.id === x.place_id)?.name }))} onSaved={load} /> : null}
              {owner ? <DirectorInvite businessId={b.id} /> : null}
              {/* §179. 👑 տնօրենությունը՝ իր աշխատողին, ինքը՝ արխիվ */}
              {owner && b.staff.some((x) => x.user_id) ? (
                <Card style={{ ...thin(), gap: 8 }}>
                  <Text style={head()}>{t('Փոխանցել տնօրենությունը')}</Text>
                  <Text style={styles.muted}>{t('Ընտրվածը կդառնա տնօրեն, դուք՝ արխիվ (նա կորոշի՝ վերականգնել, թե ոչ)')}</Text>
                  {b.staff.filter((x) => x.user_id).map((x) => (
                    <Button key={x.id} kind="outline" label={`👑 ${x.name ?? x.person_code ?? ''} · ${t(inviteRole[x.role])}`}
                      onPress={() => confirm(t('Փոխանցե՞լ տնօրենությունը՝ {a}։ Դուք կկորցնեք տնօրենի իրավունքները։', { a: x.name ?? '' }),
                        () => run(supabase.rpc('business_transfer_owner', { p_staff: x.id }), t('👑 Տնօրենությունը փոխանցվեց')))} />
                  ))}
                </Card>
              ) : null}
            </View>
          );
        })}

        {bizSession ? (
          <>
            <Card style={{ ...thin(), gap: 10 }}>
              <ThemeSwitch />
            </Card>
            <View style={{ marginTop: 12 }}><RowCard title={t("📒 Մատյան")} sub={t("ով ինչ արեց և երբ")} onPress={() => router.push('/log')} /><View style={{ height: 8 }} /><RowCard title={t("🗄 Արխիվ")} sub={t("թաքցվածը՝ վերականգնել կամ ջնջել")} onPress={() => router.push('/archive')} /></View>
        <DangerZone />
        <Button kind="outline" label={t("Դուրս գալ")} onPress={() => { signOut(); router.replace('/'); }} />
          </>
        ) : null}
        {shops.length === 0 && !list ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
      </RefreshScroll>
    </Screen>
  );
}

/** 👥 Ճյուղի աշխատողներ (SPEC §76). աշխատում են միայն այս ճյուղում */
/** ⏳ սպասում է / ✕ մերժեց՝ P- կոդով հրավիրվածները (✓ միացածները՝ ցանկում) */
function InviteStatus({ staff }: { staff: Staff[] }) {
  return (
    <>
      {staff.filter((x) => !x.user_id && x.invited).map((x) => (
        <Text key={x.id} style={{ color: x.declined ? colors.danger : colors.warnText, fontWeight: '400' }}>
          {x.declined ? t('✕ Մերժեց') : t('⏳ Սպասում է պատասխանի')}՝ {x.person_code}
        </Text>
      ))}
    </>
  );
}

/** 📨 Հրավիրել P- կոդով՝ մարդը ստանում է «📨 Հրավերներ» քարտ և push */
function PersonInvite({ onSend }: { onSend: (code: string) => Promise<boolean> }) {
  const [code, setCode] = useState('');
  const ok = /^P-\d{3,}$/i.test(code.trim());
  return (
    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
      <TextInput accessibilityLabel={t("Մարդու կոդը (P-…)")} value={code} onChangeText={setCode} placeholder={t("P-… (մարդու կոդը)")} autoCapitalize="characters" autoCorrect={false}
        placeholderTextColor={colors.textMuted}
        style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text }} />
      <Button kind="outline" label={t("📨 Հրավիրել")} disabled={!ok} onPress={async () => { if (await onSend(code.trim())) setCode(''); }} />
    </View>
  );
}

function Workers({ staff, onInvite, onShare, onPerson }: { staff: Staff[]; onInvite: () => void; onShare: (code: string) => void; onPerson: (code: string) => Promise<boolean> }) {
  const assigned = staff.filter((x) => x.user_id);
  const pending = staff.find((x) => !x.user_id && x.code);
  return (
    <View style={{ gap: 6, paddingTop: 4, borderTopWidth: 1, borderColor: colors.border }}>
      <Text style={styles.muted}>{t('👥 Աշխատողներ{a}', { a: assigned.length ? '' : t('՝ ինքս եմ անում') })}</Text>
      {assigned.map((x) => (
        <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={[styles.body, { flex: 1 }]}><Text style={{ color: colors.primaryText, fontWeight: '400' }}>✓</Text> 👤 {x.name ?? x.person_code}{x.person_code ? <Text style={styles.muted}> · {x.person_code}</Text> : null}</Text>
          <ArchiveButton kind="staff" refId={x.id} title={t('🗄 Հեռացնել՝ {a}', { a: x.name ?? x.person_code ?? '' })}>
            <Text style={{ color: colors.warnText }}>{t('🗄 Հեռացնել')}</Text>
          </ArchiveButton>
        </View>
      ))}
      {pending ? (
        <Pressable accessibilityRole="button" onPress={() => onShare(pending.code!)} style={{ padding: 10, borderRadius: radius.md, backgroundColor: colors.warmBg }}>
          <Text style={styles.body}>{t('🔗 Հրավերի կոդ՝')} <Text style={styles.strong}>{pending.code}</Text> {t('· 📤 Ուղարկել')}</Text>
          <Text style={styles.muted}>{t('Գործում է 48 ժամ, մեկ անգամ. մարդը գրում է «🔑 Կոդ»-ում')}</Text>
        </Pressable>
      ) : null}
      <InviteStatus staff={staff} />
      <Button kind="outline" label={t("🔗 Հրավիրել աշխատող")} onPress={onInvite} />
      <PersonInvite onSend={onPerson} />
    </View>
  );
}

function CatPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {WH_CATS.map((c) => {
        const on = value.includes(c.key);
        return (
          <Pressable key={c.key} accessibilityRole="checkbox" accessibilityState={{ checked: on }} onPress={() => onChange(on ? value.filter((x) => x !== c.key) : [...value, c.key])}
            style={{ paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.warmBg : colors.card }}>
            <Text style={{ color: colors.text, fontWeight: on ? '700' : '400' }}>{c.emoji} {c.key}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
