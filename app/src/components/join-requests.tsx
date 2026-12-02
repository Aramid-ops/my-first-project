// 🤝 Մենեջերների միանալու հայտեր (ղեկավարը հաստատում/մերժում է) — SPEC §41
import { Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, styles } from '@/lib/ui';

export function JoinRequests({ firmId }: { firmId: string }) {
  const { employees, reload } = useStore();
  const list = employees.filter((e) => e.firmId === firmId && e.pending);
  if (!list.length) return null;
  const answer = async (id: string, accept: boolean) => {
    await supabase.rpc('answer_join_request', { p_employee: id, p_accept: accept });
    reload();
  };
  return (
    <View style={{ gap: 10, marginBottom: 12 }}>
      {list.map((e) => (
        <View key={e.id} style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 16, gap: 6 }}>
          <Text style={{ color: '#F2C46B', fontSize: 12, fontWeight: '800' }}>ՈՒԶՈՒՄ Է ՄԻԱՆԱԼ</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '800' }}>{e.name} · մենեջեր</Text>
          <Text style={{ color: colors.onDarkMuted }}>{[e.phone, (e.districts ?? []).join(', ')].filter(Boolean).join(' · ')}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Button kind="outline" label="✕ Մերժել" onPress={() => answer(e.id, false)} style={{ flex: 1 }} />
            <Button label="✓ Հաստատել" onPress={() => answer(e.id, true)} style={{ flex: 1 }} />
          </View>
        </View>
      ))}
      <Text style={styles.muted}>Հաստատելուց հետո մենեջերը կտեսնի իր թաղամասերի խանութներն ու պատվերները։</Text>
    </View>
  );
}
