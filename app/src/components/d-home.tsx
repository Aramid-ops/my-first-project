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

/** todo՝ «ԱՅՍՕՐ»-ում նարնջագույն սալիկ (անելու), color = primary՝ կանաչ (արված) */
export type Legend = { icon?: string; color?: string; text: string; warn?: boolean; todo?: boolean; onPress?: () => void };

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
                  <Text style={{ color: green ? '#FFFFFF' : blue ? colors.focusBlueLabel : colors.gold, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, flex: 1 }} numberOfLines={1}>{f.label}</Text>
                  {items.length > 1 ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Հաջորդը" onPress={() => go(cur + 1)} hitSlop={10}>
                      <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{cur + 1} / {items.length} ▸</Text>
                    </Pressable>
                  ) : null}
                  {f.onClose ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Փակել" onPress={f.onClose} hitSlop={12} style={{ marginLeft: 12, width: 28, height: 28, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.16)', alignItems: 'center', justifyContent: 'center' }}>
                      <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 14 }}>✕</Text>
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

const months = ['հունվար', 'փետրվար', 'մարտ', 'ապրիլ', 'մայիս', 'հունիս', 'հուլիս', 'օգոստոս', 'սեպտեմբեր', 'հոկտեմբեր', 'նոյեմբեր', 'դեկտեմբեր'];

/** §121. Գույնը՝ ըստ պաշտոնի. խանութ՝ կանաչ, մատակարար՝ բորդո, պահեստ՝ կրեմ, հաշվապահ՝ կարմիր, վարորդ՝ դեղին */
export type HeroTone = 'shop' | 'firm' | 'warehouse' | 'account' | 'driver';
const TONES: Record<HeroTone, { bg: string; fg: string; ill: string; illOp: number; light?: boolean }> = {
  shop: { bg: '#228E5C', fg: '#fff', ill: '🛒', illOp: 0.42 },
  firm: { bg: '#4F1C27', fg: '#fff', ill: '📈', illOp: 0.22 },
  warehouse: { bg: '#E2CEA8', fg: '#3B2F1A', ill: '📦', illOp: 0.28, light: true },
  account: { bg: '#B3261E', fg: '#fff', ill: '🧾', illOp: 0.26 },
  driver: { bg: '#F2B33D', fg: '#3B2A08', ill: '🚚', illOp: 0.22, light: true },
};
export type HeroChip = { value: string | number; label: string };

/** §121. Գլխավոր քարտ (բոլոր դերերում). մեջտեղում՝ ամսվա թիվը/գումարը + «↑ 12% · նախորդ՝ …» (նախորդ ամսվա նույն օրերից),
 * ներքևում՝ 3 կիսաթափանցիկ քառակուսի, հետևում՝ թափանցիկ նկար։ Տակը՝ «ԱՅՍՕՐ» սալիկներ (նարնջագույն՝ անելու, սպիտակ՝ ընթացքում, կանաչ՝ արված)։
 * countLabel՝ գումարի փոխարեն թիվ (§116); title՝ «Գնումներ», «Վաճառք», «Հավաքված», «Կիլոմետր» */
