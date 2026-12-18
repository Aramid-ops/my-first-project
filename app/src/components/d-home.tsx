// «Դ» գլխավոր էջի ընդհանուր մասեր (SPEC §37, docs/design/*.png).
// Վերնագիր (անուն/դեր, ☀️/🌙, ամսաթիվ) → կլոր դիագրամ + թվեր → բորդո «հաջորդ գործ» քարտ (սահեցվող, շրջանաձև)
// → մեծ սալիկներ 2×N → «Այսօր» → լողացող ընտրացանկ՝ մեջտեղում գլխավոր գործողությամբ։
import { currentLang, t } from '@/lib/i18n';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { StarButton } from '@/components/stars';
import { ThemeToggle } from '@/components/theme-switch';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';
import { supabase } from '@/lib/supabase';

const wd = ['կիր', 'երկ', 'երք', 'չրք', 'հնգ', 'ուրբ', 'շբթ'];
const mo = ['հուն', 'փետ', 'մար', 'ապր', 'մայ', 'հուն', 'հուլ', 'օգս', 'սեպ', 'հոկ', 'նոյ', 'դեկ'];
const MO_RU = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

/** 1. Վերնագիր */
/** Վերնագիր՝ միայն ողջույն (SPEC §52, կետ 10). `sub`՝ միայն եթե մի քանի տեղ կա (որը բաց է) */
export function DHeader({ sub, right }: { sub?: string; right?: ReactNode }) {
  const d = new Date();
  const h = d.getHours();
  const hello = h < 12 ? t('Բարի լույս') : h < 18 ? t('Բարև') : t('Բարի երեկո');
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 24, fontWeight: '400', color: colors.text }} numberOfLines={1}>{hello}</Text>
        {sub ? <Text style={styles.muted} numberOfLines={1}>{sub}</Text> : null}
      </View>
      <StarButton />
      {right}
      <ThemeToggle />
      <View style={{ minWidth: 48, height: 52, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
        <Text style={{ fontSize: 11, color: colors.textMuted }}>{t(wd[d.getDay()])}</Text>
        <Text style={{ fontSize: 17, fontWeight: '400', color: colors.text, lineHeight: 19 }}>{d.getDate()}</Text>
        <Text style={{ fontSize: 11, color: colors.textMuted }}>{currentLang() === 'ru' ? MO_RU[d.getMonth()] : mo[d.getMonth()]}</Text>
      </View>
    </View>
  );
}

export type Focus = {
  key: string;
  label: string; // «ՍՊԱՍՈՒՄ Է ՔԵԶ»
  title: string;
  sub?: string;
  chips?: string[];
  sum?: string;
  tone?: 'bordo' | 'blue' | 'green';
  onPress?: () => void; // քարտի վրա սեղմելիս (օր.՝ դիտել)
  secondary?: { label: string; onPress: () => void };
  primary?: { label: string; onPress: () => void };
  /** §123. «✕»՝ փակել քարտը */
  onClose?: () => void;
};

