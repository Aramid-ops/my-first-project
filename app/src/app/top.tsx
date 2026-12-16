// SPEC §142, §164, §178. Երկու էջ մեկ ֆայլում, առաջին 30-ը՝ 1, 2, 3… համարներով։
// ⭐ Վստահելի գործընկերներ (`/top`)՝ ըստ դիտողի. սպառողին՝ ֆիրմաներ և մենեջերներ, ֆիրմային՝ սպառողներ.
//   դասավորում՝ վստահություն = աշխատանք + ⭐ աստղեր + ամսվա միավոր (top_list)։ Գովազդը չի ազդում։
// 🏆 Թոփ (`/top?best=1`)՝ բոլորին նույնը. լավագույն ֆիրմա / մենեջեր / սպառող՝ ամսվա կամ տարվա միավորով (best_list)։
// Տողը սեղմելի է. սպառողը՝ → մատակարարի էջ, մատակարարի աշխատողը՝ սպառողի էջ կամ «🤝 Առաջարկել համագործակցություն»։
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { HelpBox } from '@/components/guide';
import { GOLD } from '@/components/reward';
import { StarMark } from '@/components/stars';
import type { ScoreKind } from '@/lib/scores';
import { BEST_TABS, type Top, type TopRow, type TopTab } from '@/lib/stars';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Chips, say, Screen, styles, Title } from '@/lib/ui';

const kindOf = (t: TopTab): ScoreKind => (t === 'shop' ? 'shop' : t === 'firm' ? 'firm' : 'user');
const MEDAL = ['🥇', '🥈', '🥉'];

const PERIODS = [{ value: 'month', label: 'Այս ամիս' }, { value: 'year', label: 'Այս տարի' }];

export default function TrustedPage() {
  const best = !!useLocalSearchParams<{ best?: string }>().best;
  const { session, links } = useStore();
  const isShop = session?.kind === 'shop';
  const isFirm = session?.kind === 'employee' && session.role !== 'driver';
  const tabs = best ? BEST_TABS : isShop ? BEST_TABS.filter((t) => t.value !== 'shop') : BEST_TABS.filter((t) => t.value === 'shop');
  const [tab, setTab] = useState<TopTab>(tabs[0].value);
  const [period, setPeriod] = useState('month');
  const key = `${best}${tab}${period}`;
  const [data, setData] = useState<{ key: string; top: Top } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    const q = best ? supabase.rpc('best_list', { p_tab: tab, p_period: period }) : supabase.rpc('top_list', { p_tab: tab });
    q.then(({ data: d }) => { if (live && d) setData({ key, top: d as Top }); });
    return () => { live = false; };
  }, [best, tab, period, key]);
  const top = data?.key === key ? data.top : null;
  const kind = kindOf(tab);
  const me = top?.me;

  // ուր տանի տողը (null՝ ոչ մի տեղ)
  const go = (r: TopRow): (() => void) | null => {
    if (r.me) return null;
    const firm = tab === 'firm' ? r.id : r.firm;
    if (isShop && firm) return () => router.push(`/shop/firm/${firm}`);
    if (isFirm && tab === 'shop') {
      return links.some((l) => l.shopId === r.id && l.status === 'active') ? () => router.push(`/firm/shop/${r.id}`) : () => setOpen(open === r.id ? null : r.id);
    }
    return null;
  };
  const offer = async (shop: string) => {
    setBusy(true);
    const { data: cid, error } = await supabase.rpc('top_coop_offer', { p_shop: shop });
    setBusy(false);
    if (error) return say(error.message);
    router.push(`/chat/${cid as string}`);
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title>{best ? '🏆 Թոփ' : '⭐ Վստահելի գործընկերներ'}</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        <HelpBox id={best ? 'best' : 'top'} />
        {best ? <Chips value={period} onChange={setPeriod} options={PERIODS} /> : null}
        {tabs.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false}><Chips value={tab} onChange={setTab} options={tabs} /></ScrollView> : null}
        {!top ? <Text style={styles.muted}>Բեռնվում է…</Text> : !top.rows.length ? (
          <Text style={styles.muted}>Դեռ ոչ ոք չկա։ Առաջինը եղեք։</Text>
        ) : (
          <View style={[styles.card, { paddingVertical: 4, gap: 0 }]}>
            {top.rows.map((r, i) => {
              const press = go(r);
              return (
                <View key={r.id} style={{ borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
                  <Pressable accessibilityRole={press ? 'button' : undefined} disabled={!press} onPress={press ?? undefined}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, marginHorizontal: -8, paddingHorizontal: 8,
                      backgroundColor: r.me ? 'rgba(212,165,55,0.14)' : undefined, borderRadius: r.me ? radius.sm : 0 }}>
                    <Text style={[styles.strong, { width: 30, fontSize: r.place <= 3 ? 20 : 15, color: colors.textMuted }]}>{MEDAL[r.place - 1] ?? r.place}</Text>
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Text style={[styles.body, { flexShrink: 1, fontWeight: r.me || r.place <= 3 ? '800' : '500' }]} numberOfLines={1}>{r.name}</Text>
                        <StarMark kind={kind} id={r.id} n={r.stars} name={r.name} />
                      </View>
                      {r.sub ? <Text style={styles.muted} numberOfLines={1}>{r.sub}</Text> : null}
                    </View>
                    <Text style={[styles.strong, { color: r.place <= 3 ? GOLD : colors.text }]}>{r.points}</Text>
                    {press ? <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text> : null}
                  </Pressable>
                  {open === r.id ? (
                    <View style={{ paddingBottom: 10, gap: 6 }}>
                      {r.work != null ? <Text style={styles.muted}>🛡 Աշխատանք՝ {r.work} / 100{r.stars ? ` · ⭐ ${r.stars}` : ''}</Text> : null}
                      <Button kind="dark" label="🤝 Առաջարկել համագործակցություն" disabled={busy} onPress={() => offer(r.id)} />
                    </View>
                  ) : null}
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
      {me ? (
        <View style={{ marginBottom: 8, padding: 14, borderRadius: radius.lg, backgroundColor: colors.dark, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={{ fontSize: 22 }}>{me.place && me.place <= 30 ? '⭐' : '🎯'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 15 }}>{me.place ? `Դուք՝ ${me.place}-րդ` : 'Դուք դեռ ցուցակում չեք'}</Text>
            <Text style={{ color: colors.onDarkMuted, fontSize: 12 }}>
              {best ? 'Միավոր' : 'Վստահություն'}՝ {me.points}{me.need > 0 ? ` · առաջին 30-ում՝ ևս ${me.need}` : ''}
            </Text>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}
