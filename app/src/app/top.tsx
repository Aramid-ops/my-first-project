// SPEC §142, §164, §178. Երկու էջ մեկ ֆայլում, առաջին 30-ը՝ 1, 2, 3… համարներով։
// ⭐ Վստահելի գործընկերներ (`/top`)՝ ըստ դիտողի. գնորդին՝ ֆիրմաներ և մենեջերներ, ֆիրմային՝ գնորդներ.
//   դասավորում՝ վստահություն = աշխատանք + ⭐ աստղեր + ամսվա միավոր (top_list)։ Գովազդը չի ազդում։
// 🏆 Թոփ (`/top?best=1`)՝ բոլորին նույնը. լավագույն ֆիրմա / մենեջեր / գնորդ՝ ամսվա կամ տարվա միավորով (best_list)։
// Տողը սեղմելի է. գնորդը՝ → մատակարարի էջ, մատակարարի աշխատողը՝ գնորդի էջ կամ «🤝 Առաջարկել համագործակցություն»։
import { t, tOpts } from '@/lib/i18n';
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
import { Button, Chips, say, Screen, styles } from '@/lib/ui';

const kindOf = (t: TopTab): ScoreKind => (t === 'shop' ? 'shop' : t === 'firm' ? 'firm' : 'user');

/** §189. պատվանդանի բարձրությունը՝ ըստ տեղի (1 > 2 > 3), անունից անկախ */
const POD_H = [190, 168, 150];

const PERIODS = [{ value: 'month', label: 'Այս ամիս' }, { value: 'year', label: 'Այս տարի' }];

export default function TrustedPage() {
  const best = !!useLocalSearchParams<{ best?: string }>().best;
  const { session, links } = useStore();
  const isShop = session?.kind === 'shop';
  const isFirm = session?.kind === 'employee' && session.role !== 'driver';
  const tabs = tOpts(best ? BEST_TABS : isShop ? BEST_TABS.filter((x) => x.value !== 'shop') : BEST_TABS.filter((x) => x.value === 'shop'));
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

  const rows = top?.rows ?? [];
  const pod = rows.slice(0, 3);
  const rest = rows.slice(3);
  const more = (r: TopRow) => (open === r.id ? (
    <View style={{ paddingBottom: 10, gap: 6 }}>
      {r.work != null ? <Text style={styles.muted}>{t('🛡 Աշխատանք՝ {n} / 100', { n: r.work })}{r.stars ? ` · ⭐ ${r.stars}` : ''}</Text> : null}
      <Button kind="dark" label={t("🤝 Առաջարկել համագործակցություն")} disabled={busy} onPress={() => offer(r.id)} />
    </View>
  ) : null);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }}>{best ? t('Թոփ') : t('Վստահելի գործընկերներ')}</Text>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        <HelpBox id={best ? 'best' : 'top'} />
        {best ? <Chips value={period} onChange={setPeriod} options={tOpts(PERIODS)} /> : null}
        {tabs.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false}><Chips value={tab} onChange={setTab} options={tabs} /></ScrollView> : null}
        {!top ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : !rows.length ? (
          <Text style={styles.muted}>{t('Դեռ ոչ ոք չկա։ Առաջինը եղեք։')}</Text>
        ) : (
          <>
            {/* §188. առաջին երեքը՝ պատվանդան (2 · 1 · 3), 1-ինը՝ ոսկե եզրով */}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              {[pod[1], pod[0], pod[2]].map((r, i) => {
                if (!r) return <View key={i} style={{ flex: 1 }} />;
                const press = go(r);
                const first = r.place === 1;
                return (
                  <Pressable key={r.id} accessibilityRole={press ? 'button' : undefined} disabled={!press} onPress={press ?? undefined}
                    style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, borderWidth: 1, borderRadius: 22, backgroundColor: colors.card,
                      height: POD_H[r.place - 1] ?? POD_H[2], paddingHorizontal: 6, borderColor: first || r.me ? GOLD : colors.border }}>
                    <Text style={{ fontSize: first ? 40 : 30, fontWeight: '300', color: first ? GOLD : colors.text }}>{r.place}</Text>
                    <Text style={{ fontSize: 13, color: colors.text, textAlign: 'center' }} numberOfLines={2}>{r.name}</Text>
                    <StarMark kind={kind} id={r.id} n={r.stars} name={r.name} />
                    <Text style={{ fontSize: 15, fontWeight: '300', color: colors.brandText }}>{r.points}</Text>
                  </Pressable>
                );
              })}
            </View>
            {pod.map((r) => (open === r.id ? <View key={r.id}>{more(r)}</View> : null))}
            {rest.length ? (
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 22, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 4 }}>
                {rest.map((r, i) => {
                  const press = go(r);
                  return (
                    <View key={r.id} style={{ borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
                      <Pressable accessibilityRole={press ? 'button' : undefined} disabled={!press} onPress={press ?? undefined}
                        style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, marginHorizontal: -8, paddingHorizontal: 8,
                          borderWidth: r.me ? 1 : 0, borderColor: GOLD, borderRadius: r.me ? radius.md : 0 }}>
                        <Text style={{ width: 28, fontSize: 18, fontWeight: '300', color: colors.textMuted }}>{r.place}</Text>
                        <View style={{ flex: 1, gap: 2 }}>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <Text style={{ flexShrink: 1, fontSize: 15, color: colors.text }} numberOfLines={1}>{r.name}</Text>
                            <StarMark kind={kind} id={r.id} n={r.stars} name={r.name} />
                          </View>
                          {r.sub ? <Text style={[styles.muted, { fontSize: 12 }]} numberOfLines={1}>{r.sub}</Text> : null}
                        </View>
                        <Text style={{ fontSize: 16, fontWeight: '300', color: colors.text }}>{r.points}</Text>
                        {press ? <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text> : null}
                      </Pressable>
                      {more(r)}
                    </View>
                  );
                })}
              </View>
            ) : null}
          </>
        )}
      </ScrollView>
      {me ? (
        <View style={{ marginBottom: 8, padding: 14, borderRadius: 22, borderWidth: 1, borderColor: colors.brandText, backgroundColor: colors.card, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Text style={{ fontSize: 30, fontWeight: '300', color: colors.brandText, minWidth: 36, textAlign: 'center' }}>{me.place ?? '—'}</Text>
          <View style={{ flex: 1 }}>
            <Text style={{ color: colors.text, fontSize: 15 }}>{me.place ? t('Դուք') : t('Դուք դեռ ցուցակում չեք')}</Text>
            <Text style={{ color: colors.textMuted, fontSize: 12 }}>
              {best ? t('Միավոր') : t('Վստահություն')}՝ {me.points}{me.need > 0 ? t(' · առաջին 30-ում՝ ևս {a}', { a: me.need }) : ''}
            </Text>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}
