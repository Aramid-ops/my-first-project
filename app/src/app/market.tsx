// 🟢 Live շուկա (SPEC §61). միանգամից մեծ դիտում, վեր սահեցնել՝ հաջորդը
//   🛒 Պահանջարկ — խանութը գրում է ինչ է պետք → մատակարարը «🏷 Առաջարկել գին»
//   🏷 Առաջարկ   — մատակարարը գրում է առաջարկը → խանութը «🙋 Հետաքրքրված եմ»
// Ժապավենը միշտ մուգ է (ինչպես տեսանյութ), իսկ ձևերը՝ ընթացիկ թեմայով։
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { productEmoji } from '@/lib/categories';
import { colorFor } from '@/lib/mappers';
import { pickAndUpload } from '@/lib/media';
import { formatAmd, formatDayTime } from '@/lib/rules';
import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { channelName, supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Chips, Logo, styles } from '@/lib/ui';
import { AdSlide, useAds, type Ad } from '@/components/ads';
import { HelpBox } from '@/components/guide';

type Req = {
  id: string; text: string; category: string | null; price_hint: number | null; created_at: string; shop_name: string | null; district: string | null; hidden?: boolean;
  phone: string | null; mine: boolean; my_offer: string | null; offers: number; qty: number | null; unit: string | null; blocked: boolean; photo_url: string | null; shop_logo: string | null;
};
type Deal = {
  id: string; firm_id: string | null; firm_name: string; firm_logo: string | null; text: string; category: string | null; price: number | null; created_at: string;
  employee_name: string | null; phone: string | null; mine: boolean; interested: boolean; interests: number | null; qty: number | null; unit: string | null; audience: 'all' | 'clients'; photo_url: string | null;
};
type Tab = 'wants' | 'offers';
/** §140. 📣 գովազդ՝ ժապավենի ամեն 5-րդ տեղում */
type AdItem = { id: string; ad: Ad };
type Sheet = { kind: 'post' } | { kind: 'offer'; req: Req } | { kind: 'who'; deal: Deal } | null;

// Մուգ ժապավենի գույները. կանաչ՝ պահանջարկ, բորդո՝ առաջարկ
const BG = '#11151C';
const MUTED = '#AEB6BF';
const tone = {
  wants: { glow: 'rgba(34,142,92,0.22)', acc: '#5FD39A', btn: '#228E5C' },
  offers: { glow: 'rgba(122,35,56,0.32)', acc: '#E8A0B0', btn: '#8C2F45' },
};
const units = ['հատ', 'կգ', 'լ', 'տուփ', 'արկղ', 'բլոկ'];
const HINT_KEY = 'matakarar.liveHint';

/** «հենց հիմա», «5 ր առաջ», «2 ժ առաջ», հետո՝ ամսաթիվ */
function ago(iso: string) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return 'հենց հիմա';
  if (m < 60) return `${m} ր առաջ`;
  if (m < 24 * 60) return `${Math.round(m / 60)} ժ առաջ`;
  return formatDayTime(iso);
}

