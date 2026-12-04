// 📊 Տնօրենի ամփոփում (SPEC §76). բոլոր ճյուղերի պատվերները մեկ էջում՝ ով, ինչ, որտեղից. ֆիլտր՝ ըստ ճյուղի և ժամանակի
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { formatAmd } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { shopStatusLabel, type OrderStatus } from '@/lib/types';
import { Card, Chips, Screen, styles, Title } from '@/lib/ui';

type Row = { order_id: string; created_at: string; place_id: string; place: string; warehouse: boolean; firm: string; who: string | null; status: OrderStatus; amount: number; items: number };

const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (d: string) => { const t = new Date(d); return `${pad(t.getDate())}.${pad(t.getMonth() + 1)} ${pad(t.getHours())}:${pad(t.getMinutes())}`; };
const OPEN: OrderStatus[] = ['sent', 'accepted', 'preparing', 'on_the_way'];

export default function BusinessOverview() {
  const { b } = useLocalSearchParams<{ b: string }>();
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const [place, setPlace] = useState('all');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!b) return;
    let alive = true;
    supabase.rpc('business_overview', { p_business: b, p_days: Number(days) }).then(({ data, error }) => {
      if (!alive) return;
      setErr(error?.message ?? null);
      setRows(((data ?? []) as Row[]).map((r) => ({ ...r, amount: Number(r.amount) })));
    });
    return () => { alive = false; };
  }, [b, days]);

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
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/business'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub="Բոլոր ճյուղերի պատվերները">📊 Ամփոփում</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <Chips options={[{ value: '7', label: '7 օր' }, { value: '30', label: 'Ամիս' }, { value: '90', label: '3 ամիս' }]} value={days} onChange={setDays} />
        {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
        {rows === null ? <Text style={styles.muted}>Բեռնվում է…</Text> : null}
        {rows && !rows.length ? <Text style={styles.muted}>Այս ժամանակահատվածում պատվեր չկա։</Text> : null}

        {places.length ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.muted}>Ընդամենը՝ <Text style={styles.strong}>{formatAmd(total)}</Text> · {rows?.length} պատվեր</Text>
            {places.map((p) => (
              <Pressable key={p.id} accessibilityRole="button" onPress={() => setPlace(place === p.id ? 'all' : p.id)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4, opacity: place === 'all' || place === p.id ? 1 : 0.45 }}>
                <Text style={[styles.body, { flex: 1 }]}>{p.warehouse ? '📦' : '🏪'} {p.name}</Text>
                <Text style={styles.muted}>{p.count} պատվեր{p.open ? ` · ${p.open} բաց` : ''}</Text>
                <Text style={[styles.strong, { minWidth: 90, textAlign: 'right' }]}>{formatAmd(p.sum)}</Text>
              </Pressable>
            ))}
            {place !== 'all' ? <Text style={{ color: colors.primaryText }} onPress={() => setPlace('all')}>× Ցույց տալ բոլոր ճյուղերը</Text> : null}
          </Card>
        ) : null}

        {shown.map((r) => (
          <Card key={r.order_id} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Text style={[styles.strong, { flex: 1 }]} numberOfLines={1}>{r.firm}</Text>
              <Text style={styles.strong}>{formatAmd(r.amount)}</Text>
            </View>
            <Text style={styles.muted}>
              {r.warehouse ? '📦' : '🏪'} {r.place} · 👤 {r.who ?? '—'} · {r.items} ապրանք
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
