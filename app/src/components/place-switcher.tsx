// ⇄ Տեղերի փոխարկիչ (SPEC §94). ում մեկից ավելի խանութ/պահեստ ունի՝ գլխավոր էջի վերնագրում
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { PLACE_KEY } from '@/lib/data';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

export function PlaceSwitcher() {
  const { myPlaces, shops, session, reload } = useStore();
  const [open, setOpen] = useState(false);
  if (myPlaces.length < 2) return null;
  const current = session?.kind === 'shop' ? session.shopId : null;
  const go = async (id: string) => {
    setOpen(false);
    await AsyncStorage.setItem(PLACE_KEY, id);
    await reload();
    router.replace('/');
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="⇄ Փոխել տեղը" onPress={() => setOpen(true)} hitSlop={8}
        style={{ width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }}>
        <Text style={{ fontSize: 18, color: colors.text, fontWeight: '800' }}>⇄</Text>
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Փակել" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
          <View style={{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 8 }}>
            <Text style={[styles.strong, { fontSize: 18 }]}>⇄ Իմ տեղերը</Text>
            {myPlaces.map((id) => {
              const p = shops.find((x) => x.id === id);
              const on = id === current;
              return (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => go(id)}
                  style={{ padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: on ? colors.primary : colors.border, flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={styles.body}>{p?.isWarehouse ? '📦' : '🏪'} {p?.name ?? '…'}</Text>
                  {on ? <Text style={{ color: colors.primaryText, fontWeight: '700' }}>✓</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </>
  );
}
