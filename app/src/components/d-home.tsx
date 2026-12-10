// «Դ» գլխավոր էջի ընդհանուր մասեր (SPEC §37, docs/design/*.png).
// Վերնագիր (անուն/դեր, ☀️/🌙, ամսաթիվ) → կլոր դիագրամ + թվեր → բորդո «հաջորդ գործ» քարտ (սահեցվող, շրջանաձև)
// → մեծ սալիկներ 2×N → «Այսօր» → լողացող ընտրացանկ՝ մեջտեղում գլխավոր գործողությամբ։
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { ThemeToggle } from '@/components/theme-switch';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';
import { supabase } from '@/lib/supabase';

const wd = ['կիր', 'երկ', 'երք', 'չրք', 'հնգ', 'ուրբ', 'շբթ'];
const mo = ['հուն', 'փետ', 'մար', 'ապր', 'մայ', 'հուն', 'հուլ', 'օգս', 'սեպ', 'հոկ', 'նոյ', 'դեկ'];
// Գույները՝ theme.ts-ից (նույնն են երկու թեմայում)
export const YELLOW = colors.yellow;

/** 1. Վերնագիր */
/** Վերնագիր՝ միայն ողջույն (SPEC §52, կետ 10). `sub`՝ միայն եթե մի քանի տեղ կա (որը բաց է) */
export function DHeader({ sub, right }: { sub?: string; right?: ReactNode }) {
  const d = new Date();
  const h = d.getHours();
  const hello = h < 12 ? 'Բարի լույս' : h < 18 ? 'Բարև' : 'Բարի երեկո';
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 24, fontWeight: '800', color: colors.text }} numberOfLines={1}>{hello}</Text>
        {sub ? <Text style={styles.muted} numberOfLines={1}>{sub}</Text> : null}
      </View>
      {right}
      <ThemeToggle />
      <View style={{ minWidth: 48, height: 52, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
        <Text style={{ fontSize: 11, color: colors.textMuted }}>{wd[d.getDay()]}</Text>
        <Text style={{ fontSize: 17, fontWeight: '800', color: colors.text, lineHeight: 19 }}>{d.getDate()}</Text>
        <Text style={{ fontSize: 11, color: colors.textMuted }}>{mo[d.getMonth()]}</Text>
      </View>
    </View>
  );
}

export type Segment = { value: number; color: string };
export type Legend = { icon?: string; color?: string; text: string; warn?: boolean; onPress?: () => void };