/** 3. Բորդո «հաջորդ գործ» քարտ. մի քանիսը՝ սահեցնել ձախ/աջ, «1 / 3 ▸»-ով՝ շրջանաձև */
export function FocusCards({ items, empty }: { items: Focus[]; empty?: string }) {
  const [w, setW] = useState(0);
  const [idx, setIdx] = useState(0);
  const ref = useRef<{ scrollTo: (o: { x: number; animated?: boolean }) => void } | null>(null);
  if (!items.length) {
    return empty ? (
      <View style={[styles.card, { alignItems: 'center', paddingVertical: 18, marginVertical: 6 }]}>
        <Text style={[styles.strong, { color: colors.primaryText, textAlign: 'center', paddingHorizontal: 8 }]}>{empty}</Text>
      </View>
    ) : null;
  }
  const cur = Math.min(idx, items.length - 1);
  const go = (i: number) => {
    const n = (i + items.length) % items.length;
    setIdx(n);
    ref.current?.scrollTo({ x: n * w, animated: true });
  };
  return (
    <View onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)} style={{ marginVertical: 6 }}>
      {w ? (
        <ScrollView ref={ref as never} horizontal pagingEnabled showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={(e) => setIdx(Math.round(e.nativeEvent.contentOffset.x / w))}
          onScrollEndDrag={(e) => setIdx(Math.round(e.nativeEvent.contentOffset.x / w))}>
          {items.map((f) => {
            const blue = f.tone === 'blue';
            const green = f.tone === 'green';
            return (
              <View key={f.key} style={{ width: w, borderRadius: radius.xl, padding: 16, gap: 4, backgroundColor: green ? colors.primary : blue ? colors.focusBlue : colors.dark, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: green ? '#FFFFFF' : blue ? colors.focusBlueLabel : colors.gold, fontSize: 12, fontWeight: '400', letterSpacing: 0.4, flex: 1 }} numberOfLines={1}>{f.label}</Text>
                  {items.length > 1 ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t("Հաջորդը")} onPress={() => go(cur + 1)} hitSlop={10}>
                      <Text style={{ color: '#FFFFFF', fontWeight: '400' }}>{cur + 1} / {items.length} ▸</Text>
                    </Pressable>
                  ) : null}
                  {f.onClose ? (
                    <Pressable accessibilityRole="button" accessibilityLabel={t("Փակել")} onPress={f.onClose} hitSlop={12} style={{ marginLeft: 12, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: '#FFFFFF', fontWeight: '400', fontSize: 14 }}>✕</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Pressable accessibilityRole={f.onPress ? 'button' : undefined} disabled={!f.onPress} onPress={f.onPress}>
                  <Text style={{ color: '#FFFFFF', fontSize: 21, fontWeight: '400' }} numberOfLines={1}>{f.title}{f.onPress ? ' ›' : ''}</Text>
                </Pressable>
                {f.sub ? <Text style={{ color: green ? 'rgba(255,255,255,0.85)' : colors.onDarkMuted, fontSize: 14 }}>{f.sub}</Text> : null}
                {f.chips?.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                    {f.chips.map((c, i) => (
                      <View key={i} style={{ backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
                        <Text style={{ color: '#FFFFFF', fontSize: 12 }}>{c}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
                {f.sum ? <Text style={{ color: '#FFFFFF', fontWeight: '400', marginTop: 4 }}>{f.sum}</Text> : null}
                {f.primary || f.secondary ? (
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                    {f.secondary ? (
                      <Pressable accessibilityRole="button" onPress={f.secondary.onPress} style={{ flex: 1, minHeight: 48, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: '#FFFFFF', fontWeight: '400' }}>{f.secondary.label}</Text>
                      </Pressable>
                    ) : null}
                    {f.primary ? (
                      <Pressable accessibilityRole="button" onPress={f.primary.onPress} style={{ flex: 1, minHeight: 48, borderRadius: radius.md, backgroundColor: green ? '#FFFFFF' : colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: green ? '#1A8456' : '#FFFFFF', fontWeight: '400' }}>{f.primary.label}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </ScrollView>
      ) : null}
      {items.length > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 8 }}>
          {items.map((f, i) => (
            <Pressable key={f.key} accessibilityLabel={`${i + 1}`} onPress={() => go(i)} hitSlop={6}
              style={{ width: i === cur ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === cur ? (f.tone === 'green' ? colors.primary : colors.dark) : colors.borderStrong }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export type TileItem = { icon: string; title: string; sub?: string; warn?: boolean; badge?: number; onPress: () => void };

/** 4. Մեծ սալիկներ 2×N */
export function Tiles({ items }: { items: TileItem[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 6 }}>
      {items.map((t) => (
        <Pressable key={t.title} accessibilityRole="button" accessibilityLabel={t.title} onPress={t.onPress}
          style={({ pressed }) => ({ width: '47%', flexGrow: 1, minHeight: 104, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 13, justifyContent: 'space-between', opacity: pressed ? 0.85 : 1 })}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ height: 40, justifyContent: 'center' }}>
              <AppIcon emoji={t.icon} size={32} />
            </View>
            {t.badge ? (
              <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '400' }}>{t.badge}</Text>
              </View>
            ) : (
              <Text style={{ fontSize: 20, color: colors.textMuted }}>›</Text>
            )}
          </View>
          <View style={{ marginTop: 8 }}>
            <Text style={[styles.strong, { fontSize: 15 }]} numberOfLines={2}>{t.title}</Text>
            {t.sub ? <Text style={{ fontSize: 12, color: t.warn ? colors.warnText : colors.textMuted, fontWeight: t.warn ? '700' : '400' }} numberOfLines={2}>{t.sub}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}



/** §113. Ամսվա գումար (թիվը՝ փողը թաքցվածին) նախորդ ամսվա նույն օրերի համեմատ՝ լոգոյի սլաքներով ↑/↓ */
/** enabled = false՝ չբեռնել (պահեստ / վարորդ՝ գումար չեն տեսնում, §116) */
export function useMonthStats(enabled = true) {
  const [st, setSt] = useState<{ amount: number; count: number; prev: number; prevCount: number } | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const d = new Date();
    const iso = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`;
    const from = new Date(d.getFullYear(), d.getMonth(), 1);
    const pFrom = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const pTo = new Date(d.getFullYear(), d.getMonth() - 1, Math.min(d.getDate(), new Date(d.getFullYear(), d.getMonth(), 0).getDate()));
    type T = { totals?: { delivered?: number; delivered_count?: number } } | null;
    Promise.all([
      supabase.rpc('report_summary', { p_from: iso(from), p_to: iso(d) }),
      supabase.rpc('report_summary', { p_from: iso(pFrom), p_to: iso(pTo) }),
    ]).then(([a, b]) => {
      const x = (a.data as T)?.totals;
      const y = (b.data as T)?.totals;
      setSt({ amount: x?.delivered ?? 0, count: x?.delivered_count ?? 0, prev: y?.delivered ?? 0, prevCount: y?.delivered_count ?? 0 });
    });
  }, [enabled]);
  return st;
}

/** §116. պատվերների թիվը՝ այս ամիս (1-ից մինչև հիմա) և նախորդ ամսվա նույն օրերին (պահեստ՝ հավաքված, վարորդ՝ առաքված) */
export function monthCount(dates: (string | undefined)[]): NonNullable<ReturnType<typeof useMonthStats>> {
  const d = new Date();
  const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const pFrom = new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime();
  const pTo = new Date(d.getFullYear(), d.getMonth() - 1, d.getDate(), 23, 59, 59).getTime();
  const ts = dates.filter((x): x is string => !!x).map((x) => new Date(x).getTime());
  return { amount: 0, count: ts.filter((t) => t >= from).length, prev: 0, prevCount: ts.filter((t) => t >= pFrom && t <= Math.min(pTo, from - 1)).length };
}

/** ամսվա սկզբից (մինչև հիմա) եղած տարրերի տարբեր արժեքների թիվը (օր.՝ մատակարար, գնորդ) */
export function monthDistinct<T>(rows: T[], at: (r: T) => string | undefined, key: (r: T) => string) {
  const d = new Date();
  const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return new Set(rows.filter((r) => { const a = at(r); return !!a && new Date(a).getTime() >= from; }).map(key)).size;
}
