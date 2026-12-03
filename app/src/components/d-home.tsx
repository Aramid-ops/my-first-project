// «Դ» գլխավոր էջի ընդհանուր մասեր (SPEC §37, docs/design/*.png).
// Վերնագիր (անուն/դեր, ☀️/🌙, ամսաթիվ) → կլոր դիագրամ + թվեր → բորդո «հաջորդ գործ» քարտ (սահեցվող, շրջանաձև)
// → մեծ սալիկներ 2×N → «Այսօր» → լողացող ընտրացանկ՝ մեջտեղում գլխավոր գործողությամբ։
import { useRef, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, View, type LayoutChangeEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ThemeToggle } from '@/components/theme-switch';
import { colors, radius } from '@/lib/theme';
import { BordoGrid, styles } from '@/lib/ui';

const wd = ['կիր', 'երկ', 'երք', 'չրք', 'հնգ', 'ուրբ', 'շբթ'];
const mo = ['հուն', 'փետ', 'մար', 'ապր', 'մայ', 'հուն', 'հուլ', 'օգս', 'սեպ', 'հոկ', 'նոյ', 'դեկ'];
// Գույները՝ theme.ts-ից (նույնն են երկու թեմայում)
export const GOLD = colors.gold;
export const ORANGE = colors.accent;
export const YELLOW = colors.yellow;
export const BLUE = colors.blue;