/** 2. Կլոր դիագրամ՝ նուրբ (90 բարակ գծիկ, առանց SVG, SPEC §52 կետ 12) + կողքի թվեր */
export function Ring({ segments, center, sub, legend, onPress }: { segments: Segment[]; center: string | number; sub: string; legend: Legend[]; onPress?: () => void }) {
  const N = 90;
  const size = 124;
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  // ամեն գծիկի գույնը՝ ըստ հատվածների համամասնության
  const tick = (i: number) => {
    if (!total) return colors.border;
    let acc = 0;
    for (const sg of segments) {
      acc += (Math.max(0, sg.value) / total) * N;
      // դեղինը օղակում՝ մեղմ ոսկեգույն (ոչ կոպիտ)
      if (i < Math.round(acc)) return sg.color === colors.yellow ? colors.gold : sg.color;
    }
    return colors.border;
  };
  return (
    // §112. երկու հավասար սյուն՝ ներքևի սալիկների պես. օղակը՝ ձախ սյան մեջտեղում, թվերը՝ աջ սյունում
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 }}>
      <View style={{ flex: 1, alignItems: 'center' }}>
      <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={{ width: size, height: size }}>
        {Array.from({ length: N }, (_, i) => (
          <View key={i} style={{ position: 'absolute', left: size / 2 - 1.5, top: 0, width: 3, height: size, alignItems: 'center', transform: [{ rotate: `${(i * 360) / N}deg` }] }}>
            <View style={{ width: 2.5, height: 9, borderRadius: 1.5, backgroundColor: tick(i), opacity: total ? 1 : 0.7 }} />
          </View>
        ))}
        <View style={{ position: 'absolute', left: 20, top: 20, right: 20, bottom: 20, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: String(center).length > 5 ? 18 : 26, fontWeight: '800', color: colors.text }} numberOfLines={1} adjustsFontSizeToFit>{center}</Text>
          <Text style={{ fontSize: 11, color: colors.textMuted, textAlign: 'center' }} numberOfLines={2}>{sub}</Text>
        </View>
      </Pressable>
      </View>
      <View style={{ flex: 1, gap: 6, paddingLeft: 4 }}>
        {legend.map((l, i) => (
          <Pressable key={i} accessibilityRole={l.onPress ? 'button' : undefined} disabled={!l.onPress} onPress={l.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {l.color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: l.color }} /> : <Text style={{ fontSize: 14 }}>{l.icon}</Text>}
            <Text style={{ flexShrink: 1, fontSize: 14, color: l.warn ? colors.warnText : colors.text, fontWeight: l.warn ? '700' : '400' }}>{l.text}</Text>
          </Pressable>
        ))}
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
                  <Text style={{ color: green ? '#FFFFFF' : blue ? colors.focusBlueLabel : colors.gold, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, flex: 1 }} numberOfLines={1}>{f.label}</Text>
                  {items.length > 1 ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Հաջորդը" onPress={() => go(cur + 1)} hitSlop={10}>
                      <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{cur + 1} / {items.length} ▸</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Pressable accessibilityRole={f.onPress ? 'button' : undefined} disabled={!f.onPress} onPress={f.onPress}>
                  <Text style={{ color: '#FFFFFF', fontSize: 21, fontWeight: '800' }} numberOfLines={1}>{f.title}{f.onPress ? ' ›' : ''}</Text>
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
                {f.sum ? <Text style={{ color: '#FFFFFF', fontWeight: '800', marginTop: 4 }}>{f.sum}</Text> : null}
                {f.primary || f.secondary ? (
                  <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                    {f.secondary ? (
                      <Pressable accessibilityRole="button" onPress={f.secondary.onPress} style={{ flex: 1, minHeight: 48, borderRadius: radius.md, backgroundColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{f.secondary.label}</Text>
                      </Pressable>
                    ) : null}
                    {f.primary ? (
                      <Pressable accessibilityRole="button" onPress={f.primary.onPress} style={{ flex: 1, minHeight: 48, borderRadius: radius.md, backgroundColor: green ? '#FFFFFF' : colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: green ? '#1A8456' : '#FFFFFF', fontWeight: '800' }}>{f.primary.label}</Text>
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
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>{t.badge}</Text>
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

const short = (n: number) => (n >= 1e6 ? `${(Math.round(n / 1e5) / 10).toString().replace('.', ',')} մլն ֏` : n >= 1e4 ? `${Math.round(n / 1e3)} հզ ֏` : `${Math.round(n)} ֏`);

/** Լոգոյի երկու սլաքը՝ դեպի վեր (աճ) կամ վար (նվազում) */
function Arrows({ up, color }: { up: boolean; color: string }) {
  const bar = (rot: string, c: string, dy: number) => (
    <View style={{ position: 'absolute', left: 4, top: 3 + dy, width: 14, height: 14, borderTopWidth: 3.5, borderLeftWidth: 3.5, borderColor: c, borderRadius: 2, transform: [{ rotate: rot }] }} />
  );
  return (
    <View style={{ width: 22, height: 22 }}>
      {up ? bar('45deg', colors.dark, 2) : bar('225deg', colors.dark, -6)}
      {up ? bar('45deg', color, -4) : bar('225deg', color, 0)}
    </View>
  );
}

/** countLabel՝ գումարի փոխարեն թիվ (§116. պահեստ «հավաքված», վարորդ «առաքված»). փողը տեսնում են միայն մենեջերը, ղեկավարը, հաշվապահը */
export function MonthRing({ stats, moneyHidden: hide, today, onPress, countLabel }: { stats: ReturnType<typeof useMonthStats>; moneyHidden?: boolean; today: Legend[]; onPress?: () => void; countLabel?: string }) {
  const moneyHidden = hide || !!countLabel;
  const N = 90;
  const size = 132;
  const val = moneyHidden ? stats?.count ?? 0 : stats?.amount ?? 0;
  const prev = moneyHidden ? stats?.prevCount ?? 0 : stats?.prev ?? 0;
  const pctv = prev > 0 ? Math.round(((val - prev) / prev) * 100) : null;
  const down = pctv != null && pctv < 0;
  const color = down ? colors.accent : colors.primary;
  const avg = stats && stats.count ? stats.amount / stats.count : 0;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 8 }}>
      <View style={{ flex: 1, alignItems: 'center', gap: 6 }}>
        <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={countLabel ? 'Պատվերներ' : 'Այս ամսվա հաշվետվություն'} disabled={!onPress} onPress={onPress} style={{ width: size, height: size }}>
          {Array.from({ length: N }, (_, i) => (
            <View key={i} style={{ position: 'absolute', left: size / 2 - 1.5, top: 0, width: 3, height: size, alignItems: 'center', transform: [{ rotate: `${(i * 360) / N}deg` }] }}>
              <View style={{ width: 2.5, height: 9, borderRadius: 1.5, backgroundColor: stats && val ? color : colors.border }} />
            </View>
          ))}
          <View style={{ position: 'absolute', left: 18, top: 18, right: 18, bottom: 18, alignItems: 'center', justifyContent: 'center', gap: 1 }}>
            {pctv != null && pctv !== 0 ? <Arrows up={!down} color={color} /> : null}
            <Text style={{ fontSize: 19, fontWeight: '800', color: colors.text }} numberOfLines={1} adjustsFontSizeToFit>{stats ? (moneyHidden ? val : short(val)) : '…'}</Text>
            <Text style={{ fontSize: 11, color: colors.textMuted, textAlign: 'center' }} numberOfLines={2}>
              {countLabel ? `${countLabel} ` : moneyHidden ? 'պատվեր ' : ''}այս ամիս{pctv != null && pctv !== 0 ? <Text style={{ color: down ? colors.warnText : colors.primaryText, fontWeight: '800' }}> · {pctv > 0 ? '+' : '−'}{Math.abs(pctv)}%</Text> : null}
            </Text>
          </View>
        </Pressable>
        {!moneyHidden && avg ? <Text style={{ fontSize: 12, color: colors.textMuted }}>միջին պատվեր՝ <Text style={{ fontWeight: '800', color: colors.text }}>{formatAmdShort(avg)}</Text></Text> : null}
      </View>
      <View style={{ flex: 1, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 16, paddingVertical: 10, paddingHorizontal: 12, gap: 6 }}>
        <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, letterSpacing: 0.3 }}>ԱՅՍՕՐ</Text>
        {today.map((l, i) => {
          const [num, ...rest] = l.text.split(' ');
          const isNum = /^\d+$/.test(num);
          return (
            <Pressable key={i} accessibilityRole={l.onPress ? 'button' : undefined} disabled={!l.onPress} onPress={l.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              {l.color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: l.color }} /> : <Text style={{ fontSize: 13 }}>{l.icon}</Text>}
              {isNum ? <Text style={{ fontSize: 17, fontWeight: '800', minWidth: 18, color: l.warn ? colors.warnText : colors.text }}>{num}</Text> : null}
              <Text style={{ flexShrink: 1, fontSize: 13, color: l.warn ? colors.warnText : colors.text, fontWeight: l.warn ? '700' : '400' }}>{isNum ? rest.join(' ') : l.text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const formatAmdShort = (n: number) => `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} ֏`;
