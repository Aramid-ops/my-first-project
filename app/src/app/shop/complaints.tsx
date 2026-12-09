// SPEC §106. 🚩 Բողոքի մատյան (միայն գնորդ). ընտրում է ապրանքը իր ստացածներից, պատճառ + 📷 նկար (պարտադիր)։
// Անանուն. տեսնում է միայն հարթակի ադմինիստրացիան; ներքևում՝ «Իմ բողոքները» կարգավիճակով։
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

type Prod = { product_id: string; name: string; sku: string | null; unit: string; firm_name: string; last_at: string };
type Mine = { id: string; reason: string; photo_url: string | null; status: 'open' | 'closed'; admin_note: string | null; created_at: string; products: { name: string } | null };

export default function Complaints() {
  const { session } = useStore();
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
  if (session?.kind !== 'shop') return <Redirect href="/" />;

  const list = (prods ?? []).filter((p) => !q.trim() || matches(`${p.name} ${p.firm_name} ${p.sku ?? ''}`, q)).slice(0, 30);
  const send = async () => {
    if (!pick) return;
    const { error } = await supabase.rpc('submit_complaint', { p_product: pick.product_id, p_reason: reason, p_photo: photo ?? '' });
    if (error) return setMsg(error.message);
    setMsg(`✓ Բողոքն ուղարկված է (${pick.name})։ Մենք կստուգենք։`);
    setPick(null); setReason(''); setPhoto(undefined); setQ('');
    load();
  };
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/shop'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub="Բողոք ստացած ապրանքի որակից">🚩 Բողոքի մատյան</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        <Card style={{ gap: 4, backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }}>
          <Text style={styles.strong}>🔒 Ձեր բողոքը անանուն է</Text>
          <Text style={styles.body}>Մատակարարը չի իմանա, թե ով է բողոքել։ Բողոքը տեսնում է միայն «Մատակարար» հարթակի ադմինիստրացիան, որը ստուգում է այն և անհրաժեշտության դեպքում արգելափակում այդ ապրանքը։</Text>
        </Card>

        <Card style={{ gap: 10 }}>
          {pick ? (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{pick.name}</Text>
                  <Text style={styles.muted}>{pick.firm_name}{pick.sku ? ` · ${pick.sku}` : ''}</Text>
                </View>
                <Pressable accessibilityRole="button" onPress={() => setPick(null)} hitSlop={8}><Text style={{ color: colors.primaryText, fontWeight: '700' }}>Փոխել</Text></Pressable>
              </View>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Պատճառ" placeholder="Ի՞նչ խնդիր կա որակի հետ" value={reason} onChangeText={setReason} multiline style={[input, { minHeight: 80, paddingTop: 10 }]} />
              <Pressable accessibilityRole="button"
                onPress={async () => {
                  const r = await pickAndUpload(`shop/${session.shopId}`);
                  if (r.url) setPhoto(r.url);
                  if (r.error) setMsg(r.error);
                }}
                style={{ minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: photo ? colors.primary : colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }}>
                <Text style={{ color: colors.text }}>{photo ? '📷 Նկարը կցված է ✓' : '📷 Կցել նկար (պարտադիր)'}</Text>
              </Pressable>
              {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: 160, borderRadius: radius.sm }} contentFit="cover" accessibilityLabel="Բողոքի նկար" /> : null}
              <Button kind="dark" label="Ուղարկել" disabled={!reason.trim() || !photo} onPress={send} />
            </>
          ) : (
            <>
              <Text style={styles.strong}>Ընտրեք ապրանքը (ձեր ստացածներից)</Text>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Որոնում" placeholder="🔎 Ապրանք, մատակարար կամ արտիկուլ" value={q} onChangeText={setQ} style={input} />
              {prods === null ? <Text style={styles.muted}>Բեռնվում է…</Text> : null}
              {prods && !prods.length ? <Text style={styles.muted}>Դեռ առաքված ապրանք չունեք</Text> : null}
              {list.map((p) => (
                <Pressable key={p.product_id} accessibilityRole="button" onPress={() => { setPick(p); setMsg(null); }}
                  style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.body} numberOfLines={1}>{p.name}</Text>
                    <Text style={styles.muted} numberOfLines={1}>{p.firm_name}{p.sku ? ` · ${p.sku}` : ''} · վերջինը՝ {p.last_at.split('-').reverse().join('.')}</Text>
                  </View>
                  <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text>
                </Pressable>
              ))}
            </>
          )}
          {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
        </Card>

        {mine.length ? <Text style={[styles.strong, { marginTop: 6 }]}>Իմ բողոքները · {mine.length}</Text> : null}
        {mine.map((c) => (
          <Card key={c.id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[styles.strong, { flex: 1 }]} numberOfLines={1}>{c.products?.name ?? ''}</Text>
              {c.status === 'open' ? <Pill tone="warn" text="⏳ Ստուգվում է" /> : <Pill text="✓ Փակված է" />}
            </View>
            <Text style={styles.body}>«{c.reason}»</Text>
            <Text style={styles.muted}>{formatTime(c.created_at)}{c.admin_note ? ` · Պատասխան՝ ${c.admin_note}` : ''}</Text>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
