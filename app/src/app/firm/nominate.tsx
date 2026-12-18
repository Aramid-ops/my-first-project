// SPEC §142. ⭐ Առաջադրում ադմինին. ղեկավարը (առանց ղեկավարի՝ մենեջերը) առաջադրում է իր աշխատողին կամ գնորդին։
// Գինը՝ գովազդային միավորից (ադմինը փոխում է)։ Ադմինը հաստատում է (→ ⭐ + 🏆) կամ մերժում պատճառով, վերադարձը՝ իր որոշմամբ։
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { HelpBox } from '@/components/guide';
import { firmHasAdmin } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, confirm, Field, Pill, Screen, styles, Title } from '@/lib/ui';
import {  head, thin, big } from '@/components/thin';

type Kind = 'user' | 'shop';
type Nom = { id: string; kind: Kind; name: string; note: string | null; price: number; status: 'pending' | 'approved' | 'rejected'; decide_note: string | null; refunded: boolean; created_at: string };

const pts = (n: number) => t('{a} միավոր', { a: Math.round(n).toLocaleString('ru-RU').replace(/,/g, ' ') });
const fmtDate = (d: string) => d.slice(0, 10).split('-').reverse().join('.');

async function fetchAll(firmId: string) {
  const [{ data: b }, { data: n }, { data: s }] = await Promise.all([
    supabase.rpc('ad_balance', { p_firm: firmId }),
    supabase.rpc('my_nominations'),
    supabase.from('platform_settings').select('value').eq('key', 'stars').maybeSingle(),
  ]);
  return { balance: Number(b ?? 0), noms: (n ?? []) as Nom[], price: Number((s?.value as { nominate_price?: number } | null)?.nominate_price ?? 0) };
}