/** 1. Վերնագիր */
export function DHeader({ sub, name, right }: { sub: string; name: string; right?: ReactNode }) {
  const d = new Date();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={styles.muted} numberOfLines={1}>{sub}</Text>
        <Text style={{ fontSize: 22, fontWeight: '800', color: colors.text }} numberOfLines={1}>Բարև, {name}</Text>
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

/** 2. Կլոր դիագրամ (60 գծիկ, առանց SVG) + կողքի թվեր */
export function Ring({ segments, center, sub, legend, onPress }: { segments: Segment[]; center: string | number; sub: string; legend: Legend[]; onPress?: () => void }) {
  const N = 60;
  const size = 124;
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0);
  // ամեն գծիկի գույնը՝ ըստ հատվածների համամասնության
  const tick = (i: number) => {
    if (!total) return colors.border;
    let acc = 0;
    for (const sg of segments) {
      acc += (Math.max(0, sg.value) / total) * N;
      if (i < Math.round(acc)) return sg.color;
    }
    return colors.border;
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginVertical: 8 }}>
      <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={{ width: size, height: size }}>
        {Array.from({ length: N }, (_, i) => (
          <View key={i} style={{ position: 'absolute', left: size / 2 - 3, top: 0, width: 6, height: size, alignItems: 'center', transform: [{ rotate: `${(i * 360) / N}deg` }] }}>
            <View style={{ width: 6, height: 16, borderRadius: 3, backgroundColor: tick(i) }} />
          </View>
        ))}
        <View style={{ position: 'absolute', left: 20, top: 20, right: 20, bottom: 20, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: String(center).length > 5 ? 18 : 26, fontWeight: '800', color: colors.text }} numberOfLines={1} adjustsFontSizeToFit>{center}</Text>
          <Text style={{ fontSize: 11, color: colors.textMuted, textAlign: 'center' }} numberOfLines={2}>{sub}</Text>
        </View>
      </Pressable>
      <View style={{ flex: 1, gap: 6 }}>
        {legend.map((l, i) => (
          <Pressable key={i} accessibilityRole={l.onPress ? 'button' : undefined} disabled={!l.onPress} onPress={l.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            {l.color ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: l.color }} /> : <Text style={{ fontSize: 14 }}>{l.icon}</Text>}
            <Text style={{ flex: 1, fontSize: 14, color: l.warn ? colors.warnText : colors.text, fontWeight: l.warn ? '700' : '400' }}>{l.text}</Text>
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
  tone?: 'bordo' | 'blue';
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
            return (
              <View key={f.key} style={{ width: w, borderRadius: radius.xl, padding: 16, gap: 4, backgroundColor: blue ? colors.focusBlue : colors.dark, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', overflow: 'hidden' }}>
                {blue ? null : <BordoGrid />}
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <Text style={{ color: blue ? colors.focusBlueLabel : colors.gold, fontSize: 12, fontWeight: '800', letterSpacing: 0.4, flex: 1 }} numberOfLines={1}>{f.label}</Text>
                  {items.length > 1 ? (
                    <Pressable accessibilityRole="button" accessibilityLabel="Հաջորդը" onPress={() => go(cur + 1)} hitSlop={10}>
                      <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>{cur + 1} / {items.length} ▸</Text>
                    </Pressable>
                  ) : null}
                </View>
                <Pressable accessibilityRole={f.onPress ? 'button' : undefined} disabled={!f.onPress} onPress={f.onPress}>
                  <Text style={{ color: '#FFFFFF', fontSize: 21, fontWeight: '800' }} numberOfLines={1}>{f.title}{f.onPress ? ' ›' : ''}</Text>
                </Pressable>
                {f.sub ? <Text style={{ color: colors.onDarkMuted, fontSize: 14 }}>{f.sub}</Text> : null}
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
                      <Pressable accessibilityRole="button" onPress={f.primary.onPress} style={{ flex: 1, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                        <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{f.primary.label}</Text>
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
              style={{ width: i === cur ? 18 : 7, height: 7, borderRadius: 4, backgroundColor: i === cur ? colors.dark : colors.borderStrong }} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

export type TileItem = { icon: string; title: string; sub?: string; warn?: boolean; badge?: number; tint?: string; onPress: () => void };

/** 4. Մեծ սալիկներ 2×N */
export function Tiles({ items }: { items: TileItem[] }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginVertical: 6 }}>
      {items.map((t) => (
        <Pressable key={t.title} accessibilityRole="button" accessibilityLabel={t.title} onPress={t.onPress}
          style={({ pressed }) => ({ width: '47%', flexGrow: 1, minHeight: 104, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 20, padding: 13, justifyContent: 'space-between', opacity: pressed ? 0.85 : 1 })}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <View style={{ width: 42, height: 42, borderRadius: 13, backgroundColor: t.tint ?? colors.muteBg, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 21 }}>{t.icon}</Text>
            </View>
            {t.badge ? (
              <View style={{ minWidth: 24, height: 24, borderRadius: 12, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '800' }}>{t.badge}</Text>
              </View>
            ) : null}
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

export type Ev = { icon: string; color: string; title: string; sub?: string; onPress?: () => void };

/** 5. «Այսօր» ժամանակագրություն */
export function Today({ items, title = 'Այսօր', onAll }: { items: Ev[]; title?: string; onAll?: () => void }) {
  if (!items.length) return null;
  return (
    <View style={{ marginTop: 10 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 10 }}>
        <Text style={[styles.strong, { fontSize: 17 }]}>{title}</Text>
        {onAll ? (
          <Pressable accessibilityRole="button" onPress={onAll} hitSlop={8}>
            <Text style={{ color: colors.primaryText, fontWeight: '600' }}>Բոլորը →</Text>
          </Pressable>
        ) : null}
      </View>
      {items.map((e, i) => (
        <Pressable key={i} accessibilityRole={e.onPress ? 'button' : undefined} disabled={!e.onPress} onPress={e.onPress} style={{ flexDirection: 'row', gap: 12, paddingBottom: 14 }}>
          <View style={{ alignItems: 'center' }}>
            <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: e.color, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 14, color: '#FFFFFF' }}>{e.icon}</Text>
            </View>
            {i < items.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: colors.border, marginTop: 2 }} /> : null}
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.strong, { fontSize: 14 }]}>{e.title}</Text>
            {e.sub ? <Text style={styles.muted}>{e.sub}</Text> : null}
          </View>
        </Pressable>
      ))}
    </View>
  );
}

export type FNav = { key: string; icon: string; label: string; onPress: () => void; badge?: number };

/** 6. Լողացող ընտրացանկ, մեջտեղում՝ գլխավոր գործողություն (բորդո) */
export function FloatNav({ items, active, center }: { items: FNav[]; active: string; center?: { icon: string; label: string; onPress: () => void } }) {
  const insets = useSafeAreaInsets();
  const half = Math.ceil(items.length / 2);
  const btn = (it: FNav) => (
    <Pressable key={it.key} accessibilityRole="tab" accessibilityLabel={it.label} accessibilityState={{ selected: active === it.key }} onPress={it.onPress}
      style={{ flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 50 }}>
      <Text style={{ fontSize: 20 }}>{it.icon}</Text>
      <Text style={{ fontSize: 10, color: active === it.key ? colors.primaryText : colors.textMuted, fontWeight: active === it.key ? '800' : '400' }} numberOfLines={1}>{it.label}</Text>
      {it.badge ? (
        <View style={{ position: 'absolute', top: 2, right: '22%', minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
          <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>{it.badge}</Text>
        </View>
      ) : null}
    </Pressable>
  );
  return (
    <View style={{ marginHorizontal: -8, marginBottom: Math.max(insets.bottom, 10), marginTop: 6, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 24, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, paddingVertical: 4,
      shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 }}>
      {items.slice(0, half).map(btn)}
      {center ? (
        <Pressable accessibilityRole="button" accessibilityLabel={center.label} onPress={center.onPress}
          style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center', marginHorizontal: 4 }}>
          <Text style={{ fontSize: 24, color: '#FFFFFF' }}>{center.icon}</Text>
        </Pressable>
      ) : null}
      {items.slice(half).map(btn)}
    </View>
  );
}

/** Սալիկի պատկերակի ֆոնի թեթև գույներ */
export const tint = {
  bordo: 'rgba(122,35,56,0.18)',
  yellow: 'rgba(242,179,61,0.22)',
  orange: 'rgba(245,158,11,0.2)',
  green: 'rgba(28,138,92,0.2)',
  blue: 'rgba(56,189,248,0.2)',
};
