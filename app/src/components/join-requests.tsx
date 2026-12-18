// 🤝 Մենեջերների միանալու հայտեր (ղեկավարը հաստատում/մերժում է) — SPEC §41
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, styles } from '@/lib/ui';

export function JoinRequests({ firmId }: { firmId: string }) {
  const { employees, reload, patch, sync } = useStore();
  const [error, setError] = useState<string | null>(null);
  const list = employees.filter((e) => e.firmId === firmId && e.pending);
  if (!list.length) return null;
  const answer = async (id: string, accept: boolean) => {
    // էկրանը՝ միանգամից (SPEC §87)
    patch((d) => ({ employees: accept ? d.employees.map((x) => (x.id === id ? { ...x, pending: false, active: true } : x)) : d.employees.filter((x) => x.id !== id) }));
    const { error: e } = await supabase.rpc('answer_join_request', { p_employee: id, p_accept: accept });
    setError(e ? e.message : null);
    if (e) reload();
    else sync();
  };
  return (
    <View style={{ gap: 10, marginBottom: 12 }}>
      {list.map((e) => (
        <View key={e.id} style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 16, gap: 6 }}>
          <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '400' }}>{t('ՈՒԶՈՒՄ Է ՄԻԱՆԱԼ')}</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '400' }}>{t('{a} · մենեջեր', { a: e.name })}</Text>
          <Text style={{ color: colors.onDarkMuted }}>{[e.phone, (e.districts ?? []).join(', ')].filter(Boolean).join(' · ')}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Button kind="outline" label={t("✕ Մերժել")} onPress={() => answer(e.id, false)} style={{ flex: 1 }} />
            <Button label={t("✓ Հաստատել")} onPress={() => answer(e.id, true)} style={{ flex: 1 }} />
          </View>
        </View>
      ))}
      {error ? <Text style={{ color: colors.warnText }}>{error}</Text> : null}
      <Text style={styles.muted}>{t('Հաստատելուց հետո մենեջերը կտեսնի իր թաղամասերի գնորդներն ու պատվերները։')}</Text>
    </View>
  );
}
