// SPEC §184, §188, §189. «Նուրբ» ոճ (Իմ դիրքը, Թոփ, գնորդի էջ, Հաշվետվություն, Վճարումներ, Մատյան).
// 1px եզր, 22 շառավիղ, բարակ վերնագիր և թվեր։ Գույները՝ `colors`-ից՝ ամեն render-ում (թեման փոխվում է)։
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { colors } from '@/lib/theme';
import { styles } from '@/lib/ui';

export const thin = () => ({ borderWidth: 1, borderColor: colors.border, borderRadius: 22, backgroundColor: colors.card, padding: 16 } as const);
export const cap = () => ({ fontSize: 12, color: colors.textMuted, letterSpacing: 0.4 } as const);
export const head = () => ({ fontSize: 17, color: colors.text } as const);

/** ‹ + վերնագիր (բարակ) + ենթագիր + աջ կողմի կոճակ */
export function PageHead({ title, sub, right, onBack }: { title: string; sub?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Հետ" hitSlop={12}
        onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}>
        <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
      </Pressable>
      <View style={{ flex: 1, gap: 2 }}>
        {sub ? <Text style={styles.sub} numberOfLines={2}>{sub}</Text> : null}
        <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }} numberOfLines={2}>{title}</Text>
      </View>
      {right}
    </View>
  );
}

/** Թվերի տող՝ բարակ բաժանարարներով (վերևում՝ մեծատառ ենթավերնագիր) */
export function StatRow({ caption, items }: { caption?: string; items: { label: string; value: string; color?: string }[] }) {
  return (
    <View style={[thin(), { paddingHorizontal: 4, paddingVertical: 12, gap: 8 }]}>
      {caption ? <Text style={[cap(), { textAlign: 'center' }]}>{caption}</Text> : null}
      <View style={{ flexDirection: 'row' }}>
        {items.map((x, i) => (
          <View key={x.label} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? 1 : 0, borderColor: colors.border, paddingHorizontal: 4 }}>
            <Text style={{ fontSize: 18, fontWeight: '300', color: x.color ?? colors.text }} numberOfLines={1} adjustsFontSizeToFit>{x.value}</Text>
            <Text style={cap()} numberOfLines={1}>{x.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** `Title`-ի բարակ տարբերակը (էջի գլխին, «‹»-ի կողքին). սկզբի էմոջին՝ հանվում է */
export function ThinTitle({ children, sub }: { children: ReactNode; sub?: string }) {
  const text = typeof children === 'string' ? children.replace(/^[^\p{L}«]+/u, '') : children;
  return (
    <View style={{ gap: 2, marginBottom: 12, flexShrink: 1 }}>
      {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }}>{text}</Text>
    </View>
  );
}
