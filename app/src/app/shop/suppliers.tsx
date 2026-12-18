// Բոլոր մատակարարները՝ քառակուսիներով, ըստ ոլորտի. սեղմելով՝ ֆիրմայի էջը (տվյալներ, տեսականի, «Միանալ»)
// §111. 📲 ծրագրում չեղող մատակարարները (external_suppliers)՝ նույն ցուցակում, «+»-ով ավելացնել
// Բիզնես ունեցողի համար (SPEC §49). վերևում «Ում համար» (գնորդ / պահեստ) և «📦 Մեր պահեստը»՝ առաջին քարտը
import { t } from '@/lib/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect, router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { SupplierAds } from '@/components/ads';
import { BadgeLine } from '@/components/score';
import { useBadges } from '@/lib/scores';
import { PLACE_KEY } from '@/lib/data';
import { CategorySelect } from '@/components/category-select';
import { fuzzyMatch, startsWithWord } from '@/lib/search';
import { supabase } from '@/lib/supabase';

import { useStore } from '@/lib/store';
import { whCatsLabel } from '@/lib/warehouse';
import { colors, radius } from '@/lib/theme';
import { Chips, Logo, Screen, styles, Title } from '@/lib/ui';
import {  head, thin } from '@/components/thin';

const YELLOW_BG = '#FFF1DC';
const YELLOW_FG = '#9A5B00';