export default function LiveMarket() {
  const { session, employees, firms } = useStore();
  const isShop = session?.kind === 'shop';
  const shopId = session?.kind === 'shop' ? session.shopId : null;
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const [tab, setTab] = useState<Tab>(isShop ? 'wants' : 'offers');
  const [reqs, setReqs] = useState<Req[] | null>(null);
  const [deals, setDeals] = useState<Deal[]>([]);
  const [myOffers, setMyOffers] = useState<{ id: string; request_id: string; firm_id: string; text: string; price: number | null }[]>([]);
  const [q, setQ] = useState('');
  const [h, setH] = useState(0);
  const [index, setIndex] = useState(0);
  const [hint, setHint] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet>(null);
  const listRef = useRef<FlatList<Req | Deal | AdItem>>(null);
  const ads = useAds('live', 5);
  const [pulling, setPulling] = useState(false);

  const load = useCallback(async () => {
    const [r, d] = await Promise.all([supabase.rpc('live_requests'), supabase.rpc('live_deals')]);
    setReqs((r.data ?? []) as Req[]);
    setDeals((d.data ?? []) as Deal[]);
    if (isShop) {
      const { data } = await supabase.from('supply_offers').select('id, request_id, firm_id, text, price').order('created_at');
      setMyOffers((data ?? []) as typeof myOffers);
    }
  }, [isShop]);
  useEffect(() => {
    load();
    const ch = supabase
      .channel(channelName('live-market'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_requests' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supply_offers' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'supplier_deals' }, load)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'deal_interests' }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load]);
  // 👆 ակնարկը՝ միայն առաջին անգամ, մինչև առաջին սահեցումը
  useEffect(() => {
    AsyncStorage.getItem(HINT_KEY).then((v) => setHint(!v));
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  if (!isShop && !me) return <Redirect href="/" />;
  const postKind: Tab = isShop ? 'wants' : 'offers';
  const t = tone[tab];
  const items: (Req | Deal)[] =
    tab === 'wants'
      ? (reqs ?? []).filter((r) => matches(`${r.text} ${r.category ?? ''} ${r.shop_name ?? ''} ${r.district ?? ''}`, q))
      : deals.filter((d) => matches(`${d.text} ${d.category ?? ''} ${d.firm_name}`, q));
  const feed: (Req | Deal | AdItem)[] = items.flatMap((x, i) => {
    // §143. գովազդը՝ միայն «🏷 Առաջարկ» բաժնում
    const ad = tab === 'offers' && (i + 1) % 4 === 0 ? ads[((i + 1) / 4 - 1) % Math.max(ads.length, 1)] : undefined;
    return ad ? [x, { id: `ad-${ad.id}-${i}`, ad }] : [x];
  });

  // ներդիրը կամ որոնումը փոխվեց → ժապավենը սկզբից
  const toTop = () => {
    setIndex(0);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };
  const changeTab = (k: Tab) => { setTab(k); toTop(); };
  const changeQ = (v: string) => { setQ(v); toTop(); };
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!h) return;
    const i = Math.round(e.nativeEvent.contentOffset.y / h);
    if (i !== index) setIndex(i);
    if (hint && i > 0) {
      setHint(false);
      AsyncStorage.setItem(HINT_KEY, '1');
    }
  };
  const chat = async (kind: 'request' | 'deal', id: string) => {
    const { data, error } = await supabase.rpc('live_chat', { p_kind: kind, p_id: id });
    if (error) return setToast(error.message);
    if (data) router.push(`/chat/${data}`);
  };
  const interest = async (d: Deal) => {
    const { error } = await supabase.from('deal_interests').insert({ deal_id: d.id, shop_id: shopId });
    setToast(error ? error.message : '✓ Մատակարարը կտեղեկանա, որ հետաքրքրված եք');
    load();
  };
  const closeReq = async (r: Req) => {
    const { error } = await supabase.from('supply_requests').update({ status: 'closed' }).eq('id', r.id);
    if (error) setToast(error.message);
    load();
  };
  const closeDeal = async (d: Deal) => {
    const { error } = await supabase.from('supplier_deals').update({ status: 'closed' }).eq('id', d.id);
    if (error) setToast(error.message);
    load();
  };

  const renderReq = (r: Req) => {
    const offers = myOffers.filter((o) => o.request_id === r.id);
    const meta = [r.price_hint ? `ցանկալի՝ ${formatAmd(Number(r.price_hint))}${r.unit ? `/${r.unit}` : ''}` : null, ago(r.created_at), r.offers ? `🏷 ${r.offers}` : null];
    return (
      <Card
        emoji={productEmoji(r.text, r.category)}
        photo={r.photo_url}
        box={r.qty ? { b: String(Number(r.qty)), s: r.unit ?? '' } : null}
        kind={r.mine ? '🛒 Ձեր պահանջը' : '🛒 Պահանջ'}
        title={r.text}
        meta={meta.filter(Boolean).join(' · ') + (me && r.blocked ? ' · ⛔ սև ցուցակում' : '')}
        tab="wants"
        extra={
          r.mine && offers.length ? (
            <View style={{ gap: 6 }}>
              {offers.slice(0, 3).map((o) => (
                <Text key={o.id} style={{ color: '#fff' }} numberOfLines={1}>
                  🏷 <Text style={{ fontWeight: '700' }}>{firms.find((f) => f.id === o.firm_id)?.name ?? 'Մատակարար'}</Text> · {o.text}
                  {o.price ? ` · ${formatAmd(Number(o.price))}` : ''}
                </Text>
              ))}
            </View>
          ) : null
        }
        keys={
          me && !r.blocked
            ? [
                { label: '💬 Գրել', onPress: () => chat('request', r.id) },
                r.my_offer
                  ? { label: '✓ Առաջարկել եք', onPress: () => router.push('/chats'), main: true }
                  : { label: '🏷 Առաջարկել գին', onPress: () => setSheet({ kind: 'offer', req: r }), main: true },
              ]
            : r.mine
              ? [
                  // §103. պահանջը մնում է, մինչև խանութը հանի կամ ստանա ապրանքը
                  { label: '🗑 Հանել պահանջը', onPress: () => closeReq(r) },
                  { label: r.offers ? `💬 Առաջարկները · ${r.offers}` : 'Դեռ առաջարկ չկա', onPress: () => router.push('/chats'), main: !!r.offers },
                ]
              : []
        }
        who={{ name: r.shop_name ?? (r.hidden ? '🙈 Խանութ' : 'Խանութ'), sub: r.district ? `📍 ${r.district}` : '', logo: r.shop_logo, id: r.id }}
        onCall={me && r.phone ? () => Linking.openURL(`tel:${r.phone}`) : undefined}
      />
    );
  };

  const renderDeal = (d: Deal) => {
    const meta = [d.qty ? `${Number(d.qty)} ${d.unit ?? ''}`.trim() : null, ago(d.created_at), d.audience === 'clients' ? '🤝 միայն հաճախորդներին' : null];
    return (
      <Card
        emoji={productEmoji(d.text, d.category)}
        photo={d.photo_url}
        box={d.price ? { b: formatAmd(Number(d.price)).replace(' ֏', ''), s: `֏${d.unit ? ` / ${d.unit}` : ''}` } : null}
        kind={d.mine ? '🏷 Ձեր առաջարկը' : '🏷 Առաջարկ'}
        title={d.text}
        meta={meta.filter(Boolean).join(' · ')}
        tab="offers"
        keys={
          isShop
            ? [
                { label: '💬 Գրել', onPress: () => chat('deal', d.id) },
                d.interested ? { label: '✓ Հետաքրքրված եք', onPress: () => router.push('/chats'), main: true } : { label: '🙋 Հետաքրքրված եմ', onPress: () => interest(d), main: true },
              ]
            : d.mine
              ? [
                  { label: `🙋 ${d.interests ?? 0} խանութ`, onPress: () => setSheet({ kind: 'who', deal: d }), main: true },
                  { label: '🗑 Հանել առաջարկը', onPress: () => closeDeal(d) },
                ]
              : []
        }
        who={{ name: d.firm_name, sub: d.employee_name ?? '', logo: d.firm_logo, id: d.firm_id ?? d.id }}
        onWho={isShop && d.firm_id ? () => router.push(`/shop/firm/${d.firm_id}`) : undefined}
        onCall={isShop && d.phone ? () => Linking.openURL(`tel:${d.phone}`) : undefined}
      />
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: BG, overflow: 'hidden' }} edges={['top', 'left', 'right']}>
      <Glow color={t.glow} />
      <View style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        {/* Վերև. հետ + երկու հավասար ներդիր */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
            <Text style={{ fontSize: 26, color: '#fff' }}>‹</Text>
          </Pressable>
          {(['wants', 'offers'] as Tab[]).map((k) => {
            const on = tab === k;
            const n = k === 'wants' ? (reqs ?? []).length : deals.length;
            return (
              <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => changeTab(k)}
                style={{ flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? tone[k].btn : 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: on ? tone[k].btn : 'rgba(255,255,255,0.12)' }}>
                <Text style={{ color: '#fff', fontWeight: '700', fontSize: 14 }} numberOfLines={1}>
                  {k === 'wants' ? '🛒 Պահանջարկ' : '🏷 Առաջարկ'} · {n}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {/* Որոնում + ➕ */}
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 10 }}>
          <TextInput value={q} onChangeText={changeQ} placeholder={tab === 'wants' ? '🔎 Փնտրել՝ ձու, միս…' : '🔎 Փնտրել՝ կարագ, ձեթ…'} placeholderTextColor={MUTED}
            accessibilityLabel="Փնտրել Live շուկայում" autoCorrect={false} importantForAutofill="no"
            style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 14, paddingHorizontal: 14, fontSize: 15, color: '#fff', backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }} />
          <Pressable accessibilityRole="button" onPress={() => setSheet({ kind: 'post' })}
            style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tone[postKind].btn }}>
            <Text style={{ color: '#fff', fontWeight: '800' }}>{isShop ? '➕ Ուզում եմ' : '➕ Առաջարկել'}</Text>
          </Pressable>
        </View>
        {toast ? <Text style={{ color: '#fff', backgroundColor: 'rgba(255,255,255,0.12)', marginHorizontal: 14, marginTop: 8, padding: 10, borderRadius: 12 }}>{toast}</Text> : null}

        {/* Ժապավեն. մեկ գրառում = մեկ էկրան */}
        <View style={{ paddingHorizontal: 14, paddingTop: 10 }}><HelpBox id="market" closed /></View>
        <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
          {reqs === null ? <Text style={{ color: MUTED, textAlign: 'center', marginTop: 40 }}>Բեռնվում է…</Text> : null}
          {reqs !== null && !items.length ? (
            <View style={{ alignItems: 'center', marginTop: 60, gap: 8, paddingHorizontal: 30 }}>
              <Text style={{ fontSize: 56 }}>{tab === 'wants' ? '🛒' : '🏷'}</Text>
              <Text style={{ color: '#fff', fontSize: 17, fontWeight: '700', textAlign: 'center' }}>{q ? 'Ոչինչ չգտնվեց' : 'Դեռ ոչինչ չկա'}</Text>
              {tab === postKind ? <Text style={{ color: MUTED, textAlign: 'center' }}>Սեղմեք «{isShop ? '➕ Ուզում եմ' : '➕ Առաջարկել'}»՝ առաջինը լինելու համար</Text> : null}
            </View>
          ) : null}
          {h > 0 && items.length ? (
            <FlatList
              ref={listRef}
              data={feed}
              keyExtractor={(x) => x.id}
              pagingEnabled
              snapToInterval={h}
              decelerationRate="fast"
              showsVerticalScrollIndicator={false}
              onScroll={onScroll}
              scrollEventThrottle={32}
              // ⬇️ ներքև քաշել՝ նոր առաջարկներ/պահանջներ (SPEC §100)
              refreshing={pulling}
              onRefresh={async () => {
                setPulling(true);
                try {
                  await load();
                } finally {
                  setPulling(false);
                }
              }}
              getItemLayout={(_, i) => ({ length: h, offset: h * i, index: i })}
              renderItem={({ item, index: i }) => <View style={{ height: h }}>{'ad' in item ? <AdSlide ad={item.ad} current={i === index} /> : tab === 'wants' ? renderReq(item as Req) : renderDeal(item as Deal)}</View>}
            />
          ) : null}
          {items.length ? (
            <View pointerEvents="none" style={{ position: 'absolute', top: 10, right: 16, backgroundColor: 'rgba(255,255,255,0.1)', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
              <Text style={{ color: '#fff', fontWeight: '700', fontSize: 12 }}>{Math.min(index + 1, feed.length)} / {feed.length}</Text>
            </View>
          ) : null}
          {hint && items.length > 1 && index === 0 ? (
            <View pointerEvents="none" style={{ position: 'absolute', bottom: 8, left: 0, right: 0, alignItems: 'center' }}>
              <Text style={{ fontSize: 22 }}>👆</Text>
              <Text style={{ color: '#C9D1D9', fontSize: 12 }}>Սահեցրեք վեր՝ հաջորդը</Text>
            </View>
          ) : null}
        </View>
      </View>

      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable accessibilityLabel="Փակել" onPress={() => setSheet(null)} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />
          <View style={{ backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 18, gap: 10, maxHeight: '88%', width: '100%', maxWidth: 720, alignSelf: 'center' }}>
            <View style={{ alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.borderStrong }} />
            {sheet?.kind === 'post' ? (
              <PostForm isShop={isShop} folder={isShop ? `shop/${shopId}` : `firm/${me?.firmId}`}
                onSubmit={async (row) => {
                  const { error } = isShop
                    ? await supabase.from('supply_requests').insert({ text: row.text, qty: row.qty, unit: row.unit, price_hint: row.price, photo_url: row.photo, shop_id: shopId, hidden: row.hidden })
                    : await supabase.from('supplier_deals').insert({ text: row.text, qty: row.qty, unit: row.unit, price: row.price, photo_url: row.photo, audience: row.audience, hidden: row.hidden, firm_id: me!.firmId, employee_id: me!.id });
                  if (error) return error.message;
                  setSheet(null);
                  setQ('');
                  changeTab(postKind);
                  setToast('✓ Հրապարակված է');
                  await load();
                  setTimeout(toTop, 50); // նորը՝ առաջինը (վեբում զննիչը պահում է դիրքը)
                  return null;
                }} />
            ) : null}
            {sheet?.kind === 'offer' && me ? (
              <OfferForm req={sheet.req}
                onSubmit={async (text, price) => {
                  const { error } = await supabase.from('supply_offers').insert({ request_id: sheet.req.id, firm_id: me.firmId, employee_id: me.id, text, price });
                  if (error) return error.message;
                  setSheet(null);
                  setToast('✓ Առաջարկը ուղարկված է, շարունակությունը՝ չաթում');
                  load();
                  return null;
                }} />
            ) : null}
            {sheet?.kind === 'who' ? <WhoList deal={sheet.deal} /> : null}
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

/** Փափուկ լույս անկյուններում (առանց լրացուցիչ գրադարանների) */
function Glow({ color }: { color: string }) {
  const blob = (size: number, pos: object) => (
    <View pointerEvents="none" style={[{ position: 'absolute', width: size, height: size, borderRadius: size / 2, backgroundColor: color }, pos]} />
  );
  return (
    <>
      {blob(420, { top: -220, left: -200 })}
      {blob(300, { top: -150, left: -130 })}
      {blob(380, { bottom: -200, right: -190 })}
      {blob(260, { bottom: -130, right: -120 })}
    </>
  );
}

type Key = { label: string; onPress: () => void; main?: boolean };
function Card(p: {
  emoji: string; photo: string | null; box: { b: string; s: string } | null; kind: string; title: string; meta: string; tab: Tab;
  extra?: ReactNode; keys: Key[]; who: { name: string; sub: string; logo: string | null; id: string }; onWho?: () => void; onCall?: () => void;
}) {
  const t = tone[p.tab];
  const c = colorFor(p.who.id);
  return (
    <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 14, paddingHorizontal: 20, paddingVertical: 16 }} showsVerticalScrollIndicator={false} nestedScrollEnabled>
      {/* Նկար կամ ապրանքի նշանը լուսավոր շրջանում */}
      <View style={{ alignSelf: 'center', width: 190, height: 190, borderRadius: 95, borderWidth: 5, borderColor: 'rgba(255,255,255,0.14)', alignItems: 'center', justifyContent: 'center' }}>
        <View style={{ width: 160, height: 160, borderRadius: 80, overflow: 'hidden', backgroundColor: 'rgba(255,255,255,0.08)', alignItems: 'center', justifyContent: 'center', shadowColor: t.btn, shadowOpacity: 0.8, shadowRadius: 30 }}>
          {p.photo ? <Image source={{ uri: p.photo }} style={{ width: 160, height: 160 }} contentFit="cover" accessibilityLabel={p.title} /> : <Text style={{ fontSize: 76 }}>{p.emoji}</Text>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
        {p.box ? (
          <View style={{ minWidth: 76, height: 76, paddingHorizontal: 8, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.1)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)' }}>
            <Text style={{ color: '#fff', fontSize: 22, fontWeight: '800' }}>{p.box.b}</Text>
            <Text style={{ color: MUTED, fontSize: 11 }}>{p.box.s}</Text>
          </View>
        ) : null}
        <View style={{ flex: 1 }}>
          <Text style={{ color: t.acc, fontWeight: '700', fontSize: 12 }}>{p.kind}</Text>
          <Text style={{ color: '#fff', fontSize: 25, fontWeight: '800' }} numberOfLines={3}>{p.title}</Text>
        </View>
      </View>
      {p.meta ? <Text style={{ color: MUTED, fontSize: 13, textAlign: 'center' }}>{p.meta}</Text> : null}
      {p.extra}
      {p.keys.length ? (
        <View style={{ flexDirection: 'row', gap: 12 }}>
          {p.keys.map((k) => (
            <Pressable key={k.label} accessibilityRole="button" onPress={k.onPress}
              style={{ flex: 1, height: 58, borderRadius: 18, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6, backgroundColor: k.main ? t.btn : '#262D36', borderBottomWidth: 4, borderBottomColor: 'rgba(0,0,0,0.35)' }}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }} numberOfLines={1}>{k.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {/* Ով է */}
      <Pressable disabled={!p.onWho} onPress={p.onWho} accessibilityRole={p.onWho ? 'button' : undefined}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 18, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }}>
        <Logo name={p.who.name} uri={p.who.logo ?? undefined} bg={c.bg} fg={c.fg} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: '#fff', fontWeight: '700' }} numberOfLines={1}>{p.who.name}</Text>
          {p.who.sub ? <Text style={{ color: MUTED, fontSize: 12 }} numberOfLines={1}>{p.who.sub}</Text> : null}
        </View>
        {p.onCall ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Զանգել" onPress={p.onCall} hitSlop={8} style={{ padding: 6 }}>
            <Text style={{ fontSize: 20 }}>📞</Text>
          </Pressable>
        ) : null}
        {p.onWho ? <Text style={{ color: MUTED, fontSize: 20 }}>›</Text> : null}
      </Pressable>
    </ScrollView>
  );
}

