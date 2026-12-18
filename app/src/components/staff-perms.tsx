// §211. 🔐 Թույլտվություններ (գնորդի բիզնեսի տնօրեն). ամեն աշխատողի համար՝ ինչ կարող է անել. բազան էլ է ստուգում (biz_can)
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { head, thin } from '@/components/thin';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Card, MultiChips, styles } from '@/lib/ui';

const PERMS = [
  ['debts', '💳 Պարտքեր, քաղվածք'],
  ['pay', '💰 «Վճարել եմ»'],
  ['reports', '📊 Հաշվետվություն'],
  ['order', '🛒 Պատվեր'],
  ['count', '📋 Գույքագրման փակում'],
  ['join', '🤝 Նոր մատակարար'],
] as const;
const role = { accountant: '🧮 Հաշվետար', storekeeper: '🗝 Պահեստապետ', worker: '👤 Աշխատող' } as const;

type Person = { id: string; role: keyof typeof role; name: string | null; person_code: string | null; perms?: string[]; place?: string };

export function StaffPerms({ staff, onSaved }: { staff: Person[]; onSaved: () => void }) {
  const [err, setErr] = useState<string | null>(null);
  if (!staff.length) return null;
  const save = async (x: Person, labels: string[]) => {
    const keys = PERMS.filter(([, l]) => labels.includes(t(l))).map(([k]) => k);
    const { error } = await supabase.rpc('set_staff_perms', { p_staff: x.id, p_perms: keys });
    setErr(error ? t(error.message) : null);
    if (!error) onSaved();
  };
  return (
    <Card style={{ ...thin(), gap: 12 }}>
      <Text style={head()}>{t('🔐 Թույլտվություններ')}</Text>
      <Text style={styles.muted}>{t('Ով ինչ կարող է անել. տնօրենը՝ միշտ ամեն ինչ')}</Text>
      {staff.map((x) => (
        <View key={x.id} style={{ gap: 6 }}>
          <Text style={styles.body}>{`${t(role[x.role])} · ${x.name ?? x.person_code ?? ''}${x.place ? ` · ${x.place}` : ''}`}</Text>
          <MultiChips options={PERMS.map(([, l]) => t(l))} value={PERMS.filter(([k]) => x.perms?.includes(k)).map(([, l]) => t(l))} onChange={(v) => save(x, v)} />
        </View>
      ))}
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
    </Card>
  );
}
