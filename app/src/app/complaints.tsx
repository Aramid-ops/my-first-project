// SPEC §106, §170. 🚩 Բողոքներ (բոլոր դերերը). 📦 ապրանքի մասին (միայն գնորդ՝ ստացածներից, 📷 պարտադիր)
// կամ 📱 ծրագրի մասին (տեքստ + նկար ըստ ցանկության)։ Անանուն. տեսնում է միայն հարթակի ադմինը; ներքևում՝ «Իմ բողոքները»։
import { t } from '@/lib/i18n';
import Constants from 'expo-constants';
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { pickAndUpload } from '@/lib/media';
import { formatTime } from '@/lib/rules';
import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Pill, Screen, styles, Title } from '@/lib/ui';
import {  head, thin, big } from '@/components/thin';

type Prod = { product_id: string; name: string; sku: string | null; unit: string; firm_name: string; last_at: string };
type Mine = { id: string; reason: string; photo_url: string | null; status: 'open' | 'closed'; admin_note: string | null; created_at: string; products: { name: string } | null };

const KINDS = [
  { key: 'product', title: '📦 Ապրանքի մասին', sub: 'Որակ, պիտանելիություն, փաթեթավորում։ Ընտրեք ապրանքը (անուն կամ արտիկուլ) և կցեք նկար' },
  { key: 'app', title: '📱 Ծրագրի մասին', sub: 'Ինչ-որ բան չի աշխատում, սխալ է ցույց տալիս, կամ առաջարկ ունեք։ Գրեք և, եթե կարող եք, կցեք էկրանի նկար' },
] as const;

