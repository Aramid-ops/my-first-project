// SPEC §164. Գնորդի գլխավոր էջ. «⭐ Վստահելի գործընկերներ»՝ վստահության ցուցակի առաջին 10 մատակարարը (ավտոմատ, ոչ գովազդ)։
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { GOLD } from '@/components/reward';
import type { Top, TopRow } from '@/lib/stars';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { head } from '@/components/thin';
import { colors } from '@/lib/theme';
import { Logo, styles } from '@/lib/ui';

export function TrustedFirms() {
  const { firms } = useStore();
  const [rows, setRows] = useState<TopRow[]>([]);
  useEffect(() => {
    let live = true;
    supabase.rpc('top_list', { p_tab: 'firm' }).then(({ data }) => { if (live && data) setRows((data as Top).rows.slice(0, 10)); });
    return () => { live = false; };
  }, []);
  if (!rows.length) return null;
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => router.push('/top')} style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
        <Text style={[head(), { marginLeft: 4 }]}>{t('Վստահելի գործընկերներ')}</Text>
        <Text style={[styles.muted, { fontSize: 13 }]}>{t('Բոլորը ›')}</Text>
      </Pressable>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {rows.map((r) => (
          <Pressable key={r.id} accessibilityRole="button" accessibilityLabel={`${r.place}. ${r.name}`} onPress={() => router.push(`/shop/firm/${r.id}`)}
            style={[styles.card, { width: 120, gap: 6, padding: 10, alignItems: 'center' }]}>
            <Logo name={r.name} uri={firms.find((f) => f.id === r.id)?.logoUrl} bg={colors.primarySoft} fg={colors.primaryText} size={44} />
            <Text style={[styles.strong, { fontSize: 13, textAlign: 'center' }]} numberOfLines={2}>{r.name}</Text>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              <Text style={[styles.muted, { fontSize: 12 }]}>№{r.place}</Text>
              <Text style={{ fontSize: 12, fontWeight: '400', color: GOLD }}>⭐ {r.points}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </>
  );
}
