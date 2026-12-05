// 💡 Մի քանի պահեստ (SPEC §81). պահեստի համար պատվիրելիս՝ առաջարկում է այն պահեստը, որի կատեգորիաներին համապատասխանում են մատակարարի ապրանքները
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { PLACE_KEY } from '@/lib/data';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';
import { suggestWarehouse, whCatsLabel, type WhPlace } from '@/lib/warehouse';

type Place = WhPlace & { warehouse: boolean; member: boolean };

export function WarehouseHint({ productCats }: { productCats: string[] }) {
  const { session, reload } = useStore();
  const shopId = session?.kind === 'shop' ? session.shopId : undefined;
  const [places, setPlaces] = useState<Place[]>([]);
  useEffect(() => {
    if (!shopId) return;
    supabase.rpc('my_businesses').then(({ data }) => {
      const biz = ((data ?? []) as { places: Place[] }[]).find((b) => b.places.some((p) => p.id === shopId));
      setPlaces(biz?.places ?? []);
    });
  }, [shopId]);
  const whs = places.filter((p) => p.warehouse && p.member);
  const cur = whs.find((p) => p.id === shopId);
  const best = suggestWarehouse(whs, productCats);
  if (!cur || whs.length < 2 || !best || best.id === cur.id) return null;
  return (
    <Pressable accessibilityRole="button" onPress={async () => { await AsyncStorage.setItem(PLACE_KEY, best.id); await reload(); }}
      style={{ padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.warmBg, marginBottom: 10, gap: 2 }}>
      <Text style={styles.body}>💡 Հիմա պատվիրում եք «{cur.name}»-ի համար։ Այս ապրանքները ավելի շուտ՝ «{best.name}» ({whCatsLabel(best.categories) || '📦 Ընդհանուր'})</Text>
      <Text style={{ color: colors.primaryText, fontWeight: '700' }}>Փոխել՝ «{best.name}» →</Text>
    </Pressable>
  );
}
