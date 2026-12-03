// Մենեջերի գլխավոր էջի թեթև մասերը (SPEC §54). սպասող պատվերի կոմպակտ քարտ և 3 փոքր կոճակ
import { Pressable, Text, View } from 'react-native';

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

/** 3 փոքր կոճակ մեկ շարքով (մեծ սալիկների փոխարեն) */
export function Shortcuts({ items }: { items: { icon: string; label: string; badge?: number; onPress: () => void }[] }) {
  return (
    <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
      {items.map((it) => (
        <Pressable key={it.label} accessibilityRole="button" accessibilityLabel={it.label} onPress={it.onPress}
          style={{ flex: 1, alignItems: 'center', gap: 4, paddingVertical: 12, borderRadius: radius.md, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }}>
          <Text style={{ fontSize: 22 }}>{it.icon}</Text>
          <Text style={{ fontSize: 12, fontWeight: '700', color: colors.text }} numberOfLines={1}>{it.label}</Text>
          {it.badge ? (
            <View style={{ position: 'absolute', top: 6, right: 8, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
              <Text style={{ color: '#FFFFFF', fontSize: 10, fontWeight: '800' }}>{it.badge}</Text>
            </View>
          ) : null}
        </Pressable>
      ))}
    </View>
  );
}
