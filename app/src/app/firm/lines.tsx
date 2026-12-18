// Մենեջերի «Գծեր, առաքման օրեր և վերջնաժամ». իր գնորդների գծերը, իսկ եթե ֆիրման ղեկավար չունի՝ բոլորը
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { LinesEditor, LinesExplainer } from '@/components/lines-editor';
import { firmHasAdmin } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { Screen, Title } from '@/lib/ui';
import { colors } from '@/lib/theme';
import { HelpBox } from '@/components/guide';

export default function ManagerLines() {
  const { session, employees, links, lines, firms, perms } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  if (!me) return <Redirect href="/" />;
  const hasAdmin = firmHasAdmin(employees, firms.find((f) => f.id === me.firmId));
  // մենեջերը տեսնում է բոլոր գծերը, գնորդների ցուցակում՝ միայն իրենները (ներքին աշխատողը՝ բոլորը)
  const mine = lines.filter((l) => l.firmId === me.firmId);
  const shopIds = links.filter((x) => x.firmId === me.firmId && x.status === 'active' && (me.role !== 'manager' || !hasAdmin || x.managerId === me.id)).map((x) => x.shopId);
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title>{t('Գծեր և վերջնաժամ')}</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
        <HelpBox id="lines" />
        <LinesExplainer />
        <LinesEditor lines={mine} firmId={me.firmId} canCreate={perms.includes('lines')} shopIds={shopIds} />
      </ScrollView>
    </Screen>
  );
}
