// ❤ Առողջ սնունդ (SPEC §45). որակի թղթով հաստատված ապրանքներ + բողոք որակից՝ արտիկուլով
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { HeartMark } from '@/components/score';
import { pickAndUpload } from '@/lib/media';
import { formatAmd } from '@/lib/rules';
import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';

type Row = { product_id: string; name: string; sku: string | null; unit: string; price: number; image_url: string | null; firm_id: string; firm_name: string; valid_until: string };

export default function Healthy() {
  const { session } = useStore();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sku, setSku] = useState('');
  const [reason, setReason] = useState('');
  const [photo, setPhoto] = useState<string | undefined>();
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    supabase.rpc('healthy_products').then(({ data }) => setRows((data ?? []) as Row[]));
  }, []);
  const list = (rows ?? []).filter((r) => !q.trim() || matches(`${r.name} ${r.firm_name} ${r.sku ?? ''}`, q));
  const send = async () => {
    const { data, error } = await supabase.rpc('submit_health_complaint', { p_sku: sku, p_reason: reason, p_photo: photo ?? null });
    if (error) return setMsg(error.message);
    setMsg(`✓ Բողոքն ուղարկված է (${data})։ Մենք կստուգենք։`);
    setSku(''); setReason(''); setPhoto(undefined); setOpen(false);
  };
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub="Որակի (լաբորատոր) թղթով, ստուգված մեր կողմից">❤️ Առողջ սնունդ</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Որոնում" placeholder="🔍 Ապրանք, մատակարար կամ արտիկուլ" value={q} onChangeText={setQ} style={input} />
        {rows && !list.length ? <Text style={styles.muted}>Դեռ ❤ ապրանք չկա</Text> : null}
        {list.map((r) => (
          <Card key={r.product_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            {r.image_url ? <Image source={{ uri: r.image_url }} style={{ width: 48, height: 48, borderRadius: 10 }} contentFit="cover" /> : <View style={{ width: 48, height: 48, borderRadius: 10, backgroundColor: colors.muteBg }} />}
            <View style={{ flex: 1 }}>
              <Text style={styles.body}>{r.name} <HeartMark size={13} /></Text>
              <Text style={styles.muted}>
                {r.firm_name} · {formatAmd(r.price)} / {r.unit}
                {r.sku ? ` · ${r.sku}` : ''}
              </Text>
            </View>
          </Card>
        ))}

        <Card style={{ gap: 10, marginTop: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => { setOpen(!open); setMsg(null); }}>
            <Text style={styles.strong}>⚠️ Բողոք որակից {open ? '▴' : '▾'}</Text>
            <Text style={styles.muted}>Գրեք ապրանքի արտիկուլը (կոդը) և պատճառը</Text>
          </Pressable>
          {open ? (
            <>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Արտիկուլ" placeholder="Արտիկուլ, օր.՝ AB1234" autoCapitalize="characters" value={sku} onChangeText={setSku} style={input} />
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Պատճառ" placeholder="Ի՞նչ խնդիր կա որակի հետ" value={reason} onChangeText={setReason} multiline style={[input, { minHeight: 80, paddingTop: 10 }]} />
              {session?.kind === 'shop' ? (
                <Pressable accessibilityRole="button"
                  onPress={async () => {
                    const r = await pickAndUpload(`shop/${session.shopId}`);
                    if (r.url) setPhoto(r.url);
                    if (r.error) setMsg(r.error);
                  }}
                  style={{ minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }}>
                  <Text style={{ color: colors.text }}>{photo ? '📷 Լուսանկարը կցված է ✓' : '📷 Կցել լուսանկար (ըստ ցանկության)'}</Text>
                </Pressable>
              ) : null}
              <Button kind="dark" label="Ուղարկել" disabled={!sku.trim() || !reason.trim()} onPress={send} />
            </>
          ) : null}
          {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primary : colors.warnText }}>{msg}</Text> : null}
        </Card>
      </ScrollView>
    </Screen>
  );
}
