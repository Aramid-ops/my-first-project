// SPEC §143. Ապրանքի նկար՝ մեր միանման ֆոնի վրա (ամբողջ նկարը երևում է, չի կտրվում), որ քարտերը կոկիկ ու նման լինեն։
import { Image } from 'expo-image';
import type { DimensionValue } from 'react-native';
import { View } from 'react-native';

import { colors } from '@/lib/theme';

export function ProductPhoto({ uri, width, height, radius = 12, label }: { uri: string; width: DimensionValue; height: DimensionValue; radius?: number; label?: string }) {
  return (
    <View style={{ width, height, borderRadius: radius, backgroundColor: colors.muteBg, padding: 4, overflow: 'hidden' }}>
      <Image source={{ uri }} style={{ flex: 1, borderRadius: Math.max(radius - 4, 4) }} contentFit="contain" accessibilityLabel={label} />
    </View>
  );
}
