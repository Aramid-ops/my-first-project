// SPEC §65, §93 (ըստ պատվերի օրվա, ✓ առաքվածների թիվ, պատվերների ցանկ). 📊 Հաշվետվություն՝ ժամանակահատվածով. խանութ՝ ըստ մատակարարների; ղեկավար/ներքին աշխատող՝ ֆիրման
// (մենեջերներ, խանութներ, գծեր); մենեջեր՝ իր խանութները + ամսվա պլան; վարորդ՝ իր առաքումները։
// 🖨 Տպել / PDF (կայքում), ⬇️ Excel (CSV)։ Ղեկավարն ու մենեջերը ընտրում են, երբ ստանալ ինքնաշխատ ամփոփումը։
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Share, Text, TextInput, View } from 'react-native';

import { RefreshScroll } from '@/components/refresh-scroll';
import { PeriodPicker, presetRange, type Range } from '@/components/period-picker';
import { formatAmd, toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Pill, Screen, styles, Title } from '@/lib/ui';

type Row = { name: string; orders: number; ordered: number; delivered: number; paid?: number; debt?: number; plan?: number | null };
type Group = { title: string; money: boolean; rows: Row[] };
type Report = {
  scope: 'shop' | 'firm' | 'manager' | 'driver';
  title: string;
  totals: { orders: number; ordered: number; delivered: number; delivered_count?: number; paid: number; debt: number };
  groups: Group[];
  list?: { id: string; shop: string; firm: string; status: string; amt: number; at: string }[];
  plan?: { amount: number; done: number } | null;
  can_plan?: boolean;
  employee_id?: string;
};
type Freq = 'day' | 'week' | 'month' | 'off';

const n = (v: unknown) => Number(v ?? 0);
const WD = ['', 'երկ', 'երք', 'չրք', 'հնգ', 'ուրբ', 'շբթ', 'կիր'];

/** Excel (CSV՝ UTF-8 BOM-ով, որ հայերենը ճիշտ բացվի) */
function toCsv(r: Report, from: string, to: string): string {
  const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [[r.title, `${from} — ${to}`].map(q).join(','), ''];
  lines.push(['Պատվեր', 'Պատվիրված ֏', 'Առաքված ֏', 'Վճարված ֏', 'Պարտք ֏'].map(q).join(','));
  lines.push([r.totals.orders, r.totals.ordered, r.totals.delivered, r.totals.paid, r.totals.debt].map(q).join(','));
  for (const g of r.groups) {
    lines.push('', q(g.title));
    lines.push(['Անուն', 'Պատվեր', 'Պատվիրված ֏', 'Առաքված ֏', ...(g.money ? ['Վճարված ֏', 'Պարտք ֏'] : []), ...(g.rows.some((x) => x.plan) ? ['Պլան ֏'] : [])].map(q).join(','));
    for (const x of g.rows) lines.push([x.name, x.orders, x.ordered, x.delivered, ...(g.money ? [x.paid, x.debt] : []), ...(g.rows.some((y) => y.plan) ? [x.plan ?? ''] : [])].map(q).join(','));
  }
  return '﻿' + lines.join('\n');
}

