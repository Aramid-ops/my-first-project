// 💡 Մի քանի պահեստ (SPEC §81). պահեստի համար պատվիրելիս՝ առաջարկում է այն պահեստը, որի կատեգորիաներին համապատասխանում են մատակարարի ապրանքները
import { t } from '@/lib/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { PLACE_KEY } from '@/lib/data';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';
import { suggestWarehouse, whCatsLabel, whScore, type WhPlace } from '@/lib/warehouse';

type Place = WhPlace & { warehouse: boolean; member: boolean };

export function WarehouseHint({ firmId, productCats }: { firmId: string; productCats: string[] }) {
  const { session, links, reload } = useStore();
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
  // միայն եթե առաջարկվածն իսկապես ավելի է համապատասխանում
  if (!cur || whs.length < 2 || !best || whScore(best, productCats) <= whScore(cur, productCats)) return null;
  const linked = links.some((l) => l.shopId === best.id && l.firmId === firmId && l.status === 'active');
  return (
    <Pressable accessibilityRole="button" onPress={async () => {
      await AsyncStorage.setItem(PLACE_KEY, best.id);
      await reload();
      // այդ պահեստը դեռ միացած չէ մատակարարին՝ միանալու էջ
      if (!linked) router.replace(`/shop/firm/${firmId}`);
    }}
      style={{ padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.warmBg, marginBottom: 10, gap: 2 }}>
      <Text style={styles.body}>{t('💡 Հիմա պատվիրում եք «{a}»-ի համար։ Այս ապրանքները ավելի շուտ՝ «{b}» ({c})', { a: cur.name, b: best.name, c: whCatsLabel(best.categories) || t('📦 Ընդհանուր') })}</Text>
      <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('Փոխել՝ «{name}» →', { name: best.name })}</Text>
    </Pressable>
  );
}
