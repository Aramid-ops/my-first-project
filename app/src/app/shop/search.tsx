// Որոնում բոլոր մատակարարների մոտ. հայերեն / ռուսերեն / լատինատառ կամ արտիկուլ (օր.՝ AT0012)
// Դասավորել՝ համապատասխան / էժանից / թանկից / մոտիկից / շատ վաճառվող; «❤ Առողջ սնունդ»՝ որակի թղթով ապրանքները (§106)
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { Redirect, router } from 'expo-router';
import { Fragment, useEffect, useRef, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { MicButton } from '@/components/mic-button';
import { AdCard, useAds } from '@/components/ads';
import { HeartMark } from '@/components/score';
import { PriceTag } from '@/components/product-photo';
import { formatAmd } from '@/lib/rules';
import { matches, startsWithWord } from '@/lib/search';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Chips, Logo, Pill, Screen, styles } from '@/lib/ui';

type Sort = 'best' | 'cheap' | 'expensive' | 'near' | 'popular';
const sorts: { value: Sort; label: string }[] = [
  { value: 'best', label: 'Համապատասխան' },
  { value: 'cheap', label: 'Էժանից' },
  { value: 'expensive', label: 'Թանկից' },
  { value: 'near', label: '📍 Իմ թաղամասում' },
  { value: 'popular', label: '🔥 Շատ վաճառվող' },
];

type Healthy = { product_id: string; name: string; sku: string | null; unit: string; price: number; firm_id: string; firm_name: string };
type Hit = {
  product_id: string;
  firm_id: string;
  firm_name: string;
  sku: string | null;
  name: string;
  unit: string;
  pack_note: string | null;
  price: number;
  /** §145. հիմնական գինը (զեղչից առաջ) */
  old_price: number;
  in_stock: boolean;
  sold: number;
  link_status: 'active' | 'pending' | null;
  manager_name: string | null;
  manager_phone: string | null;
  serves_district: boolean;
};