export function MonthRing({ stats, moneyHidden: hide, today, onPress, countLabel, tone, title, chips = [] }: {
  stats: ReturnType<typeof useMonthStats>; moneyHidden?: boolean; today: Legend[]; onPress?: () => void; countLabel?: string;
  tone: HeroTone; title: string; chips?: HeroChip[];
}) {
  const t = TONES[tone];
  const moneyHidden = hide || !!countLabel;
  const val = moneyHidden ? stats?.count ?? 0 : stats?.amount ?? 0;
  const prev = moneyHidden ? stats?.prevCount ?? 0 : stats?.prev ?? 0;
  const pctv = prev > 0 ? Math.round(((val - prev) / prev) * 100) : null;
  const fmt = (n: number) => (moneyHidden ? `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')}${countLabel === 'կմ' ? ' կմ' : ''}` : short(n));
  const pill = pctv == null ? 'նախորդ ամսվա տվյալ չկա' : `${pctv > 0 ? '↑' : pctv < 0 ? '↓' : '='} ${Math.abs(pctv)}% · նախորդ՝ ${fmt(prev)}`;
  const glass = t.light ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.16)';
  const parse = (l: Legend) => {
    const [num, ...rest] = l.text.split(' ');
    return !l.icon && /^\d+$/.test(num) ? { n: Number(num), label: rest.join(' ') } : null;
  };
  const tiles = today.filter((l) => parse(l));
  const rows = today.filter((l) => !parse(l));
  return (
    <View style={{ gap: 8, marginVertical: 8 }}>
      <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${title}. ${stats ? fmt(val) : ''}. ${pill}`} disabled={!onPress} onPress={onPress}
        style={{ backgroundColor: t.bg, borderRadius: 28, padding: 18, paddingBottom: 14, overflow: 'hidden', gap: 6,
          shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: 6 }}>
        {/* «լույս» և խորություն՝ առանց նոր գրադարանի */}
        <View pointerEvents="none" style={{ position: 'absolute', right: -70, top: -90, width: 240, height: 240, borderRadius: 120, backgroundColor: 'rgba(255,255,255,0.16)' }} />
        <View pointerEvents="none" style={{ position: 'absolute', left: -80, bottom: -120, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(0,0,0,0.14)' }} />
        <Text pointerEvents="none" style={{ position: 'absolute', right: -6, bottom: 40, fontSize: 120, opacity: t.illOp, transform: [{ rotate: '-10deg' }] }}>{t.ill}</Text>
        <Text style={{ textAlign: 'center', fontSize: 12, color: t.fg, opacity: 0.85 }}>{title} · {months[new Date().getMonth()]}</Text>
        <Text style={{ textAlign: 'center', fontSize: 32, fontWeight: '800', color: t.fg, letterSpacing: -0.5 }} numberOfLines={1} adjustsFontSizeToFit>{stats ? fmt(val) : '…'}</Text>
        <View style={{ alignSelf: 'center', backgroundColor: t.light ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.22)', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 12 }}>
          <Text style={{ fontSize: 13, fontWeight: '800', color: t.fg }}>{pill}</Text>
        </View>
        {chips.length ? (
          <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
            {chips.map((c) => (
              <View key={c.label} style={{ flex: 1, backgroundColor: glass, borderWidth: 1, borderColor: t.light ? 'rgba(59,42,8,0.12)' : 'rgba(255,255,255,0.22)', borderRadius: 12, paddingVertical: 6, paddingHorizontal: 4, alignItems: 'center' }}>
                <Text style={{ fontSize: 14, fontWeight: '800', color: t.fg }} numberOfLines={1} adjustsFontSizeToFit>{c.value}</Text>
                <Text style={{ fontSize: 10, color: t.fg, opacity: 0.9, textAlign: 'center' }} numberOfLines={1}>{c.label}</Text>
              </View>
            ))}
          </View>
        ) : null}
      </Pressable>
      <Text style={{ fontSize: 12, fontWeight: '700', color: colors.textMuted, letterSpacing: 0.5, marginTop: 4 }}>ԱՅՍՕՐ</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {tiles.map((l, i) => {
          const x = parse(l)!;
          const k = (l.todo || l.warn) && x.n > 0 ? 'warn' : l.color === colors.primary ? 'ok' : 'none';
          const bg = k === 'warn' ? colors.warnBg : k === 'ok' ? colors.primarySoft : colors.card;
          const fg = k === 'warn' ? colors.warnText : k === 'ok' ? colors.primaryText : colors.text;
          return (
            <Pressable key={i} accessibilityRole={l.onPress ? 'button' : undefined} accessibilityLabel={l.text} disabled={!l.onPress} onPress={l.onPress}
              style={{ flexGrow: 1, flexBasis: '30%', backgroundColor: bg, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 6, alignItems: 'center', borderWidth: k === 'none' ? 1 : 0, borderColor: colors.border }}>
              <Text style={{ fontSize: 24, fontWeight: '800', color: fg }}>{x.n}</Text>
              <Text style={{ fontSize: 12, color: k === 'none' ? colors.textMuted : fg, textAlign: 'center' }} numberOfLines={2}>{x.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {rows.map((l, i) => (
        <Pressable key={i} accessibilityRole={l.onPress ? 'button' : undefined} disabled={!l.onPress} onPress={l.onPress}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: l.warn ? colors.warnBg : colors.card, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 12, borderWidth: l.warn ? 0 : 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 14 }}>{l.icon ?? '•'}</Text>
          <Text style={{ flexShrink: 1, fontSize: 14, color: l.warn ? colors.warnText : colors.text, fontWeight: l.warn ? '700' : '400' }}>{l.text}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** ամսվա սկզբից (մինչև հիմա) եղած տարրերի տարբեր արժեքների թիվը (օր.՝ մատակարար, խանութ) */
export function monthDistinct<T>(rows: T[], at: (r: T) => string | undefined, key: (r: T) => string) {
  const d = new Date();
  const from = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  return new Set(rows.filter((r) => { const a = at(r); return !!a && new Date(a).getTime() >= from; }).map(key)).size;
}
/** միջին պատվեր՝ «38 000 ֏» */
export const avgOrder = (st: ReturnType<typeof useMonthStats>) => (st && st.count ? formatAmdShort(st.amount / st.count) : '—');

const formatAmdShort = (n: number) => `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')} ֏`;
