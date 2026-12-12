// SPEC §142. 🏆 Թոփ. այս ամսվա միավորներով առաջին 30-ը՝ 4 բաժնով, 🥇🥈🥉 պատվանդան, ներքևում «Դուք՝ N-րդ»։
// Գովազդը չի ազդում (միայն score_events)։
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { HelpBox } from '@/components/guide';
import { GOLD } from '@/components/reward';
import { StarMark } from '@/components/stars';
import type { ScoreKind } from '@/lib/scores';
import { monthName, TOP_TABS, useStarSubject, type Top, type TopRow, type TopTab } from '@/lib/stars';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Chips, Screen, styles, Title } from '@/lib/ui';

const fmt = (n: number) => n.toLocaleString('ru-RU').replace(/,/g, ' ');
const kindOf = (t: TopTab): ScoreKind => (t === 'shop' ? 'shop' : t === 'firm' ? 'firm' : 'user');
const MEDAL = ['🥇', '🥈', '🥉'];

function Podium({ rows, kind }: { rows: TopRow[]; kind: ScoreKind }) {
  const order = [rows[1], rows[0], rows[2]];
  const h = [84, 112, 66];
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 8, paddingTop: 8 }}>
      {order.map((r, i) => (r ? (
        <View key={r.id} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
          <Text style={{ fontSize: i === 1 ? 34 : 28 }}>{MEDAL[r.place - 1] ?? MEDAL[2]}</Text>
          <Text style={[styles.strong, { fontSize: 13, textAlign: 'center' }]} numberOfLines={2}>{r.name}</Text>
          <StarMark kind={kind} id={r.id} n={r.stars} name={r.name} />
          <View style={{ alignSelf: 'stretch', height: h[i], borderTopLeftRadius: 14, borderTopRightRadius: 14, alignItems: 'center', paddingTop: 8,
            backgroundColor: i === 1 ? 'rgba(212,165,55,0.28)' : colors.muteBg, borderWidth: r.me ? 2 : 0, borderColor: GOLD }}>
            <Text style={[styles.strong, { fontSize: 15 }]}>{fmt(r.points)}</Text>
            <Text style={[styles.muted, { fontSize: 11 }]}>միավոր</Text>
          </View>
        </View>
      ) : <View key={`e${i}`} style={{ flex: 1 }} />))}
    </View>
  );
}

export default function TopPage() {
  const who = useStarSubject();
  const [tab, setTab] = useState<TopTab>(who?.tab ?? 'shop');
  const [data, setData] = useState<{ tab: TopTab; top: Top } | null>(null);
  useEffect(() => {
    let live = true;
    supabase.rpc('top_list', { p_tab: tab }).then(({ data: d }) => { if (live && d) setData({ tab, top: d as Top }); });
    return () => { live = false; };
  }, [tab]);
  const top = data?.tab === tab ? data.top : null;
  const kind = kindOf(tab);
  const me = top?.me;
  const today = new Date();
  const month = monthName(`${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={month}>🏆 Թոփ</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        <HelpBox id="top" />
        <ScrollView horizontal showsHorizontalScrollIndicator={false}><Chips value={tab} onChange={setTab} options={TOP_TABS} /></ScrollView>
        {!top ? <Text style={styles.muted}>Բեռնվում է…</Text> : !top.rows.length ? (
          <Text style={styles.muted}>Այս ամիս դեռ միավոր ունեցող չկա։ Առաջինը եղեք։</Text>
        ) : (
          <>
            <Podium rows={top.rows.slice(0, 3)} kind={kind} />
            <View style={[styles.card, { paddingVertical: 4, gap: 0 }]}>
              {top.rows.slice(3).map((r, i) => (
                <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: colors.border,
                  backgroundColor: r.me ? 'rgba(212,165,55,0.14)' : undefined, marginHorizontal: -8, paddingHorizontal: 8, borderRadius: r.me ? radius.sm : 0 }}>
                  <Text style={[styles.strong, { width: 28, color: colors.textMuted }]}>{r.place}</Text>
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                      <Text style={[styles.body, { flexShrink: 1, fontWeight: r.me ? '800' : '500' }]} numberOfLines={1}>{r.name}</Text>
                      <StarMark kind={kind} id={r.id} n={r.stars} name={r.name} />
                    </View>
                    {r.sub ? <Text style={styles.muted} numberOfLines={1}>{r.sub}</Text> : null}
                  </View>
                  <Text style={styles.strong}>{fmt(r.points)}</Text>
                </View>
              ))}
            </View>
          </>
        )}
      </ScrollView>
      {me ? (
        <View style={{ marginBottom: 8, padding: 14, borderRadius: radius.lg, backgroundColor: colors.dark, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontSize: 22 }}>{me.place && me.place <= 30 ? '🏆' : '🎯'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>{me.place ? `Դուք՝ ${me.place}-րդ` : 'Դուք դեռ Թոփում չեք'}</Text>
            <Text style={{ color: colors.onDarkMuted, fontSize: 12 }}>
              {fmt(me.points)} միավոր այս ամիս{me.need > 0 ? ` · Թոփ 30-ին՝ ևս ${fmt(me.need)}` : ''}
            </Text>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}
