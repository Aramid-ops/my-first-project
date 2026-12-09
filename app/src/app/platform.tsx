// 🛡 Հարթակի ադմին («Մատակարար»-ի թիմ, SPEC §45, §90). համակարգչում՝ ձախ մենյու և աղյուսակներ.
// ընդհանուր առևտուր, բոլոր մարդիկ, ֆիրմաներ, խանութներ, պատվերներ, մատյան + հերթեր (վարորդներ, ֆիրմաների հայտեր, ❤, միավորներ)
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, useWindowDimensions, View } from 'react-native';

import { AdminCategories } from '@/components/admin-categories';
import { AdminFirms, AdminLog, AdminOrders, AdminOverview, AdminShops, AdminUsers } from '@/components/admin-console';
import { AdminHealth, AdminPeople, AdminSettings } from '@/components/admin-scores';
import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Chips, CopyRow, Screen, styles, Title } from '@/lib/ui';

type Ver = { user_id: string; name: string; phone: string | null; license_categories: string[]; front: string; back: string; selfie: string; document_type: string; urls?: string[] };
type Claim = { id: string; firm_name: string; data: Record<string, string>; email: string; code: string; paid_at: string | null };
type Topup = { id: string; firm_id: string; firm_name: string; firm_code: string | null; tax_id: string | null; amount: number; created_at: string };
type Tab = 'overview' | 'users' | 'firmList' | 'shops' | 'orders' | 'log' | 'drivers' | 'firms' | 'heart' | 'people' | 'settings' | 'categories';
type Activation = { firm_id: string; firm_name: string; tax_id: string; code: string; paid_at: string | null; email: string };

