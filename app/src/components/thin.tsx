// SPEC §184, §188, §189. «Նուրբ» ոճ (Իմ դիրքը, Թոփ, գնորդի էջ, Հաշվետվություն, Վճարումներ, Մատյան).
// 1px եզր, 22 շառավիղ, բարակ վերնագիր և թվեր։ Գույները՝ `colors`-ից՝ ամեն render-ում (թեման փոխվում է)։
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, Text, View } from 'react-native';

import { colors } from '@/lib/theme';
import { styles } from '@/lib/ui';

export const thin = () => ({ borderWidth: 1, borderColor: colors.border, borderRadius: 22, backgroundColor: colors.card, padding: 16 } as const);
export const cap = () => ({ fontSize: 12, color: colors.textMuted, letterSpacing: 0.4 } as const);
/** §195. քարտի վերնագիր՝ փոքր մոխրագույն մեծատառ (ԻՄ ԿՈԴԵՐԸ, ԹԻՄԸ · 3) */
/** անուն քարտում (ֆիրմա, գնորդ, աշխատող)՝ 17, սովորական */
export const big = () => ({ fontSize: 17, color: colors.text } as const);
export const head = () => ({ fontSize: 12, color: colors.textMuted, letterSpacing: 0.6, textTransform: 'uppercase' } as const);

/** ‹ + վերնագիր (բարակ) + ենթագիր + աջ կողմի կոճակ */
export function PageHead({ title, sub, right, onBack }: { title: string; sub?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} hitSlop={12}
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
export function StatRow({ caption, items, side }: { caption?: string; items: { label: string; value: string; color?: string }[]; side?: 'firm' | 'shop' }) {
  const edge = side === 'firm' ? colors.brandText : side === 'shop' ? colors.primaryText : colors.border; // §195. գլխավոր տող՝ գունավոր եզր
  return (
    <View style={[thin(), { borderColor: edge, paddingHorizontal: 4, paddingVertical: 12, gap: 8 }]}>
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

/** §195. Էջի գլխավոր բանը՝ նուրբ գունավոր եզրով և մեծ բարակ թվով.
 * `firm`՝ բորդո (մատակարարի կողմ), `shop`՝ կանաչ (գնորդի կողմ), `warn`՝ նարնջագույն (պարտք/խնդիր) */
export function Focus({ label, value, sub, side, onPress }: { label: string; value: string; sub?: string; side: 'firm' | 'shop' | 'warn'; onPress?: () => void }) {
  const c = side === 'firm' ? colors.brandText : side === 'shop' ? colors.primaryText : colors.accent;
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${label}՝ ${value}`} disabled={!onPress} onPress={onPress}
      style={[thin(), { borderColor: c, gap: 2 }]}>
      <Text style={cap()}>{label.toUpperCase()}</Text>
      <Text style={{ fontSize: 34, fontWeight: '300', color: c }} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {sub ? <Text style={styles.muted}>{sub}</Text> : null}
    </Pressable>
  );
}