const field = () => ({ minHeight: 48, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 16, backgroundColor: colors.card, color: colors.text }) as const;

function PostForm({ isShop, folder, onSubmit }: {
  isShop: boolean; folder: string;
  onSubmit: (row: { text: string; qty: number | null; unit: string | null; price: number | null; photo: string | null; audience: 'all' | 'clients'; hidden: boolean }) => Promise<string | null>;
}) {
  const [text, setText] = useState('');
  const [qty, setQty] = useState('');
  const [unit, setUnit] = useState('հատ');
  const [price, setPrice] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);
  const [audience, setAudience] = useState<'all' | 'clients'>('all');
  // §74. 🙈 Թաքցնել անունս. մյուսները տեսնում են միայն թաղամասը / ոլորտը
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const send = async () => {
    const t = text.trim();
    if (t.length < 2) return setMsg('Գրեք ապրանքը');
    const q = qty ? Number(qty.replace(',', '.')) : null;
    if (q !== null && !(q > 0)) return setMsg('Քանակը պետք է լինի 0-ից մեծ թիվ');
    setBusy(true);
    const err = await onSubmit({ text: t, qty: q, unit: q ? unit : null, price: price ? Number(price) : null, photo, audience, hidden });
    setBusy(false);
    setMsg(err);
  };
  return (
    <ScrollView contentContainerStyle={{ gap: 10 }} keyboardShouldPersistTaps="handled">
      <Text style={[styles.strong, { fontSize: 18 }]}>{isShop ? '➕ Ի՞նչ եք ուզում' : '➕ Ի՞նչ եք առաջարկում'}</Text>
      <TextInput value={text} onChangeText={setText} placeholder={isShop ? 'Օր.՝ Ձեթ արևածաղկի, 20 լ' : 'Օր.՝ Կարագ 82%, առաքում ամեն օր'} placeholderTextColor={colors.textMuted}
        accessibilityLabel="Ապրանքը" autoFocus importantForAutofill="no" style={field()} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput value={qty} onChangeText={(v) => setQty(v.replace(/[^\d.,]/g, ''))} placeholder="Քանակ" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad"
          accessibilityLabel="Քանակ" importantForAutofill="no" style={[field(), { flex: 1 }]} />
        <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ''))} placeholder={`${isShop ? 'Ցանկալի գին' : 'Գին'}, ֏/${unit}`} placeholderTextColor={colors.textMuted}
          keyboardType="number-pad" accessibilityLabel="Գին" importantForAutofill="no" style={[field(), { flex: 1.3 }]} />
      </View>
      <Chips options={units.map((u) => ({ value: u, label: u }))} value={unit} onChange={setUnit} />
      {!isShop ? (
        <Chips options={[{ value: 'all', label: '🌍 Բոլոր խանութներին' }, { value: 'clients', label: '🤝 Միայն իմ հաճախորդներին' }]} value={audience} onChange={setAudience} />
      ) : null}
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: hidden }} onPress={() => setHidden(!hidden)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingHorizontal: 12, borderRadius: radius.md, borderWidth: 1, borderColor: hidden ? colors.primary : colors.borderStrong, backgroundColor: hidden ? colors.primarySoft : colors.card }}>
        <Text style={{ fontSize: 18 }}>{hidden ? '🙈' : '👁'}</Text>
        <View style={{ flex: 1 }}>
          <Text style={[styles.strong, { fontSize: 14 }]}>{hidden ? '✓ Անունս թաքնված է' : 'Թաքցնել անունս'}</Text>
          <Text style={styles.muted}>{isShop ? 'կերևա միայն թաղամասը' : 'կերևա միայն ոլորտը'}. չաթում էլ՝ մինչև «🤝 Համագործակցել»</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" onPress={async () => { const r = await pickAndUpload(folder); if (r.error) setMsg(r.error); if (r.url) setPhoto(r.url); }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: colors.card }}>
        {photo ? <Image source={{ uri: photo }} style={{ width: 40, height: 40, borderRadius: 10 }} contentFit="cover" /> : null}
        <Text style={[styles.body, { flex: 1 }]}>{photo ? '📷 Նկարը կա · փոխել' : '📷 Ավելացնել նկար (ըստ ցանկության)'}</Text>
        {photo ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Հանել նկարը" onPress={() => setPhoto(null)} hitSlop={8}>
            <Text style={{ color: colors.textMuted, fontSize: 18 }}>✕</Text>
          </Pressable>
        ) : null}
      </Pressable>
      <Text style={styles.muted}>Նկար չլինելու դեպքում կերևա ապրանքի նշանը (🥚, 🥩…)։ Կատեգորիան ընտրվում է ինքնաշխատ։</Text>
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <Button label={busy ? 'Հրապարակվում է…' : '📣 Հրապարակել'} disabled={busy} onPress={send} />
    </ScrollView>
  );
}

