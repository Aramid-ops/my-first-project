// SPEC §120. 🔒 Ղեկավար՝ «ինչ կարող եք փակել» (լռելյայն ամեն ինչ բաց է)
import { useState } from 'react';
import { Switch, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import type { Firm } from '@/lib/types';
import { Card, styles } from '@/lib/ui';

const KEYS: { key: string; label: string; hint: string }[] = [
  { key: 'manager_invite', label: 'Մենեջերները հրավիրում են աշխատողներ', hint: 'փակ՝ միայն դուք' },
  { key: 'warehouse_new_product', label: 'Պահեստը ավելացնում է նոր ապրանք', hint: '«➕ Նոր ապրանք» պահեստում' },
  { key: 'warehouse_undo', label: 'Պահեստը չեղարկում է մուտքը / դուրսգրումը', hint: '↺ 48 ժամվա ընթացքում' },
  { key: 'warehouse_count', label: 'Պահեստը ինքն է սկսում գույքագրում', hint: 'փակ՝ միայն ձեր պահանջով' },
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
      <Text style={styles.strong}>🔒 Ինչ կարող եք փակել</Text>
      <Text style={styles.muted}>Ամեն ինչ բաց է։ Անջատեք այն, ինչ չեք ուզում, որ անեն։</Text>
      {KEYS.map((k) => (
        <View key={k.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.body}>{k.label}</Text>
            <Text style={styles.muted}>{k.hint}</Text>
          </View>
          <Switch value={!closed.includes(k.key)} onValueChange={(v) => void toggle(k.key, v)} />
        </View>
      ))}
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
    </Card>
  );
}
