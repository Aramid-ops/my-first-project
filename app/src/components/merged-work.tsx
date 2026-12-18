// SPEC §64. Տնօրենը՝ մենեջերի աշխատանքը ֆիրմային միանալուց առաջ (նրա նախկին ճյուղի պատվերները, չեն փոխվում)
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatAmd, formatDayTime } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { styles } from '@/lib/ui';

type Row = { id: string; created_at: string; status: string; shop_name: string; firm_name: string; total: number };
const statusName: Record<string, string> = { sent: 'նոր', accepted: 'ընդունված', preparing: 'պատրաստվում է', on_the_way: 'ճանապարհին', delivered: 'առաքված', returned: 'վերադարձ' };

export function MergedWork({ employeeId }: { employeeId: string }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [open, setOpen] = useState(false);
  const toggle = async () => {
    if (!open && rows === null) {
      const { data } = await supabase.rpc('merged_orders', { p_employee: employeeId });
      setRows((data as Row[] | null) ?? []);
    }
    setOpen(!open);
  };
  const sum = (rows ?? []).reduce((n, r) => n + Number(r.total), 0);
  return (
    <View style={{ gap: 4 }}>
      <Pressable accessibilityRole="button" onPress={toggle} hitSlop={6}>
        <Text style={{ color: colors.primaryText, fontSize: 13, fontWeight: '400' }}>{t('📜 Աշխատանքը միանալուց առաջ {a}', { a: open ? '▴' : '▾' })}</Text>
      </Pressable>
      {open && rows ? (
        rows.length === 0 ? <Text style={styles.muted}>{t('Չկա')}</Text> : (
          <>
            <Text style={styles.muted}>{t('{a} պատվեր · {b} · «{c}»', { a: rows.length, b: formatAmd(sum), c: rows[0].firm_name })}</Text>
            {rows.slice(0, 30).map((r) => (
              <Text key={r.id} style={styles.muted} numberOfLines={1}>
                {formatDayTime(r.created_at)} · {r.shop_name} · {formatAmd(Number(r.total))} · {t(statusName[r.status] ?? r.status)}
              </Text>
            ))}
          </>
        )
      ) : null}
    </View>
  );
}