export default function Complaints() {
  const { session, userId } = useStore();
  const shopper = session?.kind === 'shop';
  const [mode, setMode] = useState<'product' | 'app' | null>(null);
  const [prods, setProds] = useState<Prod[] | null>(null);
  const [mine, setMine] = useState<Mine[]>([]);
  const [q, setQ] = useState('');
  const [pick, setPick] = useState<Prod | null>(null);
  const [reason, setReason] = useState('');
  const [photo, setPhoto] = useState<string | undefined>();
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [p, m] = await Promise.all([
      supabase.rpc('my_received_products'),
      supabase.from('health_complaints').select('id, reason, photo_url, status, admin_note, created_at, products(name)').order('created_at', { ascending: false }).limit(50),
    ]);
    setProds((p.data ?? []) as Prod[]);
    setMine((m.data ?? []) as unknown as Mine[]);
  }, []);
  useEffect(() => {
    Promise.resolve().then(load);
  }, [load]);
  if (!session || !userId) return <Redirect href="/" />;
  const kind = shopper ? mode : 'app';
  const folder = session.kind === 'shop' ? `shop/${session.shopId}` : `user/${userId}`;
  const role = session.kind === 'employee' ? session.role : session.kind;

  const list = (prods ?? []).filter((p) => !q.trim() || matches(`${p.name} ${p.firm_name} ${p.sku ?? ''}`, q)).slice(0, 30);
  const send = async () => {
    const { error } = kind === 'app'
      ? await supabase.rpc('submit_app_issue', { p_text: reason, p_photo: photo ?? '', p_place: `${role} · ${Constants.expoConfig?.version ?? ''}` })
      : pick ? await supabase.rpc('submit_complaint', { p_product: pick.product_id, p_reason: reason, p_photo: photo ?? '' }) : { error: null };
    if (error) return setMsg(error.message);
    setMsg(kind === 'app' ? t('✓ Ուղարկված է։ Շնորհակալություն, կստուգենք։') : t('✓ Բողոքն ուղարկված է ({a})։ Մենք կստուգենք։', { a: pick?.name }));
    setPick(null); setReason(''); setPhoto(undefined); setQ('');
    load();
  };
  const photoBtn = (required: boolean) => (
    <>
      <Pressable accessibilityRole="button"
        onPress={async () => {
          const r = await pickAndUpload(folder);
          if (r.url) setPhoto(r.url);
          if (r.error) setMsg(r.error);
        }}
        style={{ minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: photo ? colors.primary : colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }}>
        <Text style={{ color: colors.text }}>{photo ? t('📷 Նկարը կցված է ✓') : required ? t('📷 Կցել նկար (պարտադիր)') : t('📷 Կցել նկար (ըստ ցանկության)')}</Text>
      </Pressable>
      {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: 160, borderRadius: radius.sm }} contentFit="cover" accessibilityLabel={t("Բողոքի նկար")} /> : null}
    </>
  );
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={shopper ? t('Ապրանքի կամ ծրագրի մասին') : t('Ծրագրի մասին')}>{t('🚩 Բողոքներ')}</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {kind ? (
          <Card style={{ ...thin(), gap: 4, backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
            <Text style={styles.body}>{kind === 'product' ? t('🔒 Ձեր անունը մատակարարը չի տեսնի. բողոքը գնում է միայն «Մատակարար»-ի ադմինին։') : t('Գրեք խնդիրը. կտեսնենք և կարճ ժամանակում լուծում կտանք։')}</Text>
          </Card>
        ) : null}

        {shopper ? KINDS.map((k) => (
          <Pressable key={k.key} accessibilityRole="button" onPress={() => { setMode(k.key); setMsg(null); setPhoto(undefined); }}
            style={{ padding: 14, borderRadius: radius.md, borderWidth: 2, borderColor: mode === k.key ? colors.primary : colors.border, backgroundColor: colors.card, gap: 4 }}>
            <Text style={head()}>{t(k.title)}</Text>
            <Text style={styles.muted}>{t(k.sub)}</Text>
          </Pressable>
        )) : null}

        {kind === 'app' ? (
          <Card style={{ ...thin(), gap: 10 }}>
            <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Խնդիր")} placeholder={t("Ի՞նչ չի աշխատում կամ ի՞նչ եք առաջարկում")} value={reason} onChangeText={setReason} multiline style={[input, { minHeight: 100, paddingTop: 10 }]} />
            {photoBtn(false)}
            <Button kind="dark" label={t("Ուղարկել")} disabled={!reason.trim()} onPress={send} />
            {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
          </Card>
        ) : null}

        {kind === 'product' ? <Card style={{ ...thin(), gap: 10 }}>
          {pick ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={big()}>{pick.name}</Text>
                  <Text style={styles.muted}>{pick.firm_name}{pick.sku ? ` · ${pick.sku}` : ''}</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => setPick(null)} hitSlop={8}><Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('Փոխել')}</Text></Pressable>
              </View>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Պատճառ")} placeholder={t("Ի՞նչ խնդիր կա որակի հետ")} value={reason} onChangeText={setReason} multiline style={[input, { minHeight: 80, paddingTop: 10 }]} />
              {photoBtn(true)}
              <Button kind="dark" label={t("Ուղարկել")} disabled={!reason.trim() || !photo} onPress={send} />
            </>
          ) : (
            <>
              <Text style={head()}>{t('Ընտրեք ապրանքը (ձեր ստացածներից)')}</Text>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Որոնում")} placeholder={t("🔎 Ապրանք, մատակարար կամ արտիկուլ")} value={q} onChangeText={setQ} style={input} />
              {prods === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
              {prods && !prods.length ? <Text style={styles.muted}>{t('Դեռ առաքված ապրանք չունեք')}</Text> : null}
              {list.map((p) => (
                <Pressable key={p.product_id} accessibilityRole="button" onPress={() => { setPick(p); setMsg(null); }}
                  style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.body} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.muted} numberOfLines={1}>{p.firm_name}{p.sku ? ` · ${p.sku}` : ''} · {t('վերջինը՝')} {p.last_at.split('-').reverse().join('.')}</Text>
                  </View>
                  <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text>
                </Pressable>
              ))}
            </>
          )}
          {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
        </Card> : null}

        {mine.length ? <Text style={[styles.strong, { marginTop: 6 }]}>{t('Իմ բողոքները · {a}', { a: mine.length })}</Text> : null}
        {mine.map((c) => (
          <Card key={c.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[head(), { flex: 1 }]} numberOfLines={1}>{c.products?.name ?? t('📱 Ծրագրի մասին')}</Text>
              {c.status === 'open' ? <Pill tone="warn" text={t("⏳ Ստուգվում է")} /> : <Pill text={t("✓ Փակված է")} />}
            </View>
            <Text style={styles.body}>«{c.reason}»</Text>
            <Text style={styles.muted}>{formatTime(c.created_at)}{c.admin_note ? t(' · Պատասխան՝ {a}', { a: c.admin_note }) : ''}</Text>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