export default function Reports() {
  const s = useStore();
  const params = useLocalSearchParams<{ from?: string; to?: string; q?: string }>();
  const [range, setRange] = useState<Range>(params.from && params.to ? { from: params.from, to: params.to } : presetRange('today'));
  const { from, to } = range;
  const [rep, setRep] = useState<Report | null | undefined>(undefined);
  const [showList, setShowList] = useState(!!params.q);
  // §103. որոնում՝ խանութով (խանութի մոտ՝ մատակարարով), ցանկը՝ 30-ական
  const [q, setQ] = useState(params.q ?? '');
  const [limit, setLimit] = useState(30);
  const [planInput, setPlanInput] = useState('');
  const [plans, setPlans] = useState<Record<string, string>>({});
  const [freq, setFreq] = useState<{ freq: Freq; weekday: number; monthday: number; hour: number } | null>(null);
  const [msg, setMsg] = useState('');
  const [tick, setTick] = useState(0);

  const me = s.session?.kind === 'employee' ? s.employees.find((e) => e.id === (s.session as { employeeId: string }).employeeId) : undefined;
  const isAdmin = me?.role === 'admin';
  const getsAuto = me?.role === 'admin' || me?.role === 'manager';
  const managers = isAdmin ? s.employees.filter((e) => e.firmId === me.firmId && e.role === 'manager' && e.active !== false && !e.pending) : [];
  const month = `${to.slice(0, 7)}-01`;

  useEffect(() => {
    let live = true;
    supabase.rpc('report_summary', { p_from: from, p_to: to }).then(({ data }) => {
      if (live) setRep((data as Report | null) ?? null);
    });
    return () => {
      live = false;
    };
  }, [from, to, tick]);

  useEffect(() => {
    if (!getsAuto) return;
    let live = true;
    supabase.from('report_settings').select('freq, weekday, monthday, hour').maybeSingle().then(({ data }) => {
      if (live) setFreq((data as typeof freq) ?? { freq: 'month', weekday: 1, monthday: 1, hour: 9 });
    });
    return () => {
      live = false;
    };
  }, [getsAuto]);

  useEffect(() => {
    if (!isAdmin) return;
    let live = true;
    supabase.from('manager_plans').select('employee_id, amount').eq('month', month).then(({ data }) => {
      if (live) setPlans(Object.fromEntries(((data ?? []) as { employee_id: string; amount: number }[]).map((x) => [x.employee_id, String(Math.round(x.amount))])));
    });
    return () => {
      live = false;
    };
  }, [isAdmin, month]);

  const savePlan = async (employeeId: string, value: string) => {
    const { error } = await supabase.rpc('set_plan', { p_employee: employeeId, p_month: month, p_amount: Number(value.replace(/\D/g, '')) || 0 });
    setMsg(error ? error.message : '✓ Պլանը պահպանված է');
    setTick((x) => x + 1);
  };
  const saveFreq = async (next: NonNullable<typeof freq>) => {
    setFreq(next);
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    const { error } = await supabase.from('report_settings').upsert({ user_id: uid, ...next });
    setMsg(error ? error.message : '✓ Կարգավորումը պահպանված է');
  };
  const exportCsv = async () => {
    if (!rep) return;
    const csv = toCsv(rep, from, to);
    if (Platform.OS === 'web') {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      a.download = `hashvetvutyun-${from}-${to}.csv`;
      a.click();
    } else {
      await Share.share({ message: csv });
    }
  };

  const T = rep?.totals;
  const at = (iso: string) => { const d = new Date(iso); return `${toISODate(d).split('-').reverse().slice(0, 2).join('.')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={rep?.title}>📊 Հաշվետվություն</Title>
      </View>
      <RefreshScroll onRefresh={() => setTick((x) => x + 1)} style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <PeriodPicker value={range} onChange={setRange} />
        {rep === undefined ? <Text style={styles.muted}>Բեռնվում է…</Text> : null}
        {rep === null ? <Text style={styles.muted}>Հաշվետվություն չկա</Text> : null}

        {rep && T ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Պատվերների ցանկը" onPress={() => setShowList(!showList)}
                style={[styles.card, { flexGrow: 1, minWidth: '100%', gap: 2, padding: 12, borderColor: showList ? colors.primary : colors.border }]}>
                <Text style={styles.muted}>Պատվեր · սեղմեք՝ ցանկը {showList ? '▴' : '▾'}</Text>
                <Text style={[styles.strong, { fontSize: 17 }]}>
                  📦 {T.orders} · <Text style={{ color: colors.primaryText }}>✓ {n(T.delivered_count)} առաքված</Text> · ⏳ {T.orders - n(T.delivered_count)} դեռ ոչ
                </Text>
              </Pressable>
              {[
                { l: 'Պատվիրված', v: formatAmd(n(T.ordered)) },
                { l: 'Առաքված', v: formatAmd(n(T.delivered)) },
                ...(rep.scope !== 'driver' ? [{ l: 'Վճարված', v: formatAmd(n(T.paid)) }, { l: 'Պարտք (հիմա)', v: formatAmd(n(T.debt)) }] : []),
              ].map((x) => (
                <View key={x.l} style={[styles.card, { flexGrow: 1, minWidth: '30%', gap: 2, padding: 12 }]}>
                  <Text style={styles.muted}>{x.l}</Text>
                  <Text style={[styles.strong, { fontSize: 17 }]}>{x.v}</Text>
                </View>
              ))}
            </View>

            {showList ? (() => {
              const needle = q.trim().toLowerCase();
              const found = (rep.list ?? []).filter((o) => !needle || (rep.scope === 'shop' ? o.firm : o.shop).toLowerCase().includes(needle));
              let lastDay = '';
              return (
                <Card style={{ gap: 6 }}>
                  <TextInput accessibilityLabel="Փնտրել" value={q} onChangeText={(v) => { setQ(v); setLimit(30); }} placeholder={rep.scope === 'shop' ? '🔎 Փնտրել մատակարար' : '🔎 Փնտրել խանութ'}
                    placeholderTextColor={colors.textMuted} importantForAutofill="no"
                    style={{ minHeight: 44, borderWidth: 1.5, borderColor: colors.dark, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text, fontSize: 15 }} />
                  {needle ? <Text style={styles.muted}>Գտնվեց {found.length} պատվեր · ✓ {found.filter((o) => o.status === 'delivered').length} առաքված</Text> : null}
                  {!found.length ? <Text style={styles.muted}>Պատվեր չկա</Text> : null}
                  {found.slice(0, limit).map((o) => {
                    const d = toISODate(new Date(o.at));
                    const head = d !== lastDay;
                    lastDay = d;
                    return (
                      <View key={o.id}>
                        {head ? <Text style={[styles.muted, { fontWeight: '800', marginTop: 6 }]}>{d.split('-').reverse().join('.')}</Text> : null}
                        <Pressable accessibilityRole={rep.scope === 'driver' ? undefined : 'button'} disabled={rep.scope === 'driver'} onPress={() => router.push(rep.scope === 'shop' ? `/shop/order/${o.id}` : `/firm/order/${o.id}`)}
                          style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                          <View style={{ flex: 1, gap: 2 }}>
                            <Text style={[styles.body, { fontWeight: '700' }]} numberOfLines={1}>{rep.scope === 'shop' ? o.firm : o.shop}</Text>
                            <Text style={styles.muted}>{at(o.at).split(' ')[1]}{rep.scope !== 'driver' ? ` · ${formatAmd(n(o.amt))}` : ''}</Text>
                          </View>
                          {o.status === 'delivered' ? <Pill text="✓ Առաքված" /> : <Pill tone="warn" text="⏳ Դեռ չի առաքվել" />}
                          {rep.scope !== 'driver' ? <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text> : null}
                        </Pressable>
                      </View>
                    );
                  })}
                  {found.length > limit ? <Button kind="outline" label={`Ցույց տալ ավելին (${found.length - limit})`} onPress={() => setLimit(limit + 30)} /> : null}
                  {(rep.list?.length ?? 0) >= 2000 ? <Text style={styles.muted}>Ցույց են տրված վերջին 2000 պատվերը. ավելի հինը՝ փոքրացրեք ժամանակահատվածը</Text> : null}
                </Card>
              );
            })() : null}

            {rep.scope === 'manager' ? (
              <Card style={{ gap: 8 }}>
                <Text style={styles.strong}>🎯 Ամսվա պլան</Text>
                {rep.plan ? (
                  <>
                    <Text style={styles.body}>{formatAmd(n(rep.plan.done))} / {formatAmd(n(rep.plan.amount))} · {Math.round((n(rep.plan.done) / Math.max(1, n(rep.plan.amount))) * 100)}%</Text>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.border, overflow: 'hidden' }}>
                      <View style={{ height: 8, width: `${Math.min(100, (n(rep.plan.done) / Math.max(1, n(rep.plan.amount))) * 100)}%`, backgroundColor: colors.primary }} />
                    </View>
                  </>
                ) : <Text style={styles.muted}>Պլան դեռ չկա{rep.can_plan ? '' : '. այն դնում է ղեկավարը'}</Text>}
                {rep.can_plan && rep.employee_id ? (
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <TextInput accessibilityLabel="Իմ պլանը" placeholder="Գումար ֏" placeholderTextColor={colors.textMuted} keyboardType="number-pad" value={planInput}
                      onChangeText={(v) => setPlanInput(v.replace(/\D/g, ''))}
                      style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text }} />
                    <Button label="Պահպանել" onPress={() => savePlan(rep.employee_id!, planInput)} />
                  </View>
                ) : null}
              </Card>
            ) : null}

            {rep.groups.map((g) => (
              <Card key={g.title} style={{ gap: 6 }}>
                <Text style={styles.strong}>{g.title}</Text>
                {g.rows.length === 0 ? <Text style={styles.muted}>Չկա</Text> : null}
                {g.rows.map((x) => (
                  <View key={x.name} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, gap: 2 }}>
                    <Text style={[styles.body, { fontWeight: '700' }]} numberOfLines={1}>{x.name}</Text>
                    <Text style={styles.muted}>
                      {x.orders} պատվեր · {formatAmd(n(x.ordered))} · առաքված {formatAmd(n(x.delivered))}
                      {g.money ? ` · վճարված ${formatAmd(n(x.paid))} · պարտք ${formatAmd(n(x.debt))}` : ''}
                      {x.plan ? ` · 🎯 ${Math.round((n(x.delivered) / n(x.plan)) * 100)}% (${formatAmd(n(x.plan))})` : ''}
                    </Text>
                  </View>
                ))}
              </Card>
            ))}

            <View style={{ flexDirection: 'row', gap: 8 }}>
              {Platform.OS === 'web' ? <Button kind="outline" label="🖨 Տպել / PDF" onPress={() => window.print()} style={{ flex: 1 }} /> : null}
              <Button kind="outline" label="⬇️ Excel" onPress={exportCsv} style={{ flex: 1 }} />
            </View>
          </>
        ) : null}

        {isAdmin && managers.length ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.strong}>🎯 Մենեջերների պլանը · {month.slice(0, 7)}</Text>
            {managers.map((m) => (
              <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>{m.name}</Text>
                <TextInput accessibilityLabel={`Պլան՝ ${m.name}`} placeholder="֏" placeholderTextColor={colors.textMuted} keyboardType="number-pad"
                  value={plans[m.id] ?? ''} onChangeText={(v) => setPlans({ ...plans, [m.id]: v.replace(/\D/g, '') })}
                  onBlur={() => savePlan(m.id, plans[m.id] ?? '')}
                  style={{ width: 130, minHeight: 40, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text, textAlign: 'right' }} />
              </View>
            ))}
            <Text style={styles.muted}>Գրեք գումարը. պահպանվում է դաշտից դուրս գալիս</Text>
          </Card>
        ) : null}

        {getsAuto && freq ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.strong}>🔔 Ինքնաշխատ հաշվետվություն հեռախոսին</Text>
            <Text style={styles.muted}>Ձեր ընտրած ժամին հեռախոսին կգա կարճ ծանուցում՝ ձեր օրվա (շաբաթվա, ամսվա) պատվերների, առաքվածի, վճարվածի և պարտքի ամփոփումով։ Սեղմելով՝ կբացվի ամբողջական հաշվետվությունը։ Աշխատում է միայն հավելվածում (ոչ կայքում)։</Text>
            <Chips options={[{ value: 'day', label: 'Ամեն օր' }, { value: 'week', label: 'Ամեն շաբաթ' }, { value: 'month', label: 'Ամեն ամիս' }, { value: 'off', label: 'Չուղարկել' }]}
              value={freq.freq} onChange={(v) => saveFreq({ ...freq, freq: v as Freq })} />
            {freq.freq === 'week' ? (
              <Chips options={WD.slice(1).map((w, i) => ({ value: String(i + 1), label: w }))} value={String(freq.weekday)} onChange={(v) => saveFreq({ ...freq, weekday: Number(v) })} />
            ) : null}
            {freq.freq === 'month' ? (
              <Chips options={[1, 5, 10, 15, 20, 25, 28].map((d) => ({ value: String(d), label: `${d}-ին` }))} value={String(freq.monthday)} onChange={(v) => saveFreq({ ...freq, monthday: Number(v) })} />
            ) : null}
            {freq.freq !== 'off' ? (
              <Chips options={[8, 9, 12, 18, 20, 22].map((h) => ({ value: String(h), label: `${h}:00` }))} value={String(freq.hour)} onChange={(v) => saveFreq({ ...freq, hour: Number(v) })} />
            ) : null}
          </Card>
        ) : null}
        {msg ? <Text style={{ color: colors.primaryText, textAlign: 'center' }}>{msg}</Text> : null}
      </RefreshScroll>
    </Screen>
  );
}
