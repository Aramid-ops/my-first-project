// Բոլոր մատակարարները՝ քառակուսիներով, ըստ ոլորտի. սեղմելով՝ ֆիրմայի էջը (տվյալներ, տեսականի, «Միանալ»)
// Բիզնես ունեցողի համար (SPEC §49). վերևում «Ում համար» (խանութ / պահեստ) և «📦 Մեր պահեստը»՝ առաջին քարտը
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { BadgeLine } from '@/components/score';
import { useBadges } from '@/lib/scores';
import { PLACE_KEY } from '@/lib/data';
import { toISODate } from '@/lib/rules';
import { fuzzyMatch, startsWithWord } from '@/lib/search';
import { supabase } from '@/lib/supabase';
import { radius } from '@/lib/theme';

import { useStore } from '@/lib/store';
import { whCatsLabel } from '@/lib/warehouse';
import { colors } from '@/lib/theme';
import { Chips, Logo, Screen, styles, Title } from '@/lib/ui';

export default function AllSuppliers() {
  const { session, firms, links, reload } = useStore();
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
  const [showCats, setShowCats] = useState(false);
  // «մոտիկ»՝ նույն կանոնով, ինչ որոնման մեջ (SPEC §73)
  const [serving, setServing] = useState<string[]>([]);
  useEffect(() => {
    if (!curId) return;
    supabase.rpc('firms_serving_my_shop', { p_shop: curId }).then(({ data }) => setServing((data ?? []) as string[]));
  }, [curId]);
  const badge = useBadges('firm', firms.map((f) => f.id));
  if (session?.kind !== 'shop') return <Redirect href="/" />;
  const mine = places.filter((p) => p.member);
  const whs = places.filter((p) => p.warehouse);
  const cur = places.find((p) => p.id === session.shopId);
  const curIsWh = !!cur?.warehouse;
  const statusOf = (firmId: string) => links.find((l) => l.shopId === session.shopId && l.firmId === firmId)?.status;
  // ստուգված՝ տնօրենով (§63)
  const checked = (f: (typeof firms)[number]) => f.status === 'active' && f.verified !== false;
  const today = toISODate(new Date());
  // SPEC §73. 📣 գովազդ → ✓ ստուգված → դիրք → մոտիկ (սպասարկում է իմ թաղամասը) → անուն
  const lvl = (id: string) => badge(id)?.level ?? 1;
  const ad = (f: (typeof firms)[number]) => !!f.featuredUntil && f.featuredUntil >= today;
  const near = (f: (typeof firms)[number]) => serving.includes(f.id);
  // 👋 հեռացածը (🗄 արխիվ)՝ չի երևում, վերականգնվում է «🗄 Արխիվ»-ից
  const left = (id: string) => links.some((l) => l.shopId === session.shopId && l.firmId === id && l.archived);
  const sorted = firms.filter((f) => !f.archived && !left(f.id)).sort(
    (a, b) => Number(ad(b)) - Number(ad(a)) || Number(checked(b)) - Number(checked(a)) || lvl(b.id) - lvl(a.id) || Number(near(b)) - Number(near(a)) || a.name.localeCompare(b.name, 'hy'),
  );
  // ոլորտները՝ ֆիրմայի նշած կատեգորիաներից (կամ հին տեքստային «category»-ից)
  const catsOf = (f: (typeof firms)[number]) => (f.categories?.length ? f.categories : [f.category.trim()].filter(Boolean));
  const cats = [...new Set(firms.flatMap(catsOf))].sort((a, b) => a.localeCompare(b, 'hy'));
  // §107. խելացի որոնում. մատակարարի անուն, կոդ կամ կատեգորիա (ոչ ապրանք); գրածին համապատասխան կատեգորիաները՝ դաշտի տակ
  const text = q.trim();
  const catHits = text ? cats.filter((c) => fuzzyMatch(c, text)) : [];
  const codeQ = text.toLowerCase().replace(/[^a-z0-9]/g, '');   // «F-12345» → «f12345»
  const list = (cat === 'all' ? sorted : sorted.filter((f) => catsOf(f).includes(cat))).filter(
    (f) => !text || startsWithWord(f.name, text) || fuzzyMatch(f.name, text) || (codeQ.length >= 2 && (f.code ?? '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(codeQ)) || catsOf(f).some((c) => fuzzyMatch(c, text)),
  );
  const pickCat = (c: string) => { setCat(c); setQ(''); setShowCats(false); };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={`${sorted.length} մատակարար`}>Բոլոր մատակարարները</Title>
      </View>
      <TextInput
        placeholderTextColor={colors.textMuted}
        importantForAutofill="no"
        value={q}
        onChangeText={setQ}
        placeholder="🔍 Ի՞նչ մատակարար եք փնտրում (օր.՝ կաթ, հաց)"
        accessibilityLabel="Որոնել մատակարար"
        autoCorrect={false}
        style={{ minHeight: 48, borderWidth: 1.5, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, color: colors.text, marginBottom: 10 }}
      />
      {mine.length > 1 ? (
        <View style={{ marginBottom: 10, gap: 4 }}>
          <Text style={styles.muted}>Ում համար եք պատվիրում</Text>
          <Chips options={mine.map((p) => ({ value: p.id, label: `${p.warehouse ? '📦' : '🏪'} ${p.name}` }))} value={session.shopId} onChange={switchTo} />
          {curIsWh && whs.length > 1 ? <Text style={[styles.muted, { fontSize: 12 }]}>«{cur?.name}»՝ {whCatsLabel(cur?.categories) || '📦 Ընդհանուր'}. ապրանքները կգան այս պահեստ</Text> : null}
        </View>
      ) : null}
      {catHits.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
          {catHits.map((c) => (
            <Pressable key={c} accessibilityRole="button" onPress={() => pickCat(c)} style={{ paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', borderRadius: 999, backgroundColor: colors.dark }}>
              <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>📂 {c}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {cat !== 'all' ? (
        <Pressable accessibilityRole="button" accessibilityLabel="Հանել կատեգորիան" onPress={() => setCat('all')} style={{ alignSelf: 'flex-start', paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', borderRadius: 999, backgroundColor: colors.primary, marginBottom: 10 }}>
          <Text style={{ color: '#FFFFFF', fontWeight: '700' }}>📂 {cat}  ✕</Text>
        </Pressable>
      ) : null}
      {cats.length > 1 && !text ? (
        <View style={{ marginBottom: 10, gap: 8 }}>
          <Pressable accessibilityRole="button" onPress={() => setShowCats(!showCats)}>
            <Text style={[styles.strong, { color: colors.primaryText }]}>📂 Բոլոր կատեգորիաները {showCats ? '▴' : '▾'}</Text>
          </Pressable>
          {showCats ? <Chips options={cats.map((c) => ({ value: c, label: c }))} value={cat} onChange={pickCat} /> : null}
        </View>
      ) : null}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, paddingBottom: 24 }}>
        {whs.length && !curIsWh && !q.trim() ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/shop/warehouse')}
            style={({ pressed }) => [styles.card, { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: colors.primary, opacity: pressed ? 0.8 : 1 }]}>
            <Text style={{ fontSize: 36 }}>📦</Text>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.strong}>Մեր պահեստը · {whs.length > 1 ? `${whs.length} պահեստ` : whs[0].name}</Text>
              <Text style={styles.muted}>Պատվեր և վերադարձ · ներքին, պարտք չի ստեղծում</Text>
            </View>
            <Text style={{ fontSize: 13, fontWeight: '600', color: colors.primaryText }}>Պատվիրել →</Text>
          </Pressable>
        ) : null}
        {list.length === 0 ? <Text style={styles.muted}>Ոչինչ չգտնվեց</Text> : null}
        {list.map((f) => {
          const st = statusOf(f.id);
          return (
            <Pressable
              key={f.id}
              accessibilityRole="button"
              onPress={() => router.push(st === 'active' ? `/shop/supplier/${f.id}` : `/shop/firm/${f.id}`)}
              style={({ pressed }) => [styles.card, { width: '47%', flexGrow: 1, gap: 8, opacity: pressed ? 0.8 : 1 }]}>
              <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={56} />
              <Text style={styles.strong} numberOfLines={2}>{f.name}</Text>
              {checked(f) ? <Text style={{ fontSize: 12, fontWeight: '700', color: colors.primaryText }}>✓ Ստուգված</Text> : null}
              <BadgeLine kind="firm" id={f.id} />
              <Text style={styles.muted} numberOfLines={2}>{f.category || ' '}</Text>
              <Text style={{ fontSize: 13, fontWeight: '600', color: st === 'active' ? colors.primaryText : colors.infoText }}>
                {st === 'active' ? 'Իմ մատակարարը →' : st === 'pending' ? 'Հայտը ուղարկված է' : 'Դիտել →'}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
