// SPEC §105. 🎯 Ամսվա պլան («👤 Ես»-ի ներքևից). ղեկավար՝ ամեն մենեջերի պլանը (գումար) և կատարվածը;
// մենեջեր՝ իր պլանը և կատարվածը, ղեկավար չունեցող ֆիրմայում՝ ինքն է դնում։ Տվյալները՝ report_summary (ամսվա սկզբից այսօր)։
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { RefreshScroll } from '@/components/refresh-scroll';
import { formatAmd, toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';
import {  thin, big } from '@/components/thin';
import { HelpBox } from '@/components/guide';

type Rep = {
  groups: { title: string; rows: { id?: string; delivered: number }[] }[];
  plan?: { amount: number; done: number } | null;
  can_plan?: boolean;
  employee_id?: string;
};
const n = (v: unknown) => Number(v ?? 0);

function Bar({ done, amount }: { done: number; amount: number }) {
  const pct = Math.round((done / Math.max(1, amount)) * 100);
  return (
    <View style={{ gap: 4 }}>
      <Text style={styles.body}><Text style={{ fontSize: 18, fontWeight: '300' }}>{formatAmd(done)}</Text> / {formatAmd(amount)} · <Text style={{ color: colors.primaryText }}>{pct}%</Text></Text>
      <View style={{ height: 3, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' }}>
        <View style={{ height: 3, width: `${Math.min(100, pct)}%`, backgroundColor: colors.primaryText }} />
      </View>
    </View>
  );
}

export default function PlanPage() {
  const { session, employees } = useStore();
  const [now] = useState(() => new Date());
  const today = toISODate(now);
  const month = `${today.slice(0, 7)}-01`;
  const [rep, setRep] = useState<Rep | null>(null);
  const [plans, setPlans] = useState<Record<string, string>>({});
  const [mine, setMine] = useState('');
  const [msg, setMsg] = useState('');
  const [tick, setTick] = useState(0);
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const isAdmin = me?.role === 'admin';

  useEffect(() => {
    let live = true;
    supabase.rpc('report_summary', { p_from: month, p_to: today }).then(({ data }) => {
      if (live) setRep((data as Rep | null) ?? null);
    });
    if (isAdmin) {
      supabase.from('manager_plans').select('employee_id, amount').eq('month', month).then(({ data }) => {
        if (live) setPlans(Object.fromEntries(((data ?? []) as { employee_id: string; amount: number }[]).map((x) => [x.employee_id, String(Math.round(x.amount))])));
      });
    }
    return () => {
      live = false;
    };
  }, [month, today, isAdmin, tick]);

  if (!me || (me.role !== 'admin' && me.role !== 'manager')) return <Redirect href="/" />;
  const managers = isAdmin ? employees.filter((e) => e.firmId === me.firmId && e.role === 'manager' && e.active !== false && !e.pending) : [];
  const byManager = rep?.groups.find((g) => g.title === 'Ըստ մենեջերների')?.rows ?? [];
  const save = async (employeeId: string, value: string) => {
    const { error } = await supabase.rpc('set_plan', { p_employee: employeeId, p_month: month, p_amount: Number(value.replace(/\D/g, '')) || 0 });
    setMsg(error ? error.message : t('✓ Պլանը պահպանված է'));
    setTick((x) => x + 1);
  };
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/account'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t('{a}.{b} · առաքված պատվերներով', { a: month.slice(5, 7), b: month.slice(0, 4) })}>{t('🎯 Ամսվա պլան')}</Title>
      </View>
      <RefreshScroll onRefresh={() => setTick((x) => x + 1)} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <HelpBox id="plan" />
        {rep === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}

        {isAdmin ? (
          <Card style={{ ...thin(), gap: 10 }}>
            {!managers.length ? <Text style={styles.muted}>{t('Մենեջեր դեռ չկա')}</Text> : null}
            {managers.map((m) => {
              const amount = n(plans[m.id]);
              const done = n(byManager.find((r) => r.id === m.id)?.delivered);
              return (
                <View key={m.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[big(), { flex: 1 }]} numberOfLines={1}>{m.name}</Text>
                    <TextInput accessibilityLabel={t('Պլան՝ {a}', { a: m.name })} placeholder="֏" placeholderTextColor={colors.textMuted} keyboardType="number-pad"
                      value={plans[m.id] ?? ''} onChangeText={(v) => setPlans({ ...plans, [m.id]: v.replace(/\D/g, '') })}
                      onBlur={() => save(m.id, plans[m.id] ?? '')} style={[input, { width: 130, minHeight: 40, textAlign: 'right' }]} />
                  </View>
                  {amount ? <Bar done={done} amount={amount} /> : <Text style={styles.muted}>{t('Պլան չկա · առաքված {a}', { a: formatAmd(done) })}</Text>}
                </View>
              );
            })}
            <Text style={styles.muted}>{t('Գրեք գումարը. պահպանվում է դաշտից դուրս գալիս')}</Text>
          </Card>
        ) : rep ? (
          <Card style={{ ...thin(), gap: 8 }}>
            {rep.plan ? <Bar done={n(rep.plan.done)} amount={n(rep.plan.amount)} /> : <Text style={styles.muted}>{t('Պլան դեռ չկա{a}', { a: rep.can_plan ? '' : t('. այն դնում է ղեկավարը') })}</Text>}
            {rep.can_plan && rep.employee_id ? (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput accessibilityLabel={t("Իմ պլանը")} placeholder={t("Գումար ֏")} placeholderTextColor={colors.textMuted} keyboardType="number-pad" value={mine}
                  onChangeText={(v) => setMine(v.replace(/\D/g, ''))} style={[input, { flex: 1 }]} />
                <Button label={t("Պահպանել")} onPress={() => save(rep.employee_id!, mine)} />
              </View>
            ) : null}
          </Card>
        ) : null}
        {msg ? <Text style={{ color: colors.primaryText, textAlign: 'center' }}>{msg}</Text> : null}
      </RefreshScroll>
    </Screen>
  );
}
