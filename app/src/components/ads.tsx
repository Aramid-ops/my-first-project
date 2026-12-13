// SPEC §140, §143. 📣 Գովազդի քարտեր. ads_for-ը ընտրում է (փնտրածը → հետաքրքրությունները → տեսակը, հավասարների մեջ՝ պատահական),
// դիտումը (ad_seen)՝ միայն երբ քարտն իսկապես երևաց էկրանին, սեղմելիս՝ «click» և ֆիրմայի էջ։
import { router } from 'expo-router';
import { type ComponentRef, useEffect, useRef, useState } from 'react';
import { Dimensions, Pressable, ScrollView, Text, View } from 'react-native';

import { ProductPhoto } from '@/components/product-photo';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Logo, styles } from '@/lib/ui';

export type AdPlace = 'live' | 'home' | 'trusted' | 'search' | 'suppliers';
export type Ad = { id: string; firm_id: string; firm_name: string; firm_logo: string | null; target: 'firm' | 'category' | 'product'; title: string; image_url: string | null; product_id: string | null; category: string | null; /** §154. ապրանքի գործող 🏷 զեղչը, % */ off_pct: number | null };

const GOLD = '#D4A537';
const TILE = 160;
const GAP = 10;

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

/** Դիտում (սերվերը հաշվում է օրը մեկ անգամ ամեն տեղում) */
export const adSeen = (id: string, place: AdPlace | 'click') => { supabase.rpc('ad_seen', { p_id: id, p_place: place }).then(() => {}); };

/** Դիտումը՝ միայն երբ քարտի կենտրոնը էկրանի մեջ է (սահող շարքում՝ սահելուց հետո, որոնման մեջ՝ թերթելուց հետո) */
function useSeenWhenVisible(id: string, place: AdPlace) {
  const ref = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    let done = false;
    const t = setInterval(() => {
      ref.current?.measureInWindow((x, y, w, h) => {
        if (done || !w || !h) return;
        const { width: W, height: H } = Dimensions.get('window');
        const cx = x + w / 2;
        const cy = y + h / 2;
        if (cx > 0 && cx < W && cy > 0 && cy < H) {
          done = true;
          clearInterval(t);
          adSeen(id, place);
        }
      });
    }, 700);
    return () => clearInterval(t);
  }, [id, place]);
  return ref;
}

function useOpen() {
  const { session } = useStore();
  return (ad: Ad) => {
    adSeen(ad.id, 'click');
    if (session?.kind === 'shop') router.push(`/shop/firm/${ad.firm_id}`);
  };
}

const sub = (ad: Ad) => (ad.target === 'firm' ? 'Մատակարար' : ad.target === 'category' ? `${ad.firm_name} · կատեգորիա` : ad.firm_name);

function Pic({ ad, w, h }: { ad: Ad; w: number | '100%'; h: number }) {
  return ad.image_url ? <ProductPhoto uri={ad.image_url} width={w} height={h} radius={radius.md} label={ad.title} off={ad.off_pct ?? undefined} />
    : <Logo name={ad.firm_name} uri={ad.firm_logo ?? undefined} bg={colors.primarySoft} fg={colors.primaryText} size={h} />;
}

/**
 * Գովազդի քարտ. `tile`՝ ուղղահայաց (շարքում), `row`՝ նեղ տող (որոնում, մատակարարներ, մեկ գովազդը՝ ամբողջ լայնքով)։
 * `label`՝ «📣 ԳՈՎԱԶԴ» պիտակը (սպառողի գլխավոր էջում՝ չկա)
 */
