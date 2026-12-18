// 📊 Տնօրենի ամփոփում (SPEC §76). բոլոր ճյուղերի պատվերները մեկ էջում՝ ով, ինչ, որտեղից. ֆիլտր՝ ըստ ճյուղի և ժամանակի
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { PeriodPicker, presetRange, type Range } from '@/components/period-picker';
import { formatAmd } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { shopStatusLabel, type OrderStatus } from '@/lib/types';
import { Card, Screen, styles } from '@/lib/ui';
import { cap, PageHead, StatRow, thin, big } from '@/components/thin';
import { useStore } from '@/lib/store';

type Row = { order_id: string; created_at: string; place_id: string; place: string; warehouse: boolean; firm: string; who: string | null; status: OrderStatus; amount: number; items: number };

const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (d: string) => { const t = new Date(d); return `${pad(t.getDate())}.${pad(t.getMonth() + 1)} ${pad(t.getHours())}:${pad(t.getMinutes())}`; };
const OPEN: OrderStatus[] = ['sent', 'accepted', 'preparing', 'on_the_way'];

export default function BusinessOverview() {
  useStore(); // §205. թեմա/լեզու փոխելիս՝ վերանկարվի
  const { b } = useLocalSearchParams<{ b: string }>();
  const [range, setRange] = useState<Range>(presetRange('month'));
  const [place, setPlace] = useState('all');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!b) return;
    let alive = true;
    supabase.rpc('business_overview', { p_business: b, p_from: range.from, p_to: range.to }).then(({ data, error }) => {
      if (!alive) return;
      setErr(error?.message ?? null);
      setRows(((data ?? []) as Row[]).map((r) => ({ ...r, amount: Number(r.amount) })));
    });
    return () => { alive = false; };
  }, [b, range]);

  const places = useMemo(() => {
    const m = new Map<string, { id: string; name: string; warehouse: boolean; count: number; sum: number; open: number }>();
    for (const r of rows ?? []) {
      const p = m.get(r.place_id) ?? { id: r.place_id, name: r.place, warehouse: r.warehouse, count: 0, sum: 0, open: 0 };
      p.count += 1;
      if (r.status !== 'returned') p.sum += r.amount;
      if (OPEN.includes(r.status)) p.open += 1;
      m.set(r.place_id, p);
    }
    return [...m.values()].sort((x, y) => y.sum - x.sum);
  }, [rows]);
  const shown = (rows ?? []).filter((r) => place === 'all' || r.place_id === place);
  const total = places.reduce((a, p) => a + p.sum, 0);

  return (
    <Screen>
      <PageHead title={t("Ամփոփում")} sub={t("Բոլոր ճյուղերի պատվերները")} onBack={() => (router.canGoBack() ? router.back() : router.replace('/business'))} />
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <PeriodPicker value={range} onChange={setRange} />
        {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
        {rows === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
        {rows && !rows.length ? <Text style={styles.muted}>{t('Այս ժամանակահատվածում պատվեր չկա։')}</Text> : null}

        {places.length ? (
          <StatRow side="shop" items={[
            { label: t('գումար'), value: formatAmd(total), color: colors.brandText },
            { label: t('պատվեր'), value: String(rows?.length ?? 0) },
            { label: t('բաց'), value: String(places.reduce((a, p) => a + p.open, 0)), color: colors.primaryText },
          ]} />
        ) : null}
        {places.length ? (
          <Card style={{ ...thin(), gap: 8 }}>
            <Text style={cap()}>{t('ԸՍՏ ՃՅՈՒՂԵՐԻ')}</Text>
            {places.map((p) => (
              <Pressable key={p.id} accessibilityRole="button" onPress={() => setPlace(place === p.id ? 'all' : p.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, opacity: place === 'all' || place === p.id ? 1 : 0.45 }}>
                <Text style={[styles.body, { flex: 1 }]}>{p.warehouse ? '📦' : '🏪'} {p.name}</Text>
                <Text style={styles.muted}>{t('{a} պատվեր{b}', { a: p.count, b: p.open ? t(' · {a} բաց', { a: p.open }) : '' })}</Text>
                <Text style={{ minWidth: 90, textAlign: 'right', fontSize: 16, fontWeight: '300', color: colors.text }}>{formatAmd(p.sum)}</Text>
              </Pressable>
            ))}
            {place !== 'all' ? <Text style={{ color: colors.primaryText }} onPress={() => setPlace('all')}>{t('× Ցույց տալ բոլոր ճյուղերը')}</Text> : null}
          </Card>
        ) : null}

        {shown.map((r) => (
          <Card key={r.order_id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Text style={[big(), { flex: 1 }]} numberOfLines={1}>{r.firm}</Text>
              <Text style={{ fontSize: 17, fontWeight: '300', color: colors.text }}>{formatAmd(r.amount)}</Text>
            </View>
            <Text style={styles.muted}>
              {r.warehouse ? '📦' : '🏪'} {r.place} · 👤 {r.who ?? '—'} · {t('{n} ապրանք', { n: r.items })}
            </Text>
            <Text style={{ fontSize: 12, color: OPEN.includes(r.status) ? colors.primaryText : colors.textMuted }}>
              {fmt(r.created_at)} · {shopStatusLabel[r.status] ?? r.status}
            </Text>
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