function OfferForm({ req, onSubmit }: { req: Req; onSubmit: (text: string, price: number | null) => Promise<string | null> }) {
  const [text, setText] = useState('');
  const [price, setPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <View style={{ gap: 10 }}>
      <Text style={[styles.strong, { fontSize: 18 }]}>🏷 Առաջարկ՝ «{req.text}»</Text>
      <TextInput value={text} onChangeText={setText} placeholder="Օր.՝ Ունենք, առաքում վաղը" placeholderTextColor={colors.textMuted} multiline autoFocus
        accessibilityLabel="Ձեր առաջարկը" importantForAutofill="no" style={[field(), { minHeight: 80, paddingVertical: 10, textAlignVertical: 'top' }]} />
      <TextInput value={price} onChangeText={(v) => setPrice(v.replace(/\D/g, ''))} placeholder={`Գին, ֏${req.unit ? `/${req.unit}` : ''} (ըստ ցանկ.)`} placeholderTextColor={colors.textMuted}
        keyboardType="number-pad" accessibilityLabel="Առաջարկի գինը" importantForAutofill="no" style={field()} />
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <Button label={busy ? 'Ուղարկվում է…' : 'Ուղարկել'} disabled={busy || !text.trim()}
        onPress={async () => { setBusy(true); setMsg(await onSubmit(text.trim(), price ? Number(price) : null)); setBusy(false); }} />
    </View>
  );
}

