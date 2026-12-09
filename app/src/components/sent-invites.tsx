// Ուղարկված հրավերներ (SPEC §84.8). հրավիրողը տեսնում է ⏳ սպասում / ✓ միացավ / ✕ մերժեց կամ ժամկետանց (վերջին 14 օրը)
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Card, styles } from '@/lib/ui';

type Row = { title: string; who: string | null; code: string | null; status: 'pending' | 'accepted' | 'expired' | 'declined'; created_at: string };
const mark = {
  pending: { text: '⏳ Սպասում է', color: '#D99A1E' },
  accepted: { text: '✓ Միացավ', color: '#228E5C' },
  declined: { text: '✕ Մերժեց', color: '#D9534F' },
  expired: { text: '✕ Ժամկետն անցել է', color: '#D9534F' },
};

/** `tick`-ը փոխելիս՝ թարմացնում է (օր.՝ նոր կոդից հետո) */
export function SentInvites({ tick = 0 }: { tick?: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    let live = true;
    supabase.rpc('my_sent_invites').then(({ data }) => {
      if (live) setRows((data ?? []) as Row[]);
    });
    return () => {
      live = false;
    };
  }, [tick]);
  if (!rows.length) return null;
  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.strong}>📨 Ուղարկված հրավերներ</Text>
      {rows.map((r, i) => (
        <View key={`${r.created_at}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: i ? 8 : 0, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.body}>{r.who ?? 'Առանց անվան'}</Text>
            <Text style={styles.muted}>{r.title}{r.code ? ` · կոդ ${r.code}` : ''}</Text>
          </View>
          <Text style={{ color: mark[r.status].color, fontWeight: '700' }}>{mark[r.status].text}</Text>
        </View>
      ))}
    </Card>
  );
}
