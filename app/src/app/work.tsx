// 💼 Աշխատանք — որոնում խանութի/ֆիրմայի անունով կամ կոդով, մարդ՝ միայն ճշգրիտ P- կոդով → չաթ (SPEC §39)
// + 🔑 Հրավերի կոդ և «Իմ կոդերը»՝ բացատրությամբ (SPEC §80)
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { InviteCodeCard } from '@/components/invite-button';
import { MyCodes } from '@/components/my-code';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Card, Field, Screen, styles, Title } from '@/lib/ui';

type Row = { kind: 'shop' | 'firm' | 'person'; id: string; name: string; subtitle: string | null; code: string | null };
const icon = { shop: '🏪', firm: '🏭', person: '👤' };

export default function Work() {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2) return;
    let stale = false;
    const h = setTimeout(async () => {
      const { data, error: e } = await supabase.rpc('work_search', { q: t });
      if (stale) return; // ավելի նոր հարցում կա
      setRows((data ?? []) as Row[]);
      setError(e ? e.message : null);
    }, 300);
    return () => {
      stale = true;
      clearTimeout(h);
    };
  }, [q]);
  const open = async (r: Row) => {
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase.rpc('work_open_chat', { p_kind: r.kind, p_id: r.id, p_code: r.kind === 'person' ? r.code : null });
    setBusy(false);
    if (e) setError(e.message);
    else router.push(`/chat/${data}`);
  };
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub="Գտնել խանութ, ֆիրմա կամ մարդ">💼 Աշխատանք</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <Field label="Անուն կամ կոդ" value={q} onChangeText={setQ} placeholder="օր.՝ Կետ, F-30566, P-48213" />
        <Text style={[styles.muted, { fontSize: 13 }]}>Կոդերը՝ <Text style={styles.strong}>S-</Text> խանութ · <Text style={styles.strong}>F-</Text> ֆիրմա · <Text style={styles.strong}>W-</Text> պահեստ · <Text style={styles.strong}>P-</Text> մարդ</Text>
        {error ? <Text style={{ color: colors.warnText }}>{error}</Text> : null}
        {q.trim().length >= 2 && rows.length ? (
          <Card style={{ padding: 0 }}>
            {rows.map((r, i) => (
              <Pressable key={`${r.kind}-${r.id}`} accessibilityRole="button" accessibilityLabel={`Գրել՝ ${r.name}`} disabled={busy} onPress={() => open(r)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <Text style={{ fontSize: 22 }}>{icon[r.kind]}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{r.name}{r.subtitle ? <Text style={styles.muted}> · {r.subtitle}</Text> : null}</Text>
                  {r.code ? <Text style={styles.muted}>{r.code}</Text> : null}
                </View>
                <Text style={{ fontSize: 18 }}>💬</Text>
              </Pressable>
            ))}
          </Card>
        ) : (
          <Text style={styles.muted}>
            {q.trim().length >= 2 ? 'Ոչինչ չգտնվեց։ ' : ''}Մարդուն կարելի է գտնել միայն իր ճշգրիտ կոդով (P-…), որ անձնական տվյալները պաշտպանված լինեն։
          </Text>
        )}
        <InviteCodeCard />
        <MyCodes />
      </ScrollView>
    </Screen>
  );
}
