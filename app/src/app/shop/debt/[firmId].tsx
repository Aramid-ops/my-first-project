// Հաշվի քաղվածք մեկ մատակարարի հետ (SPEC §52, §104). ցանկը՝ ընդհանուր `DebtStatement` բաղադրիչով
import { t } from '@/lib/i18n';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { DebtStatement } from '@/components/debt-statement';
import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Screen } from '@/lib/ui';
import { PageHead, StatRow } from '@/components/thin';

export default function ShopDebt() {
  const { firmId } = useLocalSearchParams<{ firmId: string }>();
  const { session, firms, debts, moneyHidden } = useStore();
  // §83. պահեստի աշխատողը գումարները չի տեսնում
  const shopId = session?.kind === 'shop' && !moneyHidden ? session.shopId : undefined;
  const firm = firms.find((f) => f.id === firmId);
  if (!shopId || !firmId) return <Redirect href="/" />;
  const d = debts.find((x) => x.shopId === shopId && x.firmId === firmId);
  const debt = d?.debt ?? 0;
  const name = firm?.name ?? '';

  return (
    <Screen>
      <PageHead title={name} sub={t("📒 Հաշվի պատմություն")} onBack={() => (router.canGoBack() ? router.back() : router.replace('/shop/debts'))} />
      <View style={{ marginBottom: 10 }}>
        <StatRow side="shop" items={[
          { label: debt < 0 ? t('կանխավճար') : t('պարտք'), value: formatAmd(Math.abs(debt)), color: debt > 0 ? colors.brandText : colors.primaryText },
          ...(d?.delivered ? [{ label: t('առաքված'), value: formatAmd(d.delivered) }, { label: t('վճարված'), value: formatAmd(d.paid), color: colors.primaryText }] : []),
        ]} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 24 }}>
        <DebtStatement shopId={shopId} firmId={firmId} side="shop" name={name} />
      </ScrollView>
    </Screen>
  );
}
