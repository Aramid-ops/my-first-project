// Մենեջերի գլխավոր էջի մասերը (SPEC §54, §101). «Սկսեք այստեղից» և մեծ քառակուսիներ
import { t } from '@/lib/i18n';
import { Pressable, Text, View } from 'react-native';

import { Tiles } from '@/components/d-home';
import { cap, thin } from '@/components/thin';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

/** soft՝ օգնող քայլ (օր.՝ «բացեք էջը»). քարտը չի պահում, եթե հիմնականներն արված են (§131) */
export type StartStep = { label: string; done: boolean; onPress: () => void; soft?: boolean; sub?: string };

/** §101, §196. Նորեկի քարտ՝ նուրբ. սպիտակ, բորդո բարակ եզր, քայլերը առանց էմոջիի, կանաչ գիծ և կոճակ՝ առաջին չարվածին */
export function StartCard({ steps, action, onHide }: { steps: StartStep[]; action: string; onHide?: () => void }) {
  const done = steps.filter((x) => x.done).length;
  const next = steps.find((x) => !x.done);
  const clean = (t: string) => t.replace(/^[^\p{L}«]+/u, '');
  return (
    <View style={{ ...thin(), borderColor: colors.brandText, gap: 6, marginVertical: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={[cap(), { flex: 1 }]}>{t('ՍԿՍԵՔ ԱՅՍՏԵՂԻՑ · {done} / {a}', { done, a: steps.length })}</Text>
        {onHide ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Թաքցնել")} hitSlop={12} onPress={onHide}>
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>{t('✕ Հետո')}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ height: 3, borderRadius: 2, backgroundColor: colors.border, marginVertical: 4 }}>
        <View style={{ height: 3, borderRadius: 2, width: `${(done / steps.length) * 100}%`, backgroundColor: colors.primaryText }} />
      </View>
      {steps.map((x, i) => (
        <Pressable key={x.label} accessibilityRole="button" onPress={x.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
          <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: 1, alignItems: 'center', justifyContent: 'center',
            borderColor: x.done ? colors.primaryText : x === next ? colors.brandText : colors.border, backgroundColor: x.done ? colors.primarySoft : 'transparent' }}>
            <Text style={{ fontSize: 12, color: x.done ? colors.primaryText : colors.text }}>{x.done ? '✓' : i + 1}</Text>
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: x.done ? colors.textMuted : colors.text, fontSize: 16, fontWeight: '300', textDecorationLine: x.done ? 'line-through' : 'none' }}>{clean(x.label)}</Text>
            {x.sub && !x.done ? <Text style={styles.muted}>{x.sub}</Text> : null}
          </View>
          {x.done ? null : <Text style={{ color: colors.textMuted }}>›</Text>}
        </Pressable>
      ))}
      {next ? (
        <Pressable accessibilityRole="button" onPress={next.onPress} style={{ minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', marginTop: 6 }}>
          <Text style={{ color: '#FFFFFF' }}>{clean(action)}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Մեծ քառակուսիներ 2 շարքով (SPEC §74) */
export function Shortcuts({ items }: { items: { icon: string; label: string; sub?: string; badge?: number; onPress: () => void }[] }) {
  return <Tiles items={items.map((it) => ({ icon: it.icon, title: it.label, sub: it.sub, badge: it.badge, onPress: it.onPress }))} />;
}
