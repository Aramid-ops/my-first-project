// §102, §118. [Պատվերներ | 📋 Իմ ապրանքները]՝ խանութ և ամեն պահեստ
import { Pressable, Text, View } from 'react-native';

import { colors, radius } from '@/lib/theme';

export function ItemsTabs({ items, onChange }: { items: boolean; onChange: (items: boolean) => void }) {
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.border, borderRadius: radius.md, padding: 4, marginVertical: 6 }}>
      {([[false, 'Պատվերներ'], [true, '📋 Իմ ապրանքները']] as const).map(([k, label]) => (
        <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: items === k }} onPress={() => onChange(k)}
          style={{ flex: 1, minHeight: 40, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center', backgroundColor: items === k ? colors.card : 'transparent' }}>
          <Text style={{ fontWeight: '700', color: items === k ? colors.text : colors.textMuted }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}