export function AdCard({ ad, place, shape = 'row', width, label = true, big }: { ad: Ad; place: AdPlace; shape?: 'row' | 'tile'; width?: number; label?: boolean; big?: boolean }) {
  const open = useOpen();
  const ref = useSeenWhenVisible(ad.id, place);
  const tile = shape === 'tile';
  const pic = big ? 76 : 48;
  return (
    <View ref={ref} collapsable={false} style={tile ? (width ? { width } : { flex: 1 }) : undefined}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label ? 'Գովազդ. ' : ''}${ad.title}`} onPress={() => open(ad)}
        style={[styles.card, tile ? { gap: 8, padding: 12 } : { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: big ? 12 : 8 },
          { borderColor: GOLD, borderWidth: 1.5, backgroundColor: colors.card }]}>
        {tile ? <View style={{ height: 96 }}><Pic ad={ad} w="100%" h={96} /></View> : <Pic ad={ad} w={pic} h={pic} />}
        <View style={{ flex: tile ? undefined : 1, gap: 1 }}>
          {label ? <Text style={{ fontSize: 10, fontWeight: '800', color: GOLD }}>📣 ԳՈՎԱԶԴ</Text> : null}
          <Text style={styles.strong} numberOfLines={1}>{ad.title}</Text>
          <Text style={styles.muted} numberOfLines={1}>{sub(ad)}</Text>
        </View>
      </Pressable>
    </View>
  );
}

/** Շարք. 1՝ ամբողջ լայնքով, 2՝ կես-կես, 3+՝ սահող և ինքն է սահում (4 վրկ), մատով դիպչելիս՝ 8 վրկ կանգ */
function AdRow({ ads, place, title }: { ads: Ad[]; place: 'home' | 'trusted'; title: string }) {
  const ref = useRef<ComponentRef<typeof ScrollView>>(null);
  const pause = useRef(0);
  const [start] = useState(() => Math.random());   // ամեն բացելիս՝ տարբեր առաջինը
  const n = ads.length;
  const shift = n > 2 ? Math.floor(start * n) : 0;
  const list = [...ads.slice(shift), ...ads.slice(0, shift)];
  useEffect(() => {
    if (n < 3) return;
    let i = 0;
    const t = setInterval(() => {
      if (Date.now() < pause.current) return;
      i = (i + 1) % n;
      ref.current?.scrollTo({ x: i * (TILE + GAP), animated: true });
    }, 4000);
    return () => clearInterval(t);
  }, [n]);
  if (!n) return null;
  return (
    <>
      <Text style={[styles.strong, { fontSize: 14, color: colors.textMuted, marginTop: 6 }]}>{title}</Text>
      {n === 1 ? <AdCard ad={list[0]} place={place} label={false} big />
        : n === 2 ? (
          <View style={{ flexDirection: 'row', gap: GAP }}>{list.map((a) => <AdCard key={a.id} ad={a} place={place} shape="tile" label={false} />)}</View>
        ) : (
          <ScrollView ref={ref} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: GAP }}
            onScrollBeginDrag={() => { pause.current = Date.now() + 8000; }}>
            {list.map((a) => <AdCard key={a.id} ad={a} place={place} shape="tile" width={TILE} label={false} />)}
          </ScrollView>
        )}
    </>
  );
}

/** Սպառողի գլխավոր էջ. «⭐ Վստահելի գործընկերներ» + «🔥 Առաջարկվող»՝ առանց կրկնության, առանց «ԳՈՎԱԶԴ» պիտակի */
export function ShopHomeAds({ at }: { at: 'trusted' | 'home' }) {
  const trusted = useAds('trusted', 10);
  const home = useAds('home', 10);
  if (at === 'trusted') return <AdRow ads={trusted} place="trusted" title="⭐ Վստահելի գործընկերներ" />;
  const seen = new Set(trusted.map((a) => a.id));
  return <AdRow ads={home.filter((a) => !seen.has(a.id))} place="home" title="🔥 Առաջարկվող" />;
}

/** «🏭 Մատակարարներ» էջի վերևում՝ 1–2 ֆիրմա, որոնց հետ սպառողը դեռ չի աշխատում */
export function SupplierAds() {
  const ads = useAds('suppliers', 2);
  if (!ads.length) return null;
  return <View style={{ width: '100%', gap: 8 }}>{ads.map((a) => <AdCard key={a.id} ad={a} place="suppliers" />)}</View>;
}

/** Live շուկայի ամբողջ էկրանով քարտ (դիտումը՝ երբ քարտը դառնում է ընթացիկը) */
export function AdSlide({ ad, current }: { ad: Ad; current: boolean }) {
  const open = useOpen();
  useEffect(() => { if (current) adSeen(ad.id, 'live'); }, [ad.id, current]);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Գովազդ. ${ad.title}`} onPress={() => open(ad)}
      style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 14 }}>
      <Text style={{ fontSize: 13, fontWeight: '800', color: GOLD, textAlign: 'center' }}>✨ 📣 ԳՈՎԱԶԴ</Text>
      {ad.image_url ? <View style={{ width: '100%', aspectRatio: 1, maxHeight: 360 }}><ProductPhoto uri={ad.image_url} width="100%" height="100%" radius={radius.lg} label={ad.title} off={ad.off_pct ?? undefined} /></View>
        : <View style={{ alignItems: 'center' }}><Logo name={ad.firm_name} uri={ad.firm_logo ?? undefined} bg={colors.primarySoft} fg={colors.primaryText} size={120} /></View>}
      <Text style={{ fontSize: 24, fontWeight: '800', color: '#FFFFFF', textAlign: 'center' }}>{ad.title}</Text>
      <Text style={{ fontSize: 15, color: '#AEB6BF', textAlign: 'center' }}>{sub(ad)}</Text>
    </Pressable>
  );
}
