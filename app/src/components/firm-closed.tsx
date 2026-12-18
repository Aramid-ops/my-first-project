// SPEC §120, §176. 📦 Պահեստի կանոնները (լռելյայն բաց)՝ «Թույլտվություններ» էջում, «📦 Պահեստ» խմբում
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import type { Firm } from '@/lib/types';
import { Card, styles } from '@/lib/ui';

const KEYS: { key: string; label: string; hint: string }[] = [
  { key: 'warehouse_new_product', label: 'Ավելացնում է նոր ապրանք', hint: '«➕ Նոր ապրանք» պահեստում' },
  { key: 'warehouse_undo', label: 'Չեղարկում է մուտքը / դուրսգրումը', hint: '↺ 48 ժամվա ընթացքում' },
  { key: 'warehouse_count', label: 'Ինքն է սկսում գույքագրում', hint: 'փակ՝ միայն ձեր պահանջով' },
];

export function FirmClosed({ firm }: { firm: Firm }) {
  const { patch } = useStore();
  const [err, setErr] = useState<string | null>(null);
  const closed = firm.closed ?? [];
  const put = (v: string[]) => patch((d) => ({ firms: d.firms.map((f) => (f.id === firm.id ? { ...f, closed: v } : f)) }));
  const toggle = async (key: string, open: boolean) => {
    const before = closed;
    setErr(null);
    put(open ? closed.filter((k) => k !== key) : [...closed, key]);
    const { error } = await supabase.rpc('set_firm_closed', { p_key: key, p_closed: !open });
    if (error) {
      put(before);
      setErr(error.message);
    }
  };
  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.muted}>{t('Պահեստի բոլոր աշխատողների համար։ Մուտք/դուրսգրում՝ «📦 Պահեստ» թույլտվությամբ (նրանց բաժնի վրա)։')}</Text>
      {KEYS.map((k) => (
        <View key={k.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.body}>{t(k.label)}</Text>
            <Text style={styles.muted}>{t(k.hint)}</Text>
          </View>
          <Switch value={!closed.includes(k.key)} onValueChange={(v) => void toggle(k.key, v)} />
        </View>
      ))}
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
    </Card>
  );
}