export default function Nominate() {
  const { session, employees, firms, links, shops } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const firm = me ? firms.find((f) => f.id === me.firmId) : undefined;
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchAll>> | null>(null);
  const [kind, setKind] = useState<Kind>('user');
  const [pick, setPick] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const firmId = firm?.id;

  useEffect(() => {
    let live = true;
    if (firmId) fetchAll(firmId).then((r) => { if (live) setData(r); });
    return () => { live = false; };
  }, [firmId]);

  const can = !!me && !!firm && (me.role === 'admin' || (me.role === 'manager' && !firmHasAdmin(employees, firm)));
  if (!can || !firm || !me) return <Redirect href="/" />;

  const pending = new Set((data?.noms ?? []).filter((n) => n.status === 'pending').map((n) => n.name));
  const people = employees.filter((e) => e.firmId === firm.id && e.id !== me.id && e.active !== false && !e.pending && e.hasAccount !== false)
    .map((e) => ({ id: e.id, name: e.name, sub: e.role === 'manager' ? t('Մենեջեր') : e.role === 'driver' ? t('Վարորդ') : e.department ?? t('Աշխատող') }));
  const myShops = links.filter((l) => l.firmId === firm.id && l.status === 'active')
    .map((l) => shops.find((s) => s.id === l.shopId)).filter((s): s is NonNullable<typeof s> => !!s)
    .map((s) => ({ id: s.id, name: s.name, sub: s.city ?? '' }));
  const list = (kind === 'user' ? people : myShops).sort((a, b) => a.name.localeCompare(b.name, 'hy'));
  const chosen = list.find((x) => x.id === pick);
  const price = data?.price ?? 0;
  const enough = (data?.balance ?? 0) >= price;

  const send = async () => {
    if (!chosen || busy) return;
    if (!(await confirm(t('Առաջադրե՞լ «{a}»-ին։ Կհանվի {b}։ Եթե ադմինը մերժի, միավորի վերադարձը որոշում է ադմինը։', { a: chosen.name, b: pts(price) })))) return;
    setBusy(true);
    const { error } = await supabase.rpc('nominate', { p_kind: kind, p_subject: chosen.id, p_note: note.trim() || null });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: t('✓ «{a}»-ն առաջադրված է։ Ադմինի որոշումից հետո կտեսնեք այստեղ։', { a: chosen.name }) });
    setPick(null);
    setNote('');
    setData(await fetchAll(firm.id));
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={firm.name}>{t('⭐ Առաջադրել լավագույնին')}</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        <HelpBox id="nominate" />
        {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}

        <Card style={{ ...thin(), gap: 4 }}>
          <Text style={styles.muted}>{t('Առաջադրման գինը՝')} <Text style={styles.strong}>{data ? pts(price) : '…'}</Text></Text>
          <Text style={styles.muted}>{t('📣 Գովազդային միավորներ՝')} <Text style={styles.strong}>{data ? pts(data.balance) : '…'}</Text></Text>
          {data && !enough ? (
            <Pressable onPress={() => router.push('/firm/ads')}><Text style={{ color: colors.warnText }}>{t('Միավորները չեն բավարարում → 📣 Լիցքավորել')}</Text></Pressable>
          ) : null}
        </Card>

        <Card style={{ ...thin(), gap: 10 }}>
          <Chips value={kind} onChange={(v) => { setKind(v); setPick(null); }}
            options={[{ value: 'user', label: t('👤 Աշխատող') }, { value: 'shop', label: t('🏪 Գնորդ') }]} />
          {list.length ? list.map((x) => {
            const on = x.id === pick;
            const busyName = pending.has(x.name);
            return (
              <Pressable key={x.id} accessibilityRole="button" accessibilityState={{ selected: on }} disabled={busyName} onPress={() => setPick(on ? null : x.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderWidth: on ? 2 : 1,
                  borderColor: on ? colors.primary : colors.border, opacity: busyName ? 0.5 : 1 }}>
                <View style={{ flex: 1 }}>
                  <Text style={big()}>{x.name}</Text>
                  <Text style={styles.muted}>{busyName ? t('⏳ արդեն առաջադրված է') : x.sub}</Text>
                </View>
                <Text style={{ fontSize: 18 }}>{on ? '⭐' : '☆'}</Text>
              </Pressable>
            );
          }) : <Text style={styles.muted}>{kind === 'user' ? t('Թիմում հավելվածում գրանցված աշխատող չկա') : t('Ակտիվ գնորդ չկա')}</Text>}
          {chosen ? (
            <>
              <Field label={t("Ինչու է լավագույնը (կտեսնի նաև ինքը)")} value={note} onChangeText={setNote} placeholder={t("օր.՝ ամսվա ամենաշատ առաքումները")} />
              <Button label={t('⭐ Առաջադրել · {a}', { a: pts(price) })} onPress={send} disabled={busy || !enough} />
            </>
          ) : null}
        </Card>

        {data?.noms.length ? (
          <Card style={{ ...thin(), gap: 8 }}>
            <Text style={head()}>{t('Իմ առաջադրումները')}</Text>
            {data.noms.map((n) => (
              <View key={n.id} style={{ gap: 2, paddingVertical: 6, borderTopWidth: 1, borderColor: colors.border }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Text style={[styles.body, { flex: 1 }]}>{n.kind === 'user' ? '👤' : '🏪'} {n.name}</Text>
                  <Pill text={n.status === 'pending' ? t('⏳ Սպասում է') : n.status === 'approved' ? t('⭐ Հաստատված') : t('✕ Մերժված')} tone={n.status === 'rejected' ? 'warn' : n.status === 'approved' ? 'ok' : 'info'} />
                </View>
                <Text style={styles.muted}>{fmtDate(n.created_at)} · {pts(n.price)}{n.status === 'rejected' ? (n.refunded ? t(' · ↩ վերադարձված') : t(' · չի վերադարձվել')) : ''}</Text>
                {n.decide_note ? <Text style={styles.muted}>{t('Ադմին՝ «{a}»', { a: n.decide_note })}</Text> : null}
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
