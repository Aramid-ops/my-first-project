// SPEC §142. 🗳 Գնորդի քվեարկություն (ամեն ամսի 25-ից մինչև վերջ, ամիսը մեկ անգամ). ընտրում է իր մատակարարին կամ նրա մենեջերին։
// 10+ ձայն ստացողը (ադմինը փոխում է թիվը) ամսվա վերջում ստանում է ⭐ «Ամսվա լավագույն» + 🏆։
import { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, Text, View } from 'react-native';

import { GOLD } from '@/components/reward';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

type Cand = { id: string; name: string; logo: string | null; manager: { id: string; name: string } | null };
type Votes = { open: boolean; until: string; voted: { kind: 'firm' | 'user'; subject: string; name: string } | null; firms: Cand[] };

const ask = (text: string): Promise<boolean> =>
  Platform.OS === 'web' ? Promise.resolve(window.confirm(text))
    : new Promise((ok) => Alert.alert('🗳 Քվեարկություն', text, [{ text: 'Ոչ', style: 'cancel', onPress: () => ok(false) }, { text: 'Այո', onPress: () => ok(true) }]));

export function VoteCard({ shopId }: { shopId: string }) {
  const [v, setV] = useState<{ shop: string; votes: Votes } | null>(null);
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    supabase.rpc('vote_candidates', { p_shop: shopId }).then(({ data }) => { if (live && data) setV({ shop: shopId, votes: data as Votes }); });
    return () => { live = false; };
  }, [shopId]);
  const d = v?.shop === shopId ? v.votes : null;
  if (!d?.open || !d.firms.length) return null;

  if (d.voted) {
    return (
      <View style={{ borderRadius: radius.lg, padding: 12, borderWidth: 1, borderColor: GOLD, backgroundColor: 'rgba(212,165,55,0.10)' }}>
        <Text style={styles.body}>🗳 Ձեր ձայնը այս ամիս՝ <Text style={styles.strong}>{d.voted.name}</Text>։ Շնորհակալություն։</Text>
      </View>
    );
  }

  const vote = async (kind: 'firm' | 'user', id: string, name: string) => {
    if (!(await ask(`Ձայն տա՞լ «${name}»-ին։ Ամիսը մեկ անգամ, փոխել հնարավոր չէ։`))) return;
    const { error } = await supabase.rpc('cast_vote', { p_shop: shopId, p_kind: kind, p_subject: id });
    if (error) return setErr(error.message);
    setV({ shop: shopId, votes: { ...d, voted: { kind, subject: id, name } } });
  };
  const until = d.until.slice(8, 10) + '.' + d.until.slice(5, 7);

  return (
    <View style={{ borderRadius: radius.lg, padding: 14, gap: 10, borderWidth: 2, borderColor: GOLD, backgroundColor: 'rgba(212,165,55,0.12)' }}>
      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text style={{ fontSize: 26 }}>🗳</Text>
        <View style={{ flex: 1 }}>
          <Text style={styles.strong}>Ընտրեք ամսվա լավագույնին</Text>
          <Text style={styles.muted}>Ձեր լավագույն մատակարարը կամ մենեջերը · մինչև {until}</Text>
        </View>
        <Text style={{ fontSize: 18, color: colors.textMuted }}>{open ? '˄' : '˅'}</Text>
      </Pressable>
      {open ? d.firms.map((f) => (
        <View key={f.id} style={{ gap: 6, padding: 10, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
          <Text style={styles.strong}>🏭 {f.name}</Text>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Pressable accessibilityRole="button" onPress={() => vote('firm', f.id, f.name)}
              style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, backgroundColor: GOLD }}>
              <Text style={{ color: '#2B1D00', fontWeight: '800' }}>⭐ Մատակարարը</Text>
            </Pressable>
            {f.manager ? (
              <Pressable accessibilityRole="button" onPress={() => vote('user', f.manager!.id, f.manager!.name)}
                style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1.5, borderColor: GOLD }}>
                <Text style={[styles.body, { fontWeight: '700' }]}>⭐ Մենեջեր՝ {f.manager.name}</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      )) : null}
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
    </View>
  );
}
