// Մենեջերի գլխավոր էջի թեթև մասերը (SPEC §54). սպասող պատվերի կոմպակտ քարտ և 3 փոքր կոճակ
import { Pressable, Text, View } from 'react-native';

import { Tiles } from '@/components/d-home';
import { colors, radius } from '@/lib/theme';
import { Button, ShopLogo, styles } from '@/lib/ui';

type Act = { label: string; onPress: () => void; kind?: 'primary' | 'dark' };

/** Խանութի լոգո, անուն, մեկ տող մանրամասն և 2 կոճակ. քարտը սեղմելիս՝ բացվում է պատվերը */
export function WaitCard({ name, logo, sub, onOpen, secondary, primary }: { name: string; logo?: string | null; sub: string; onOpen: () => void; secondary: Act; primary: Act }) {
  return (
    <View style={[styles.card, { gap: 10, paddingVertical: 12 }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${name}՝ բացել պատվերը`} onPress={onOpen} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <ShopLogo name={name} uri={logo ?? undefined} size={38} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.strong, { fontSize: 15 }]} numberOfLines={1}>{name}</Text>
          <Text style={styles.muted} numberOfLines={1}>{sub}</Text>
        </View>
        <Text style={{ fontSize: 22, color: colors.textMuted }}>›</Text>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="outline" label={secondary.label} onPress={secondary.onPress} style={{ flex: 1 }} />
        <Button kind={primary.kind ?? 'primary'} label={primary.label} onPress={primary.onPress} style={{ flex: 1 }} />
      </View>
    </View>
  );
}

/** Մեծ քառակուսիներ 2 շարքով (SPEC §74. փոքր կոճակների փոխարեն, որ էջը դատարկ չլինի) */
export function Shortcuts({ items }: { items: { icon: string; label: string; sub?: string; badge?: number; onPress: () => void }[] }) {
  return <Tiles items={items.map((it) => ({ icon: it.icon, title: it.label, sub: it.sub, badge: it.badge, onPress: it.onPress }))} />;
}
