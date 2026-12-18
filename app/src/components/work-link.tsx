// 💼 «Աշխատանք» — վերնագրի փոքր հղում
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { styles } from '@/lib/ui';

export function WorkLink() {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("Աշխատանք")} onPress={() => router.push('/work')} hitSlop={12}>
      <Text style={styles.muted}>💼</Text>
    </Pressable>
  );
}
