// SPEC §140. 📣 Գովազդի քարտեր. ads_for-ը ընտրում է (փնտրածը → հետաքրքրությունները → տեսակը),
// քարտը երևալիս՝ ad_seen (դիտում՝ մեկ մարդ · տեղ · օր), սեղմելիս՝ «click» և ֆիրմայի էջ։
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Logo, styles } from '@/lib/ui';

export type AdPlace = 'live' | 'home' | 'trusted' | 'search';
export type Ad = { id: string; firm_id: string; firm_name: string; firm_logo: string | null; target: 'firm' | 'category' | 'product'; title: string; image_url: string | null; product_id: string | null; category: string | null };

const GOLD = '#D4A537';

export function useAds(place: AdPlace, limit: number, q?: string) {
  const [ads, setAds] = useState<Ad[]>([]);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => {
      supabase.rpc('ads_for', { p_place: place, p_q: q?.trim() || null, p_limit: limit }).then(({ data }) => { if (live) setAds((data ?? []) as Ad[]); });
    }, q ? 300 : 0);
    return () => { live = false; clearTimeout(t); };
  }, [place, limit, q]);
  return ads;
}

/** Դիտում՝ երբ քարտը երևաց (սերվերը հաշվում է օրը մեկ անգամ ամեն տեղում) */
export const adSeen = (id: string, place: AdPlace | 'click') => { supabase.rpc('ad_seen', { p_id: id, p_place: place }).then(() => {}); };

function useOpen() {
  const { session } = useStore();
  return (ad: Ad) => {
    adSeen(ad.id, 'click');
    if (session?.kind === 'shop') router.push(`/shop/firm/${ad.firm_id}`);
  };
}

const sub = (ad: Ad) => (ad.target === 'firm' ? 'Մատակարար' : ad.target === 'category' ? `${ad.firm_name} · կատեգորիա` : ad.firm_name);

/** Փոքր փայլուն քարտ (որոնման ամեն 5-րդ տեղում, գլխավոր էջի շարքերում) */
export function AdCard({ ad, place, width }: { ad: Ad; place: AdPlace; width?: number }) {
  const open = useOpen();
  useEffect(() => { adSeen(ad.id, place); }, [ad.id, place]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Գովազդ. ${ad.title}`} onPress={() => open(ad)}
      style={[styles.card, { width, flexDirection: width ? 'column' : 'row', alignItems: width ? 'flex-start' : 'center', gap: 10, borderColor: GOLD, borderWidth: 1.5, backgroundColor: colors.card }]}>
      {ad.image_url ? <Image source={{ uri: ad.image_url }} style={{ width: width ? width - 26 : 56, height: width ? 90 : 56, borderRadius: radius.md }} contentFit="cover" />
        : <Logo name={ad.firm_name} uri={ad.firm_logo ?? undefined} bg={colors.primarySoft} fg={colors.primaryText} size={width ? 44 : 48} />}
      <View style={{ flex: width ? undefined : 1, gap: 2 }}>
        <Text style={{ fontSize: 11, fontWeight: '800', color: GOLD }}>✨ 📣 ԳՈՎԱԶԴ</Text>
        <Text style={styles.strong} numberOfLines={1}>{ad.title}</Text>
        <Text style={styles.muted} numberOfLines={1}>{sub(ad)}</Text>
      </View>
    </Pressable>
  );
}

/** Հորիզոնական շարք՝ վերնագրով. գովազդ չկա՝ ոչինչ */
export function AdStrip({ place, title, limit = 6 }: { place: 'home' | 'trusted'; title: string; limit?: number }) {
  const ads = useAds(place, limit);
  if (!ads.length) return null;
  return (
    <>
      <Text style={[styles.strong, { fontSize: 14, color: colors.textMuted, marginTop: 6 }]}>{title}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
        {ads.map((a) => <AdCard key={a.id} ad={a} place={place} width={160} />)}
      </ScrollView>
    </>
  );
}

/** Live շուկայի ամբողջ էկրանով քարտ (դիտումը՝ երբ քարտը դառնում է ընթացիկը) */
export function AdSlide({ ad, current }: { ad: Ad; current: boolean }) {
  const open = useOpen();
  useEffect(() => { if (current) adSeen(ad.id, 'live'); }, [ad.id, current]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Գովազդ. ${ad.title}`} onPress={() => open(ad)}
      style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14 }}>
      <Text style={{ fontSize: 13, fontWeight: '800', color: GOLD, textAlign: 'center' }}>✨ 📣 ԳՈՎԱԶԴ</Text>
      {ad.image_url ? <Image source={{ uri: ad.image_url }} style={{ width: '100%', aspectRatio: 1, maxHeight: 360, borderRadius: radius.lg }} contentFit="cover" />
        : <View style={{ alignItems: 'center' }}><Logo name={ad.firm_name} uri={ad.firm_logo ?? undefined} bg={colors.primarySoft} fg={colors.primaryText} size={120} /></View>}
      <Text style={{ fontSize: 24, fontWeight: '800', color: '#FFFFFF', textAlign: 'center' }}>{ad.title}</Text>
      <Text style={{ fontSize: 15, color: '#AEB6BF', textAlign: 'center' }}>{sub(ad)}</Text>
    </Pressable>
  );
}
