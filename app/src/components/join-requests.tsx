// 🤝 Մենեջերների միանալու հայտեր (ղեկավարը հաստատում/մերժում է) — SPEC §41
import { useState } from 'react';
import { Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { BordoGrid, Button, styles } from '@/lib/ui';

export function JoinRequests({ firmId }: { firmId: string }) {
  const { employees, reload } = useStore();
  const [error, setError] = useState<string | null>(null);
  const list = employees.filter((e) => e.firmId === firmId && e.pending);
  if (!list.length) return null;
  const answer = async (id: string, accept: boolean) => {
    const { error: e } = await supabase.rpc('answer_join_request', { p_employee: id, p_accept: accept });
    setError(e ? e.message : null);
    reload();
  };
  return (
    <View style={{ gap: 10, marginBottom: 12 }}>
      {list.map((e) => (
        <View key={e.id} style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 16, gap: 6, overflow: 'hidden' }}>
          <BordoGrid />
          <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '800' }}>ՈՒԶՈՒՄ Է ՄԻԱՆԱԼ</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '800' }}>{e.name} · մենեջեր</Text>
          <Text style={{ color: colors.onDarkMuted }}>{[e.phone, (e.districts ?? []).join(', ')].filter(Boolean).join(' · ')}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Button kind="outline" label="✕ Մերժել" onPress={() => answer(e.id, false)} style={{ flex: 1 }} />
            <Button label="✓ Հաստատել" onPress={() => answer(e.id, true)} style={{ flex: 1 }} />
          </View>
        </View>
      ))}
      {error ? <Text style={{ color: colors.warnText }}>{error}</Text> : null}
      <Text style={styles.muted}>Հաստատելուց հետո մենեջերը կտեսնի իր թաղամասերի խանութներն ու պատվերները։</Text>
    </View>
  );
}
