// Մենեջերի գլխավոր էջի մասերը (SPEC §54, §101). «🚀 Սկսեք այստեղից» և մեծ քառակուսիներ
import { Pressable, Text, View } from 'react-native';

import { Tiles } from '@/components/d-home';
import { colors, radius } from '@/lib/theme';

/** soft՝ օգնող քայլ (օր.՝ «բացեք էջը»). քարտը չի պահում, եթե հիմնականներն արված են (§131) */
export type StartStep = { label: string; done: boolean; onPress: () => void; soft?: boolean; sub?: string };

/** §101. Նորեկի բորդո քարտ. քայլերը, «2 / 4 արված», կանաչ կոճակ՝ առաջին չարվածին */
export function StartCard({ steps, action, onHide }: { steps: StartStep[]; action: string; onHide?: () => void }) {
  const done = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);
  return (
    <View style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 16, gap: 6, marginVertical: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, color: '#FFFFFF', fontSize: 19, fontWeight: '800' }}>🚀 Սկսեք այստեղից</Text>
        {onHide ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Թաքցնել" hitSlop={12} onPress={onHide}>
            <Text style={{ color: colors.onDarkMuted, fontSize: 13 }}>✕ Հետո</Text>
          </Pressable>
        ) : null}
      </View>
      <Text style={{ color: colors.onDarkMuted, fontSize: 13 }}>{done} / {steps.length} արված</Text>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.18)' }}>
        <View style={{ height: 6, borderRadius: 3, width: `${(done / steps.length) * 100}%`, backgroundColor: colors.primary }} />
      </View>
      {steps.map((x, i) => (
        <Pressable key={x.label} accessibilityRole="button" onPress={x.onPress} style={{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.12)' }}>
          <Text style={{ color: x.done ? colors.onDarkMuted : '#FFFFFF', fontSize: 15, fontWeight: x === next ? '800' : '400' }}>
            {x.done ? '✓' : `${i + 1}.`} {x.label}{x.done ? '' : ' ›'}
          </Text>
          {x.sub && !x.done ? <Text style={{ color: colors.onDarkMuted, fontSize: 12 }}>{x.sub}</Text> : null}
        </Pressable>
      ))}
      {next ? (
        <Pressable accessibilityRole="button" onPress={next.onPress} style={{ minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 6 }}>
          <Text style={{ color: '#FFFFFF', fontWeight: '800' }}>{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Մեծ քառակուսիներ 2 շարքով (SPEC §74) */
export function Shortcuts({ items }: { items: { icon: string; label: string; sub?: string; badge?: number; onPress: () => void }[] }) {
  return <Tiles items={items.map((it) => ({ icon: it.icon, title: it.label, sub: it.sub, badge: it.badge, onPress: it.onPress }))} />;
}
