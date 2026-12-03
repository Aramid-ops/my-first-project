// ↩️ Վարորդի «վերցնելու բան կա» (SPEC §47). «✓ Վերցրի» → խանութի պարտքը նվազում է
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { formatAmd } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, styles } from '@/lib/ui';

type P = { issue_id: string; shop: string; address: string | null; phone: string | null; product: string; qty: number; unit: string; note: string | null };

export function PickupsCard() {
  const [list, setList] = useState<P[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    supabase.rpc('my_pickups').then(({ data }) => setList((data ?? []) as P[]));
  }, []);
  useEffect(load, [load]);
  if (!list.length && !msg) return null;
  return (
    <View style={{ gap: 8, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.blue, padding: 12, backgroundColor: colors.card }}>
      <Text style={styles.strong}>↩️ Վերցնել վերադարձ · {list.length}</Text>
      {list.map((p) => (
        <View key={p.issue_id} style={{ gap: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={styles.body}>🏪 {p.shop}{p.address ? <Text style={styles.muted}> · {p.address}</Text> : null}</Text>
          <Text style={styles.body}>{p.product} × {Number(p.qty)} {p.unit}{p.note ? <Text style={styles.muted}> · {p.note}</Text> : null}</Text>
          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            {p.phone ? (
              <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${p.phone}`)} hitSlop={8}>
                <Text style={{ color: colors.primaryText, fontWeight: '600' }}>📞 Զանգել</Text>
              </Pressable>
            ) : null}
            <Button label="✓ Վերցրի" style={{ flex: 1 }}
              onPress={async () => {
                const { data, error } = await supabase.rpc('pick_return', { p_issue: p.issue_id });
                setMsg(error ? error.message : `✓ Վերցված է · խանութի պարտքը նվազեց ${formatAmd(Number(data ?? 0))}`);
                load();
              }} />
          </View>
        </View>
      ))}
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primary : colors.warnText }}>{msg}</Text> : null}
    </View>
  );
}
