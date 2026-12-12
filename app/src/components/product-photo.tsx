// SPEC §143. Ապրանքի նկար՝ մեր միանման ֆոնի վրա (ամբողջ նկարը երևում է, չի կտրվում), որ քարտերը կոկիկ ու նման լինեն։
import { Image } from 'expo-image';
import type { DimensionValue } from 'react-native';
import { Text, View } from 'react-native';

import { offPct } from '@/lib/prices';
import { formatAmd } from '@/lib/rules';
import { colors } from '@/lib/theme';

/** `off`՝ §145 զեղչի % (կարմիր «−N%» նկարի ներքևի անկյունում) */
export function ProductPhoto({ uri, width, height, radius = 12, label, off }: { uri: string; width: DimensionValue; height: DimensionValue; radius?: number; label?: string; off?: number }) {
  return (
    <View style={{ width, height, borderRadius: radius, backgroundColor: colors.muteBg, padding: 4, overflow: 'hidden' }}>
      <Image source={{ uri }} style={{ flex: 1, borderRadius: Math.max(radius - 4, 4) }} contentFit="contain" accessibilityLabel={label} />
      {off ? <OffBadge pct={off} style={{ position: 'absolute', left: 4, bottom: 4 }} /> : null}
    </View>
  );
}

/** 🏷 −N% պիտակ (նկարի վրա կամ անվան կողքին, երբ նկար չկա) */
export function OffBadge({ pct, style }: { pct: number; style?: object }) {
  return (
    <View style={[{ alignSelf: 'flex-start', backgroundColor: colors.danger, borderRadius: 6, paddingHorizontal: 5, paddingVertical: 1 }, style]}>
      <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>−{pct}%</Text>
    </View>
  );
}

/** Գին՝ զեղչի դեպքում հին գինը գծված + «−N%» */
export function PriceTag({ price, base, suffix = '' }: { price: number; base?: number; suffix?: string }) {
  const off = base ? offPct(price, base) : 0;
  return (
    <View style={{ alignItems: 'flex-end' }}>
      <Text style={{ fontSize: 16, fontWeight: '700', color: off ? colors.danger : colors.text }}>{formatAmd(price)}{suffix}</Text>
      {off ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={{ fontSize: 12, color: colors.textMuted, textDecorationLine: 'line-through' }}>{formatAmd(base!)}</Text>
          <OffBadge pct={off} />
        </View>
      ) : null}
    </View>
  );
}