export default function AllSuppliers() {
  const { session, firms, links, categories, reload } = useStore();
  // իմ բիզնեսի տեղերը, որտեղից կարող եմ պատվիրել (անդամ եմ)
  const [places, setPlaces] = useState<{ id: string; name: string; warehouse: boolean; member: boolean; categories: string[] }[]>([]);
  const curId = session?.kind === 'shop' ? session.shopId : undefined;
  useEffect(() => {
    if (!curId) return;
    supabase.rpc('my_businesses').then(({ data }) => {
      const biz = ((data ?? []) as { places: { id: string; name: string; warehouse: boolean; member: boolean; categories: string[] }[] }[]).find((b) => b.places.some((p) => p.id === curId));
      setPlaces(biz?.places ?? []);
    });
  }, [curId]);
  const switchTo = async (id: string) => {
    await AsyncStorage.setItem(PLACE_KEY, id);
    await reload();
  };
  const [cat, setCat] = useState<string>('all');
  const [q, setQ] = useState('');
  // «մոտիկ»՝ նույն կանոնով, ինչ որոնման մեջ (SPEC §73)
  const [serving, setServing] = useState<string[]>([]);
  useEffect(() => {
    if (!curId) return;
    supabase.rpc('firms_serving_my_shop', { p_shop: curId }).then(({ data }) => setServing((data ?? []) as string[]));
  }, [curId]);
  const [ext, setExt] = useState<{ id: string; name: string; category: string | null; phone: string }[]>([]);
  useFocusEffect(useCallback(() => {
    if (!curId) return;
    supabase.from('external_suppliers').select('id, name, category, phone').eq('shop_id', curId).order('name').then(({ data }) => setExt((data ?? []) as typeof ext));
  }, [curId]));
  const badge = useBadges('firm', firms.map((f) => f.id));
  if (session?.kind !== 'shop') return <Redirect href="/" />;
  const mine = places.filter((p) => p.member);
  const whs = places.filter((p) => p.warehouse);
  const cur = places.find((p) => p.id === session.shopId);
  const curIsWh = !!cur?.warehouse;
  const statusOf = (firmId: string) => links.find((l) => l.shopId === session.shopId && l.firmId === firmId)?.status;
  // ստուգված՝ տնօրենով (§63)
  const checked = (f: (typeof firms)[number]) => f.status === 'active' && f.verified !== false;
  // ✓ ստուգված → դիրք → մոտիկ (սպասարկում է իմ թաղամասը) → անուն (գովազդը՝ §140, գլխավոր էջում և Live-ում)
  const lvl = (id: string) => badge(id)?.level ?? 1;
  const near = (f: (typeof firms)[number]) => serving.includes(f.id);
  // 👋 հեռացածը (🗄 արխիվ)՝ չի երևում, վերականգնվում է «🗄 Արխիվ»-ից
  const left = (id: string) => links.some((l) => l.shopId === session.shopId && l.firmId === id && l.archived);
  const sorted = firms.filter((f) => !f.archived && !left(f.id)).sort(
    (a, b) => Number(checked(b)) - Number(checked(a)) || lvl(b.id) - lvl(a.id) || Number(near(b)) - Number(near(a)) || a.name.localeCompare(b.name, 'hy'),
  );
  // ոլորտները՝ ֆիրմայի նշած կատեգորիաներից (կամ հին տեքստային «category»-ից)
  // §108. միայն հարթակի ցանկի կատեգորիաները (ֆիրմայի ձեռքով գրածը՝ ամենամոտին, չգտնվածը՝ չի երևում)
  const catsOf = (f: (typeof firms)[number]) => {
    const own = (f.categories ?? []).filter((c) => categories.includes(c));
    if (own.length) return own;
    const q = f.category.trim();
    const m = q ? categories.find((c) => c !== 'Այլ' && fuzzyMatch(c, q)) : undefined;
    return m ? [m] : [];
  };
  const counts: Record<string, number> = {};
  for (const f of sorted) for (const c of catsOf(f)) counts[c] = (counts[c] ?? 0) + 1;
  const cats = categories.filter((c) => counts[c]);
  const PHONE = '📲 Հեռախոսով';
  if (ext.length) counts[PHONE] = ext.length;
  // §108. 🔍՝ մատակարարի անուն կամ կոդ (F-…); կատեգորիան՝ 📂 ընտրիչով
  const text = q.trim();
  const codeQ = text.toLowerCase().replace(/[^a-z0-9]/g, '');   // «F-12345» → «f12345»
  const extList = (cat === 'all' || cat === PHONE ? ext : []).filter((e) => !text || startsWithWord(e.name, text) || fuzzyMatch(e.name, text));
  const list = (cat === PHONE ? [] : cat === 'all' ? sorted : sorted.filter((f) => catsOf(f).includes(cat))).filter(
    (f) => !text || startsWithWord(f.name, text) || fuzzyMatch(f.name, text) || (codeQ.length >= 2 && (f.code ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(codeQ)),
  );

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t('{n} մատակարար', { n: sorted.length })}>{t('Մատակարարներ')}</Title>
      </View>
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
      <TextInput
        placeholderTextColor={colors.textMuted}
        importantForAutofill="no"
        value={q}
        onChangeText={setQ}
        placeholder={t("🔍 Փնտրեք կամ ընտրեք մատակարարին")}
        accessibilityLabel={t("Որոնել մատակարար")}
        autoCorrect={false}
        style={{ flex: 1, minHeight: 48, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, color: colors.text }}
      />
      <Pressable accessibilityRole="button" accessibilityLabel={t("Ավելացնել մատակարար, որը ծրագրում չկա")} onPress={() => router.push({ pathname: '/shop/external', params: { new: '' } })}
        style={{ width: 48, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ color: '#fff', fontSize: 26, fontWeight: '400' }}>+</Text>
      </Pressable>
      </View>
      {mine.length > 1 ? (
        <View style={{ marginBottom: 10, gap: 4 }}>
          <Text style={styles.muted}>{t('Ում համար եք պատվիրում')}</Text>
          <Chips options={mine.map((p) => ({ value: p.id, label: `${p.warehouse ? '📦' : '🏪'} ${p.name}` }))} value={session.shopId} onChange={switchTo} />
          {curIsWh && whs.length > 1 ? <Text style={[styles.muted, { fontSize: 12 }]}>{t('«{name}»՝ {cats}. ապրանքները կգան այս պահեստ', { name: cur?.name ?? '', cats: whCatsLabel(cur?.categories) || t('📦 Ընդհանուր') })}</Text> : null}
        </View>
      ) : null}
      {cats.length || ext.length ? (
        <View style={{ marginBottom: 10 }}>
          <CategorySelect value={cat === 'all' ? [] : [cat]} onChange={(v) => setCat(v[0] ?? 'all')} allLabel={t("Բոլորը")} counts={counts} only={cats} extra={ext.length ? [PHONE] : undefined} clearable />
        </View>
      ) : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 24 }}>
        {!q.trim() ? <SupplierAds /> : null}
        {whs.length && !curIsWh && !q.trim() ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/shop/warehouse')}
            style={({ pressed }) => [thin(), { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={{ fontSize: 36 }}>📦</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={head()}>{t('Մեր պահեստը')} · {whs.length > 1 ? t('{n} պահեստ', { n: whs.length }) : whs[0].name}</Text>
              <Text style={styles.muted}>{t('Պատվեր և վերադարձ · ներքին, պարտք չի ստեղծում')}</Text>
            </View>
            <Text style={{ fontSize: 13, fontWeight: '400', color: colors.primaryText }}>{t('Պատվիրել →')}</Text>
          </Pressable>
        ) : null}
        {list.length === 0 && extList.length === 0 ? (
          <View style={{ width: '100%', gap: 10, paddingTop: 12 }}>
            <Text style={[styles.muted, { textAlign: 'center' }]}>{text ? t('«{q}» չգտնվեց', { q: text }) : t('Ոչինչ չգտնվեց')}</Text>
            {text ? (
              <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: '/shop/external', params: { new: text } })}
                style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, borderRadius: radius.md, padding: 12, backgroundColor: colors.card }}>
                <Text style={{ color: colors.primaryText, fontWeight: '400', textAlign: 'center' }}>{t('+ Ավելացնել «{q}»-ին որպես 📲 մատակարար', { q: text })}</Text>
              </Pressable>
            ) : null}
          </View>
        ) : null}
        {extList.map((e) => (
          <Pressable key={e.id} accessibilityRole="button" onPress={() => router.push({ pathname: '/shop/external', params: { open: e.id } })}
            style={({ pressed }) => [thin(), { width: '47%', flexGrow: 1, gap: 8, opacity: pressed ? 0.8 : 1 }]}>
            <Logo name={e.name} bg={YELLOW_BG} fg={YELLOW_FG} size={56} />
            <Text style={styles.strong} numberOfLines={2}>{e.name}</Text>
            <Text style={{ alignSelf: 'flex-start', fontSize: 11, fontWeight: '400', color: YELLOW_FG, backgroundColor: YELLOW_BG, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2, overflow: 'hidden' }}>{t('📲 հեռախոսով')}</Text>
            <Text style={styles.muted} numberOfLines={2}>{e.category || e.phone}</Text>
            <Text style={{ fontSize: 13, fontWeight: '400', color: colors.primaryText }}>{t('Պատվիրել →')}</Text>
          </Pressable>
        ))}
        {list.map((f) => {
          const st = statusOf(f.id);
          // §145. 🤝 գնորդի անհատական զեղչը
          const disc = st === 'active' ? links.find((l) => l.shopId === curId && l.firmId === f.id)?.discountPct ?? 0 : 0;
          return (
            <Pressable
              key={f.id}
              accessibilityRole="button"
              onPress={() => router.push(st === 'active' ? `/shop/supplier/${f.id}` : `/shop/firm/${f.id}`)}
              style={({ pressed }) => [thin(), { width: '47%', flexGrow: 1, gap: 8, opacity: pressed ? 0.8 : 1 }]}>
              <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={56} />
              <Text style={styles.strong} numberOfLines={2}>{f.name}</Text>
              {disc ? <Text style={{ alignSelf: 'flex-start', fontSize: 12, fontWeight: '400', color: '#fff', backgroundColor: colors.danger, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 }}>{t('🏷 Ձեզ՝ −{n}%', { n: disc })}</Text> : null}
              {checked(f) ? <Text style={{ fontSize: 12, fontWeight: '400', color: colors.primaryText }}>{t('✓ Ստուգված')}</Text> : null}
              <BadgeLine kind="firm" id={f.id} />
              <Text style={styles.muted} numberOfLines={2}>{catsOf(f).map((c) => t(c)).join(', ') || ' '}</Text>
              <Text style={{ fontSize: 13, fontWeight: '400', color: st === 'active' ? colors.primaryText : colors.infoText }}>
                {st === 'active' ? t('Իմ մատակարարը →') : st === 'pending' ? t('Հայտը ուղարկված է') : t('Դիտել →')}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
