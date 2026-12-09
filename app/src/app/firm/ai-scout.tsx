// 🕵️ AI Հետախույզ (SPEC §89). Claude-ը գտնում է մինչև 8 խանութ, ուղարկում է միայն օգտատերը «✓ Ուղարկել»-ով
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';

type Found = { id: string; name: string; district: string | null; reason: string };
type Answer = { status: 'ok' | 'soon' | 'error'; text?: string; shops?: Found[]; left?: number; error?: string };

export default function AiScout() {
  const { session, perms, reload } = useStore();
  const [goal, setGoal] = useState('');
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [pick, setPick] = useState<string[]>([]);
  const [sent, setSent] = useState<Record<string, string>>({});
  if (session?.kind !== 'employee' || !perms.includes('shops_new')) return <Redirect href="/" />;

  const ask = async () => {
    setBusy(true);
    setSent({});
    const { data, error } = await supabase.functions.invoke('ai-scout', { body: { goal } });
    const a: Answer = error ? { status: 'error', error: 'Կապ չկա. փորձեք նորից' } : (data as Answer);
    setAnswer(a);
    setPick((a.shops ?? []).map((s) => s.id));
    setBusy(false);
  };
  // ուղարկում է միայն օգտատիրոջ հաստատումից հետո (բազան թույլ է տալիս օրական 8)
  const send = async () => {
    setBusy(true);
    const res: Record<string, string> = {};
    for (const id of pick) {
      const { error } = await supabase.rpc('offer_partnership', { p_shop: id });
      res[id] = error ? error.message : '✓ Առաջարկը ուղարկված է';
    }
    setSent(res);
    setPick([]);
    setBusy(false);
    await reload();
  };
  const toggle = (id: string) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  const shops = answer?.shops ?? [];

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub="Գտնում է, դուք որոշում եք">AI Հետախույզ</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        <TextInput placeholderTextColor={colors.textMuted}
          value={goal}
          onChangeText={setGoal}
          placeholder="Ի՞նչ եք ուզում վաճառել (օր.՝ ձու Արաբկիրում)"
          accessibilityLabel="AI Հետախույզի խնդիրը"
          maxLength={300}
          style={{ minHeight: 46, borderWidth: 1, borderColor: colors.dark, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, color: colors.text }}
        />
        <Button label={busy && !shops.length ? '⏳ Փնտրում է…' : '🕵️ Գտնել'} disabled={busy} onPress={ask} />

        {answer?.status === 'soon' ? <Text style={styles.muted}>🕵️ AI Հետախույզը շուտով կաշխատի։ Մինչ այդ՝ «Հետախույզ օգնական» էջը։</Text> : null}
        {answer?.status === 'error' ? <Text style={{ color: colors.danger }}>{answer.error}</Text> : null}
        {answer?.text ? <Text style={styles.body}>{answer.text}</Text> : null}
        {answer?.status === 'ok' && !shops.length ? <Text style={styles.muted}>Հարմար խանութ չգտնվեց</Text> : null}

        {shops.length ? <Text style={[styles.body, { fontWeight: '700' }]}>Գտա {shops.length} խանութ, ուղարկե՞մ առաջարկը</Text> : null}
        {shops.map((s) => (
          <Pressable key={s.id} accessibilityRole="checkbox" accessibilityState={{ checked: pick.includes(s.id) }} disabled={!!sent[s.id]} onPress={() => toggle(s.id)}>
            <Card>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                <Text style={{ fontSize: 18, color: colors.text }}>{sent[s.id] ? '•' : pick.includes(s.id) ? '☑' : '☐'}</Text>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={[styles.body, { fontWeight: '700' }]}>{s.name}{s.district ? ` · ${s.district}` : ''}</Text>
                  <Text style={styles.muted}>{s.reason}</Text>
                  {sent[s.id] ? <Text style={{ color: sent[s.id].startsWith('✓') ? '#228E5C' : colors.danger }}>{sent[s.id]}</Text> : null}
                </View>
              </View>
            </Card>
          </Pressable>
        ))}
        {shops.length ? <Button label={`✓ Ուղարկել (${pick.length})`} disabled={busy || !pick.length} onPress={send} /> : null}
        {answer?.left !== undefined ? <Text style={styles.muted}>Այսօր մնաց {answer.left} AI հարցում · առաջարկներ՝ օրական առավելագույնը 8</Text> : null}
      </ScrollView>
    </Screen>
  );
}
