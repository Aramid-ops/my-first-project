// SPEC §130. 🧭 Ուղեցույց («👤 Ես»-ից). նույն ծանոթացման ցանկը, միշտ հասանելի (նաև ✕-ից կամ ավարտելուց հետո)
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { TourCard } from '@/components/guide';
import { bossTour, managerTour } from '@/lib/guide';
import { firmHasAdmin } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Screen, Title } from '@/lib/ui';

export default function GuidePage() {
  const { session, employees, firms } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  if (!me || (me.role !== 'admin' && me.role !== 'manager')) return <Redirect href="/" />;
  const groups = me.role === 'admin' ? bossTour : managerTour(!firmHasAdmin(employees, firms.find((f) => f.id === me.firmId)));
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t("Ամեն էջում՝ «ⓘ Ինչպես է աշխատում»")}>{t('🧭 Ուղեցույց')}</Title>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        <TourCard who={me.role} groups={groups} always />
      </ScrollView>
    </Screen>
  );
}