export default function Search() {
  const { session, firms, links, shops, requestJoin } = useStore();
  const [joinMsg, setJoinMsg] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<Sort>('best');
  const [found, setFound] = useState<Hit[]>([]);
  const hits = q.trim() ? found : [];
  // §140, §143. 📣 գովազդ՝ ամեն 8-րդ արդյունքի տակ (նախ փնտրածին մոտը)
  const ads = useAds('search', 8, q);
  const [doneQ, setDoneQ] = useState('');   // վերջին ավարտված որոնումը
  const loading = q.trim() !== doneQ;
  const seq = useRef(0);
  const [heart, setHeart] = useState(false);
  const [healthy, setHealthy] = useState<Healthy[] | null>(null);
  useEffect(() => {
    if (!heart || healthy) return;
    supabase.rpc('healthy_products').then(({ data }) => setHealthy((data ?? []) as Healthy[]));
  }, [heart, healthy]);

  // Ապրանքներ՝ բազայից (փոքր դադարով, որ ամեն տառի վրա չծանրաբեռնենք)
  useEffect(() => {
    const text = q.trim();
    if (!text) return;   // դատարկ որոնում՝ ցանկը չի երևում (hits)
    const my = ++seq.current;
    const timer = setTimeout(async () => {
      const { data } = await supabase.rpc('market_search', { q: text, p_sort: sort, max_rows: 40 });
      supabase.rpc('note_search', { p_q: text }).then(() => {});   // §140. հետաքրքրությունների համար
      if (my === seq.current) {
        setFound((data ?? []) as Hit[]);
        setDoneQ(text);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [q, sort]);

  if (session?.kind !== 'shop') return <Redirect href="/" />;
  const shop = shops.find((s) => s.id === session.shopId);
  const linkFor = (firmId: string) => links.find((l) => l.shopId === session.shopId && l.firmId === firmId);
  const firmHits = q.trim() ? firms.filter((f) => startsWithWord(`${f.name} ${f.category}`, q)) : [];
  // Շուկայի գները՝ նույն միավորի առկա ապրանքների համար (առաջին արդյունքի միավորով)
  const same = hits.filter((h) => h.in_stock && h.unit === hits[0]?.unit).map((h) => Number(h.price));
  const market = same.length >= 2 ? { min: Math.min(...same), max: Math.max(...same), avg: Math.round(same.reduce((a, b) => a + b, 0) / same.length) } : null;
  // §146. ապրանքից բացելիս՝ այն էջի վերևում (`?p=`)
  const open = (firmId: string, productId?: string) =>
    router.push(linkFor(firmId)?.status === 'active' ? `/shop/supplier/${firmId}` : `/shop/firm/${firmId}${productId ? `?p=${productId}` : ''}`);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <TextInput placeholderTextColor={colors.textMuted}
          importantForAutofill="no"
          autoFocus
          value={q}
          onChangeText={setQ}
          placeholder={t("Ի՞նչ եք փնտրում (օր.՝ ձու)")}
          accessibilityLabel={t("Որոնում")}
          autoCorrect={false}
          autoCapitalize="none"
          style={{ flex: 1, minHeight: 48, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 16, backgroundColor: colors.card, color: colors.text }}
        />
        <MicButton value="" onText={setQ} size={48} />
      </View>
      <View style={{ marginBottom: 10, gap: 8 }}>
        <Pressable accessibilityRole="button" accessibilityState={{ selected: heart }} onPress={() => setHeart(!heart)}
          style={{ alignSelf: 'flex-start', paddingHorizontal: 14, minHeight: 36, justifyContent: 'center', borderRadius: 999, borderWidth: 1.5, borderColor: heart ? colors.brandText : colors.borderStrong, backgroundColor: heart ? colors.brandText : colors.card }}>
          <Text style={{ fontWeight: '400', color: heart ? '#FFFFFF' : colors.text }}>{t('❤️ Առողջ սնունդ')}</Text>
        </Pressable>
        {!heart ? <Chips options={sorts.map((o) => ({ ...o, label: t(o.label) }))} value={sort} onChange={setSort} /> : null}
      </View>

      {heart ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
          <Text style={styles.muted}>{t('Որակի (լաբորատոր) թղթով ապրանքներ, ստուգված մեր կողմից')}</Text>
          {healthy === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
          {(healthy ?? []).filter((h) => !q.trim() || matches(`${h.name} ${h.firm_name} ${h.sku ?? ''}`, q)).map((h) => (
            <Pressable key={h.product_id} accessibilityRole="button" onPress={() => open(h.firm_id, h.product_id)} style={[styles.card, { gap: 4 }]}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={[styles.strong, { flex: 1 }]}>{h.name} <HeartMark size={13} /></Text>
                <Text style={{ fontSize: 16, fontWeight: '400', color: colors.text }}>{formatAmd(Number(h.price))}</Text>
              </View>
              <Text style={styles.muted}>{t(h.unit ?? '')}{h.sku ? ` · ${h.sku}` : ''} · {h.firm_name}</Text>
            </Pressable>
          ))}
          {healthy && !healthy.length ? <Text style={styles.muted}>{t('Դեռ ❤ ապրանք չկա')}</Text> : null}
        </ScrollView>
      ) : (
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
        {!q.trim() ? (
          <Text style={styles.muted}>{t('Գրեք ապրանքը, և կտեսնեք բոլոր մատակարարներին, ովքեր ունեն այն։ Կարող եք գրել հայերեն, ռուսերեն, լատինատառ կամ արտիկուլ։')}</Text>
        ) : null}

        {firmHits.length > 0 ? <Text style={[styles.strong, { fontSize: 14, color: colors.textMuted }]}>{t('Մատակարարներ')}</Text> : null}
        {firmHits.map((f) => {
          const st = linkFor(f.id)?.status;
          return (
            <Pressable key={f.id} accessibilityRole="button" onPress={() => open(f.id)} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
              <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{f.name}</Text>
                <Text style={styles.muted}>{f.category && t(f.category)}</Text>
              </View>
              {st === 'active' ? <Pill text={t("Իմ մատակարարը")} /> : st === 'pending' ? <Pill text={t("Հայտը ուղարկված է")} tone="info" /> : <Text style={{ color: colors.primaryText }}>{t('Դիտել →')}</Text>}
            </Pressable>
          );
        })}

        {hits.length > 0 ? <Text style={[styles.strong, { fontSize: 14, color: colors.textMuted, marginTop: 6 }]}>{t('Ապրանքներ')} · {hits.length}</Text> : null}
        {market ? (
          <View style={[styles.card, { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft, gap: 2 }]}>
            <Text style={styles.strong}>{t('Շուկայի գինը՝ {a} – {b} / {u}', { a: formatAmd(market.min), b: formatAmd(market.max), u: hits[0].unit })}</Text>
            <Text style={styles.body}>{t('Միջինը՝ {sum}', { sum: formatAmd(market.avg) })}</Text>
          </View>
        ) : null}
        {joinMsg ? <Text style={{ color: colors.warnText }}>{joinMsg}</Text> : null}
        {hits.map((h, i) => (
          <Fragment key={h.product_id}>
          <Pressable accessibilityRole="button" onPress={() => open(h.firm_id, h.product_id)} style={[styles.card, { gap: 4, opacity: h.in_stock ? 1 : 0.55 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              <Text style={[styles.strong, { flex: 1 }]}>{h.name}</Text>
              <PriceTag price={Number(h.price)} base={Number(h.old_price)} />
            </View>
            <Text style={styles.muted}>
              {t(h.unit ?? '')}
              {h.pack_note ? ` · ${h.pack_note}` : ''}
              {h.sku ? ` · ${h.sku}` : ''}
              {h.in_stock ? '' : t(' · Չկա')}
            </Text>
            <Text style={styles.body}>
              {h.firm_name}
              {h.manager_name ? t(' · մենեջեր՝ {name}', { name: h.manager_name }) : ''}
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
              {linkFor(h.firm_id)?.status === 'active' ? <Pill text={t("Իմ մատակարարը · իմ գինը")} /> : linkFor(h.firm_id)?.status === 'pending' ? <Pill text={t("Հայտը ուղարկված է")} tone="info" /> : null}
              {h.serves_district && shop?.district ? <Pill text={t('Աշխատում է {d}-ում', { d: t(shop.district) })} tone="info" /> : null}
              {Number(h.sold) > 0 ? <Text style={styles.muted}>{t('🔥 {n} վաճառված', { n: Number(h.sold) })}</Text> : null}
              {market && h.in_stock && h.unit === hits[0].unit && Number(h.price) < market.avg ? <Pill text={t('Միջինից {n}% էժան', { n: Math.round((1 - Number(h.price) / market.avg) * 100) })} /> : null}
              {linkFor(h.firm_id)?.status !== 'active' && h.manager_phone ? (
                <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${h.manager_phone}`)} hitSlop={8}>
                  <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('📞 Զանգել')}</Text>
                </Pressable>
              ) : null}
            </View>
            {!linkFor(h.firm_id) ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                <Text style={[styles.muted, { flex: 1 }]}>{t('Ուղարկեք հայտ. գուցե ձեզ համար գինը ավելի մատչելի լինի')}</Text>
                <Pressable
                  accessibilityRole="button"
                  onPress={async () => setJoinMsg(await requestJoin(h.firm_id))}
                  style={{ paddingHorizontal: 14, paddingVertical: 10, borderRadius: 999, backgroundColor: colors.primary }}>
                  <Text style={{ color: '#FFFFFF', fontWeight: '400' }}>{t('Ուղարկել հայտ')}</Text>
                </Pressable>
              </View>
            ) : null}
          </Pressable>
          {/* §143. ամեն 8-րդ արդյունքի տակ՝ նեղ գովազդ (փնտրածին մոտը՝ առաջինը) */}
          {(i + 1) % 8 === 0 && ads[(i + 1) / 8 - 1] ? <AdCard ad={ads[(i + 1) / 8 - 1]} place="search" /> : null}
          </Fragment>
        ))}

        {q.trim() && !loading && hits.length === 0 && firmHits.length === 0 ? <Text style={styles.muted}>{t('Ոչինչ չգտնվեց')}</Text> : null}
        {q.trim() && !loading ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/market')} style={[styles.card, { marginTop: 4 }]}>
            <Text style={head()}>{t('Չգտա՞ք հարմարը')}</Text>
            <Text style={styles.muted}>{t('Գրեք Live շուկայում, և մատակարարները կուղարկեն առաջարկ →')}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
      )}
    </Screen>
  );
}
