// ⬇️ Ներքև քաշել՝ թարմացնել (SPEC §100). ScrollView + RefreshControl. թարմացնում է հիմնական տվյալները
// և էջի սեփականը (onRefresh՝ Live շուկա, չաթեր, հաշվետվություն…)։ Կայքում՝ բրաուզերն ինքն է էջը նորից բեռնում
import { useState, type ComponentProps } from 'react';
import { RefreshControl, ScrollView } from 'react-native';

import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';

export function RefreshScroll({ onRefresh, ...props }: ComponentProps<typeof ScrollView> & { onRefresh?: () => unknown }) {
  const { reload } = useStore();
  const [busy, setBusy] = useState(false);
  const refresh = async () => {
    setBusy(true);
    try {
      await Promise.all([reload(), onRefresh?.()]);
    } catch {
      // ինտերնետ չկա՝ մնում են պահված տվյալները
    } finally {
      setBusy(false);
    }
  };
  return (
    <ScrollView
      {...props}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={refresh} tintColor={colors.primary} colors={[colors.primary]} />}
    />
  );
}
