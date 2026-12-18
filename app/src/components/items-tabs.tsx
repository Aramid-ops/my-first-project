// §102, §118. [Պատվերներ | 📋 Իմ ապրանքները]՝ գնորդ և ամեն պահեստ
import { t } from '@/lib/i18n';
import { Pressable, Text, View } from 'react-native';

import { colors, radius } from '@/lib/theme';

export function ItemsTabs({ items, onChange }: { items: boolean; onChange: (items: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.border, borderRadius: radius.md, padding: 4, marginVertical: 6 }}>
      {([[false, t('Պատվերներ')], [true, t('📋 Իմ ապրանքները')]] as const).map(([k, label]) => (
        <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: items === k }} onPress={() => onChange(k)}
          style={{ flex: 1, minHeight: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: items === k ? colors.card : 'transparent' }}>
          <Text style={{ fontWeight: '400', color: items === k ? colors.text : colors.textMuted }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
