// Հաշվի քաղվածք մեկ մատակարարի հետ (SPEC §52, §104). ցանկը՝ ընդհանուր `DebtStatement` բաղադրիչով
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { DebtStatement } from '@/components/debt-statement';
import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Logo, Screen, styles, Title } from '@/lib/ui';

export default function ShopDebt() {
  const { firmId } = useLocalSearchParams<{ firmId: string }>();
  const { session, firms, debts, moneyHidden } = useStore();
  // §83. պահեստի աշխատողը գումարները չի տեսնում
  const shopId = session?.kind === 'shop' && !moneyHidden ? session.shopId : undefined;
  const firm = firms.find((f) => f.id === firmId);
  if (!shopId || !firmId) return <Redirect href="/" />;
  const debt = debts.find((d) => d.shopId === shopId && d.firmId === firmId)?.debt ?? 0;
  const name = firm?.name ?? '';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/shop/debts'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        {firm ? <Logo name={name} uri={firm.logoUrl} bg={firm.color.bg} fg={firm.color.fg} size={40} /> : null}
        <Title sub="📒 Հաշվի պատմություն">{name}</Title>
      </View>
      <View style={[styles.card, { marginBottom: 10, alignItems: 'center', gap: 2 }]}>
        <Text style={styles.muted}>{debt < 0 ? 'Կանխավճար' : 'Պարտք'}</Text>
        <Text style={{ fontSize: 26, fontWeight: '800', color: debt > 0 ? colors.brandText : colors.primaryText }}>{formatAmd(Math.abs(debt))}</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <DebtStatement shopId={shopId} firmId={firmId} side="shop" name={name} />
      </ScrollView>
    </Screen>
  );
}
