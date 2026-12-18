// SPEC §67. ↩️ Վերադարձներ՝ պահեստում. վարորդի բերած ապրանքը (վերադարձ կամ փոխարինում) → «✓ Ընդունել» մաս-մաս՝
// լավը մտնում է պահեստ, խոտանը՝ ոչ։ Պարտքի վրա չի ազդում։
import { t } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { formatDayTime } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';

type Ret = { late?: boolean; issue_id: string; product: string; unit: string; qty: number; shop: string; driver: string | null; note: string | null; is_return: boolean; since: string };
const q = (v: unknown) => String(Number(v ?? 0));
const num = (v: string) => Number(v.replace(',', '.'));

export function ReturnsPanel({ onDone }: { onDone: () => void }) {
  const [list, setList] = useState<Ret[]>([]);
  const [tick, setTick] = useState(0);
  const [bad, setBad] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    supabase.rpc('pending_returns').then(({ data }) => {
      // 24 ժամից ավելի սպասողները՝ նշանով
      const now = Date.now();
      if (live) setList(((data ?? []) as Ret[]).map((r) => ({ ...r, late: now - new Date(r.since).getTime() > 86400000 })));
    });
    return () => {
      live = false;
    };
  }, [tick]);

  if (!list.length && !msg) return null;

  const receive = async (r: Ret) => {
    const b = bad[r.issue_id] ? num(bad[r.issue_id]) : 0;
    if (!(b >= 0) || b > Number(r.qty)) return setMsg(t('Խոտանը՝ 0-ից {a}', { a: q(r.qty) }));
    setBusy(r.issue_id);
    const { error } = await supabase.rpc('receive_return', { p_issue: r.issue_id, p_good: Number(r.qty) - b, p_bad: b });
    setBusy(null);
    setMsg(error ? error.message : t('✓ Ընդունված է'));
    if (error) return;
    setTick((t) => t + 1);
    onDone();
  };

  return (
    <Card style={{ gap: 8, borderColor: list.length ? colors.warnText : colors.border }}>
      <Text style={styles.strong}>{t('↩️ Վերադարձներ ({a})', { a: list.length })}</Text>
      <Text style={styles.muted}>{t('Վարորդը բերել է։ Ստուգեք և ընդունեք. լավը կմտնի պահեստ, խոտանը՝ ոչ։')}</Text>
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
      {list.map((r) => {
        const b = bad[r.issue_id] ? num(bad[r.issue_id]) : 0;
        const good = Number(r.qty) - (b >= 0 ? b : 0);
        const late = !!r.late;
        return (
          <View key={r.issue_id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, gap: 6 }}>
            <Text style={styles.body}>
              <Text style={styles.strong}>{r.product} × {q(r.qty)} {t(r.unit ?? '')}</Text> · {r.is_return ? t('↩️ վերադարձ') : t('🔄 փոխարինում')}
            </Text>
            <Text style={[styles.muted, late ? { color: colors.warnText } : null]}>
              {r.shop}{r.driver ? t(' · վարորդ՝ {a}', { a: r.driver }) : ''} · {formatDayTime(r.since)}{late ? t(' · ⚠️ 24 ժամից ավելի') : ''}{r.note ? ` · ${r.note}` : ''}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.muted}>{t('🗑 Խոտան')}</Text>
              <TextInput
                accessibilityLabel={t('{a}, խոտան', { a: r.product })}
                placeholder="0"
                placeholderTextColor={colors.textMuted}
                value={bad[r.issue_id] ?? ''}
                onChangeText={(v) => setBad((x) => ({ ...x, [r.issue_id]: v.replace(/[^\d.,]/g, '') }))}
                keyboardType="decimal-pad"
                style={{ width: 70, minHeight: 40, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 10, textAlign: 'right', backgroundColor: colors.card, color: colors.text, fontSize: 15 }}
              />
              <View style={{ flex: 1 }}>
                <Button label={busy === r.issue_id ? '…' : t('✓ Ընդունել {a}', { a: q(good) })} disabled={!!busy || !(good >= 0)} onPress={() => receive(r)} />
              </View>
            </View>
          </View>
        );
      })}
    </Card>
  );
}
