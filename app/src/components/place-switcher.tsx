// ⇄ Տեղերի փոխարկիչ (SPEC §84.2). ով ունի >1 տեղ (խանութ, պահեստ, ֆիրմա, հաշվետար/պահեստապետ)՝ անցնում է առանց դուրս գալու։
// Ֆիրմայի ճյուղերը՝ BranchSwitcher (§62)։
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';

import { PLACE_KEY } from '@/lib/data';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

type Place = { kind: 'shop' | 'warehouse' | 'firm' | 'biz'; id: string; name: string; sub: string | null };
const icon = { shop: '🏪', warehouse: '📦', firm: '🏭', biz: '🏢' };

export function PlaceSwitcher() {
  const { session, reload } = useStore();
  const [list, setList] = useState<Place[]>([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let live = true;
    supabase.rpc('my_places').then(({ data }) => {
      if (live) setList((data ?? []) as Place[]);
    });
    return () => {
      live = false;
    };
  }, [session?.kind]);
  if (list.length < 2) return null;
  const current = (p: Place) =>
    session?.kind === 'shop' ? p.id === session.shopId : session?.kind === 'employee' ? p.kind === 'firm' : session?.kind === 'biz' ? p.kind === 'biz' : false;
  const go = async (p: Place) => {
    setOpen(false);
    await AsyncStorage.setItem(PLACE_KEY, p.id);
    await reload();
    router.replace('/');
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel="Փոխել տեղը" onPress={() => setOpen(true)} hitSlop={8}
        style={{ minWidth: 44, height: 52, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}>
        <Text style={{ fontSize: 20, color: colors.text }}>⇄</Text>
        <Text style={{ fontSize: 10, color: colors.textMuted }}>{list.length} տեղ</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Փակել" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(23,32,28,0.45)', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: colors.card, borderRadius: radius.xl, padding: 16, gap: 8, maxHeight: '80%' }}>
            <Text style={[styles.strong, { fontSize: 18 }]}>⇄ Որտե՞ղ եք աշխատում հիմա</Text>
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {list.map((p) => {
                const on = current(p);
                return (
                  <Pressable key={`${p.kind}-${p.id}`} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => go(p)} disabled={on}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.md, borderWidth: 1,
                      borderColor: on ? colors.dark : colors.border, backgroundColor: on ? colors.dark : colors.card }}>
                    <Text style={{ fontSize: 22 }}>{icon[p.kind]}</Text>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: on ? '#FFFFFF' : colors.text, fontWeight: '700' }}>{p.name}</Text>
                      {p.sub ? <Text style={{ color: on ? '#FFFFFFAA' : colors.textMuted, fontSize: 13 }}>{p.sub}</Text> : null}
                    </View>
                    {on ? <Text style={{ color: '#FFFFFF' }}>✓</Text> : null}
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}