export default function Platform() {
  const { signOut } = useStore();
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  const wide = useWindowDimensions().width >= 900;
  const [heartN, setHeartN] = useState(0);
  const [vers, setVers] = useState<Ver[]>([]);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [acts, setActs] = useState<Activation[]>([]);
  const [tops, setTops] = useState<Topup[]>([]);
  const [topBusy, setTopBusy] = useState<string | null>(null);
  const [topErr, setTopErr] = useState<string | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const { data: me } = await supabase.from('platform_admins').select('user_id').maybeSingle();
    setAllowed(!!me);
    if (!me) return;
    const [{ data: v }, { data: c }, { data: a }, { data: h }] = await Promise.all([supabase.rpc('pending_verifications'), supabase.rpc('pending_claims'), supabase.rpc('pending_firm_activations'), supabase.rpc('admin_health_queue')]);
    supabase.rpc('pending_ad_topups').then(({ data: t }) => setTops((t ?? []) as Topup[]));
    if (h) setHeartN((h.certs?.length ?? 0) + (h.complaints?.length ?? 0));
    setActs((a ?? []) as Activation[]);
    const withUrls = await Promise.all(
      ((v ?? []) as Ver[]).map(async (x) => {
        const { data } = await supabase.storage.from('kyc').createSignedUrls([x.front, x.back, x.selfie], 600);
        return { ...x, urls: (data ?? []).map((d) => d.signedUrl ?? "").filter(Boolean) };
      }),
    );
    setVers(withUrls);
    setClaims((c ?? []) as Claim[]);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const decideTop = async (id: string, approve: boolean) => {
    setTopBusy(id);
    const { error } = await supabase.rpc('decide_ad_topup', { p_id: id, p_approve: approve });
    setTopErr(error?.message ?? null);
    setTopBusy(null);
    load();
  };

  if (allowed === false) return <Redirect href="/" />;

  const nav: { value: Tab; label: string; hint?: string }[] = [
    { value: 'overview', label: '📊 Ընդհանուր' },
    { value: 'users', label: '👥 Մարդիկ' },
    { value: 'firmList', label: '🏭 Ֆիրմաներ' },
    { value: 'shops', label: '🏪 Խանութներ' },
    { value: 'orders', label: '📦 Պատվերներ' },
    { value: 'log', label: '📜 Մատյան' },
    { value: 'drivers', label: '🪪 Վարորդների ստուգում', hint: `${vers.length}` },
    { value: 'firms', label: '🏦 Ֆիրմաների հայտեր', hint: `${claims.length + acts.length + tops.length}` },
    { value: 'heart', label: '❤️ Թղթեր, բողոքներ', hint: `${heartN}` },
    { value: 'people', label: '⭐ Միավորներ, վահան' },
    { value: 'settings', label: '⚙️ Կարգավորումներ' },
    { value: 'categories', label: '🏷 Կատեգորիաներ' },
  ];
  const current = nav.find((n) => n.value === tab)!;

  return (
    <Screen wide>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.brandText }}>Մատակարար · 🛡 Ադմին</Text>
        <Pressable accessibilityRole="button" onPress={() => { signOut(); router.replace('/'); }} hitSlop={12}>
          <Text style={styles.muted}>Դուրս գալ</Text>
        </Pressable>
      </View>
      <View style={{ flex: 1, flexDirection: wide ? 'row' : 'column', gap: wide ? 20 : 8 }}>
        {wide ? (
          <View accessibilityRole="menu" style={{ width: 230, gap: 2 }}>
            {nav.map((n, i) => (
              <View key={n.value}>
                {i === 6 ? <Text style={[styles.muted, { marginTop: 14, marginBottom: 4, marginLeft: 10 }]}>Հերթեր</Text> : null}
                <Pressable accessibilityRole="menuitem" accessibilityState={{ selected: tab === n.value }} onPress={() => setTab(n.value)}
                  style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 10, paddingVertical: 9, borderRadius: radius.sm, backgroundColor: tab === n.value ? colors.dark : 'transparent' }}>
                  <Text style={{ color: tab === n.value ? '#FFFFFF' : colors.text, fontWeight: tab === n.value ? '700' : '400' }}>{n.label}</Text>
                  {n.hint && n.hint !== '0' ? <Text style={{ color: tab === n.value ? '#FFFFFF' : colors.danger, fontWeight: '700' }}>{n.hint}</Text> : null}
                </Pressable>
              </View>
            ))}
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0 }}>
            <Chips options={nav} value={tab} onChange={setTab} />
          </ScrollView>
        )}
        <View style={{ flex: 1 }}>
          <Title>{current.label}</Title>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        {tab === 'overview' ? <AdminOverview /> : null}
        {tab === 'users' ? <AdminUsers /> : null}
        {tab === 'firmList' ? <AdminFirms /> : null}
        {tab === 'shops' ? <AdminShops /> : null}
        {tab === 'orders' ? <AdminOrders /> : null}
        {tab === 'log' ? <AdminLog /> : null}
        {tab === 'categories' ? <AdminCategories /> : null}
        {tab === 'heart' ? <AdminHealth onCount={setHeartN} /> : null}
        {tab === 'people' ? <AdminPeople /> : null}
        {tab === 'settings' ? <AdminSettings /> : null}
        {tab === 'drivers' && vers.length === 0 ? <Text style={styles.muted}>Ստուգման սպասող վարորդ չկա</Text> : null}
        {tab === 'drivers'
          ? vers.map((v) => (
              <View key={v.user_id} style={[styles.card, { gap: 8 }]}>
                <Text style={[styles.strong, { fontSize: 18 }]}>{v.name}</Text>
                <CopyRow label="Հեռախոս" value={v.phone} />
                <Text style={styles.muted}>Կարգեր՝ {v.license_categories.join(', ')} · {v.document_type === 'id_card' ? 'ID քարտ' : 'անձնագիր'}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                  {(v.urls ?? []).map((u, i) => (
                    <Image key={i} source={{ uri: u }} style={{ width: 150, height: 110, borderRadius: radius.sm }} contentFit="cover" accessibilityLabel={['Իրավունք առջև', 'Իրավունք հետև', 'Սելֆի անձնագրով'][i]} />
                  ))}
                </View>
                <TextInput placeholderTextColor={colors.textMuted}
                  accessibilityLabel="Մերժման պատճառ"
                  placeholder="Մերժման պատճառ (եթե մերժում եք)"
                  value={note[v.user_id] ?? ''}
                  onChangeText={(t) => setNote({ ...note, [v.user_id]: t })}
                  style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" label="Մերժել" onPress={async () => { await supabase.rpc('decide_driver_verification', { p_user: v.user_id, p_approve: false, p_note: note[v.user_id] || null }); load(); }} style={{ flex: 1 }} />
                  <Button label="Հաստատել ✓" onPress={async () => { await supabase.rpc('decide_driver_verification', { p_user: v.user_id, p_approve: true }); load(); }} style={{ flex: 1 }} />
                </View>
              </View>
            ))
          : null}
        {tab === 'firms' && claims.length === 0 && acts.length === 0 && tops.length === 0 ? <Text style={styles.muted}>Ֆիրմայի հայտ չկա</Text> : null}
        {/* 📣 Գովազդի լիցքավորում (SPEC §73). համեմատել քաղվածքի հետ՝ ֆիրմայի կոդ + ՀՎՀՀ + գումար */}
        {tab === 'firms' && topErr ? <Text style={{ color: colors.warnText }}>{topErr}</Text> : null}
        {tab === 'firms'
          ? tops.map((t) => (
              <View key={t.id} style={[styles.card, { gap: 6 }]}>
                <Text style={styles.muted}>📣 Գովազդի լիցքավորում · նշել է «Վճարել եմ»</Text>
                <Text style={[styles.strong, { fontSize: 18 }]}>{t.firm_name}</Text>
                <CopyRow label="Գումար" value={formatAmd(t.amount)} />
                <CopyRow label="Կոդ (նպատակ)" value={t.firm_code} />
                <CopyRow label="ՀՎՀՀ" value={t.tax_id} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" label="Փոխանցում չկա" disabled={!!topBusy} onPress={() => decideTop(t.id, false)} style={{ flex: 1 }} />
                  <Button label="✓ Հաստատել" disabled={!!topBusy} onPress={() => decideTop(t.id, true)} style={{ flex: 1 }} />
                </View>
              </View>
            ))
          : null}
        {/* 🏦 Ակտիվացում. համեմատել մեր բանկային քաղվածքի հետ՝ կոդ + ուղարկողի ՀՎՀՀ */}
        {tab === 'firms'
          ? acts.map((a) => (
              <View key={a.firm_id} style={[styles.card, { gap: 6 }]}>
                <Text style={styles.muted}>🏦 Նոր ֆիրմա · {a.paid_at ? 'նշել է «Վճարել եմ»' : 'դեռ չի վճարել'}</Text>
                <Text style={[styles.strong, { fontSize: 18 }]}>{a.firm_name}</Text>
                <CopyRow label="Կոդ" value={a.code} />
                <CopyRow label="ՀՎՀՀ" value={a.tax_id} />
                <CopyRow label="Էլ. փոստ" value={a.email} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" label="Փոխանցում չկա" onPress={async () => { await supabase.rpc('decide_firm_activation', { p_firm: a.firm_id, p_approve: false }); load(); }} style={{ flex: 1 }} />
                  <Button label="Ստացվել է ✓" onPress={async () => { await supabase.rpc('decide_firm_activation', { p_firm: a.firm_id, p_approve: true }); load(); }} style={{ flex: 1 }} />
                </View>
              </View>
            ))
          : null}
        {tab === 'firms'
          ? claims.map((c) => (
              <View key={c.id} style={[styles.card, { gap: 6 }]}>
                <Text style={styles.muted}>Ուզում է «վերցնել» ֆիրման · {c.paid_at ? 'նշել է «Վճարել եմ»' : 'դեռ չի վճարել'}</Text>
                <CopyRow label="Կոդ (փոխանցման նպատակ)" value={c.code} />
                <Text style={[styles.strong, { fontSize: 18 }]}>{c.firm_name}</Text>
                <CopyRow label="Անվանում" value={c.data.legal_name} />
                <CopyRow label="ՀՎՀՀ" value={c.data.tax_id} />
                {c.data.address ? <CopyRow label="Հասցե" value={c.data.address} /> : null}
                {c.data.firm_phone ? <CopyRow label="Ֆիրմայի հեռախոս" value={c.data.firm_phone} /> : null}
                {c.data.via === 'director_code' ? <Text style={styles.muted}>👑 Մենեջերի տնօրենի կոդով</Text> : null}
                <CopyRow label="Անուն" value={c.data.name} />
                <CopyRow label="Հեռախոս" value={c.data.phone} />
                <CopyRow label="Էլ. փոստ" value={c.email} />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" label="Մերժել" onPress={async () => { await supabase.rpc('decide_firm_claim', { p_claim: c.id, p_approve: false }); load(); }} style={{ flex: 1 }} />
                  <Button label="Հաստատել ✓" onPress={async () => { await supabase.rpc('decide_firm_claim', { p_claim: c.id, p_approve: true }); load(); }} style={{ flex: 1 }} />
                </View>
              </View>
            ))
          : null}
      </ScrollView>
        </View>
      </View>
    </Screen>
  );
}