function WhoList({ deal }: { deal: Deal }) {
  const [who, setWho] = useState<{ shop_id: string; name: string; district: string | null; phone: string | null }[] | null>(null);
  useEffect(() => {
    supabase.rpc('deal_interested_shops', { p_deal: deal.id }).then(({ data }) => setWho((data ?? []) as NonNullable<typeof who>));
  }, [deal.id]);
  return (
    <View style={{ gap: 8 }}>
      <Text style={[styles.strong, { fontSize: 18 }]}>🙋 Հետաքրքրված են՝ «{deal.text}»</Text>
      {who === null ? <Text style={styles.muted}>Բեռնվում է…</Text> : null}
      {who && !who.length ? <Text style={styles.muted}>Դեռ ոչ ոք</Text> : null}
      {(who ?? []).map((w) => (
        <View key={w.shop_id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8, paddingVertical: 6 }}>
          <Text style={[styles.body, { flex: 1 }]}>{w.name}{w.district ? ` · ${w.district}` : ''}</Text>
          {w.phone ? (
            <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${w.phone}`)} hitSlop={8}>
              <Text style={{ color: colors.primaryText, fontWeight: '600' }}>📞 {w.phone}</Text>
            </Pressable>
          ) : null}
        </View>
      ))}
    </View>
  );
}
