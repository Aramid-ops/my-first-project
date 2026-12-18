// 🟢 Live շուկա (SPEC §61). միանգամից մեծ դիտում, վեր սահեցնել՝ հաջորդը
//   🛒 Պահանջարկ — գնորդը գրում է ինչ է պետք → մատակարարը «🏷 Առաջարկել գին»
//   🏷 Առաջարկ   — մատակարարը գրում է առաջարկը → գնորդը «🙋 Հետաքրքրված եմ»
// Ժապավենը միշտ մուգ է (ինչպես տեսանյութ), իսկ ձևերը՝ ընթացիկ թեմայով։
import { needFirm } from '@/components/guest-home';
import { needWork } from '@/components/supplier-guest-home';
import { t } from '@/lib/i18n';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, Text, TextInput, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { productEmoji } from '@/lib/categories';
import { formatAmd } from '@/lib/rules';
import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { channelName, supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { AdSlide, useAds, type Ad } from '@/components/ads';
import { HelpBox } from '@/components/guide';
import { ago, BG, Card, Glow, HINT_KEY, MUTED, OfferForm, PostForm, tone, WhoList, type Deal, type Req, type Tab } from '@/components/market-kit';
/** §140. 📣 գովազդ՝ ժապավենի ամեն 5-րդ տեղում */
type AdItem = { id: string; ad: Ad };
type Sheet = { kind: 'post' } | { kind: 'offer'; req: Req } | { kind: 'who'; deal: Deal } | null;

export default function LiveMarket() {
  const { session, employees, firms } = useStore();
  // §210. գնորդ՝ առանց ֆիրմայի. նայում է որպես գնորդ, գործողության համար՝ «1 քայլ»
  const guest = session?.kind === 'guest';
  // §215. մատակարար՝ առանց աշխատանքային նույնականացման
  const sguest = session?.kind === 'sguest';
  const gate = guest ? needFirm : sguest ? needWork : null;
  const isShop = session?.kind === 'shop' || guest;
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
    queueMicrotask(load);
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
    const timer = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!isShop && !me && !sguest) return <Redirect href="/" />;
  const postKind: Tab = isShop ? 'wants' : 'offers';
  const tn = tone[tab];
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
    if (gate) return gate();
    const { data, error } = await supabase.rpc('live_chat', { p_kind: kind, p_id: id });
    if (error) return setToast(error.message);
    if (data) router.push(`/chat/${data}`);
  };
  const interest = async (d: Deal) => {
    if (guest) return needFirm();
    const { error } = await supabase.from('deal_interests').insert({ deal_id: d.id, shop_id: shopId });
    setToast(error ? error.message : t('✓ Մատակարարը կտեղեկանա, որ հետաքրքրված եք'));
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
    const meta = [r.price_hint ? `${t('ցանկալի՝ {a}', { a: formatAmd(Number(r.price_hint)) })}${r.unit ? `/${t(r.unit ?? '')}` : ''}` : null, ago(r.created_at), r.offers ? `🏷 ${r.offers}` : null];
    return (
      <Card
        emoji={productEmoji(r.text, r.category)}
        photo={r.photo_url}
        box={r.qty ? { b: String(Number(r.qty)), s: t(r.unit ?? '') } : null}
        kind={r.mine ? t('🛒 Ձեր պահանջը') : t('🛒 Պահանջ')}
        title={r.text}
        meta={meta.filter(Boolean).join(' · ') + (me && r.blocked ? t(' · ⛔ սև ցուցակում') : '')}
        tab="wants"
        extra={
          r.mine && offers.length ? (
            <View style={{ gap: 6 }}>
              {offers.slice(0, 3).map((o) => (
                <Text key={o.id} style={{ color: '#fff' }} numberOfLines={1}>
                  🏷 <Text style={{ fontWeight: '400' }}>{firms.find((f) => f.id === o.firm_id)?.name ?? t('Մատակարար')}</Text> · {o.text}
                  {o.price ? ` · ${formatAmd(Number(o.price))}` : ''}
                </Text>
              ))}
            </View>
          ) : null
        }
        keys={
          (me || sguest) && !r.blocked
            ? [
                { label: t('💬 Գրել'), onPress: () => chat('request', r.id) },
                r.my_offer
                  ? { label: t('✓ Առաջարկել եք'), onPress: () => router.push('/chats'), main: true }
                  : { label: t('🏷 Առաջարկել գին'), onPress: () => (sguest ? needWork() : setSheet({ kind: 'offer', req: r })), main: true },
              ]
            : r.mine
              ? [
                  // §103. պահանջը մնում է, մինչև գնորդը հանի կամ ստանա ապրանքը
                  { label: t('🗑 Հանել պահանջը'), onPress: () => closeReq(r) },
                  { label: r.offers ? t('💬 Առաջարկները · {a}', { a: r.offers }) : t('Դեռ առաջարկ չկա'), onPress: () => router.push('/chats'), main: !!r.offers },
                ]
              : []
        }
        who={{ name: r.shop_name ?? (r.hidden ? t('🙈 Գնորդ') : t('Գնորդ')), sub: [r.district ? `📍 ${t(r.district)}` : '', !r.mine && r.verified === false ? t('⏳ Գնորդը դեռ նույնականացված չէ') : ''].filter(Boolean).join(' · '), logo: r.shop_logo, id: r.id }}
        onCall={me && r.phone ? () => Linking.openURL(`tel:${r.phone}`) : undefined}
      />
    );
  };

  const renderDeal = (d: Deal) => {
    const meta = [d.qty ? `${Number(d.qty)} ${t(d.unit ?? '')}`.trim() : null, ago(d.created_at), d.audience === 'clients' ? t('🤝 միայն հաճախորդներին') : null];
    return (
      <Card
        emoji={productEmoji(d.text, d.category)}
        photo={d.photo_url}
        box={d.price ? { b: formatAmd(Number(d.price)).replace(' ֏', ''), s: `֏${d.unit ? ` / ${t(d.unit ?? '')}` : ''}` } : null}
        kind={d.mine ? t('🏷 Ձեր առաջարկը') : t('🏷 Առաջարկ')}
        title={d.text}
        meta={meta.filter(Boolean).join(' · ')}
        tab="offers"
        keys={
          isShop
            ? [
                { label: t('💬 Գրել'), onPress: () => chat('deal', d.id) },
                d.interested ? { label: t('✓ Հետաքրքրված եք'), onPress: () => router.push('/chats'), main: true } : { label: t('🙋 Հետաքրքրված եմ'), onPress: () => interest(d), main: true },
              ]
            : d.mine
              ? [
                  { label: t('🙋 {a} գնորդ', { a: d.interests ?? 0 }), onPress: () => setSheet({ kind: 'who', deal: d }), main: true },
                  { label: t('🗑 Հանել առաջարկը'), onPress: () => closeDeal(d) },
                ]
              : []
        }
        who={{ name: d.firm_name, sub: d.employee_name ?? '', logo: d.firm_logo, id: d.firm_id ?? d.id }}
        onWho={isShop && d.firm_id ? () => (guest ? needFirm() : router.push(`/shop/firm/${d.firm_id}`)) : undefined}
        onCall={isShop && d.phone ? () => Linking.openURL(`tel:${d.phone}`) : undefined}
      />
    );
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: BG, overflow: 'hidden' }} edges={['top', 'left', 'right']}>
      <Glow color={tn.glow} />
      <View style={{ flex: 1, width: '100%', maxWidth: 720, alignSelf: 'center' }}>
        {/* Վերև. հետ + երկու հավասար ներդիր */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingTop: 8 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
            <Text style={{ fontSize: 26, color: '#fff' }}>‹</Text>
          </Pressable>
          {(['wants', 'offers'] as Tab[]).map((k) => {
            const on = tab === k;
            const n = k === 'wants' ? (reqs ?? []).length : deals.length;
            return (
              <Pressable key={k} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => changeTab(k)}
                style={{ flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? tone[k].btn : 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: on ? tone[k].btn : 'rgba(255,255,255,0.12)' }}>
                <Text style={{ color: '#fff', fontWeight: '400', fontSize: 14 }} numberOfLines={1}>
                  {k === 'wants' ? t('🛒 Պահանջարկ') : t('🏷 Առաջարկ')} · {n}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {/* Որոնում + ➕ */}
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 10 }}>
          <TextInput value={q} onChangeText={changeQ} placeholder={tab === 'wants' ? t('🔎 Փնտրել՝ ձու, միս…') : t('🔎 Փնտրել՝ կարագ, ձեթ…')} placeholderTextColor={MUTED}
            accessibilityLabel={t("Փնտրել Live շուկայում")} autoCorrect={false} importantForAutofill="no"
            style={{ flex: 1, minWidth: 0, height: 44, borderRadius: 14, paddingHorizontal: 14, fontSize: 15, color: '#fff', backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)' }} />
          <Pressable accessibilityRole="button" onPress={() => (gate ? gate() : setSheet({ kind: 'post' }))}
            style={{ height: 44, paddingHorizontal: 14, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: tone[postKind].btn }}>
            <Text style={{ color: '#fff', fontWeight: '400' }}>{isShop ? t('➕ Ուզում եմ') : t('➕ Առաջարկել')}</Text>
          </Pressable>
        </View>
        {toast ? <Text style={{ color: '#fff', backgroundColor: 'rgba(255,255,255,0.12)', marginHorizontal: 14, marginTop: 8, padding: 10, borderRadius: 12 }}>{toast}</Text> : null}

        {/* Ժապավեն. մեկ գրառում = մեկ էկրան */}
        <View style={{ paddingHorizontal: 14, paddingTop: 10 }}><HelpBox id="market" closed /></View>
        <View style={{ flex: 1 }} onLayout={(e) => setH(e.nativeEvent.layout.height)}>
          {reqs === null ? <Text style={{ color: MUTED, textAlign: 'center', marginTop: 40 }}>{t('Բեռնվում է…')}</Text> : null}
          {reqs !== null && !items.length ? (
            <View style={{ alignItems: 'center', marginTop: 60, gap: 8, paddingHorizontal: 30 }}>
              <Text style={{ fontSize: 56 }}>{tab === 'wants' ? '🛒' : '🏷'}</Text>
              <Text style={{ color: '#fff', fontSize: 17, fontWeight: '400', textAlign: 'center' }}>{q ? t('Ոչինչ չգտնվեց') : t('Դեռ ոչինչ չկա')}</Text>
              {tab === postKind ? <Text style={{ color: MUTED, textAlign: 'center' }}>{t('Սեղմեք «{a}»՝ առաջինը լինելու համար', { a: isShop ? t('➕ Ուզում եմ') : t('➕ Առաջարկել') })}</Text> : null}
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
              <Text style={{ color: '#fff', fontWeight: '400', fontSize: 12 }}>{Math.min(index + 1, feed.length)} / {feed.length}</Text>
            </View>
          ) : null}
          {hint && items.length > 1 && index === 0 ? (
            <View pointerEvents="none" style={{ position: 'absolute', bottom: 8, left: 0, right: 0, alignItems: 'center' }}>
              <Text style={{ fontSize: 22 }}>👆</Text>
              <Text style={{ color: '#C9D1D9', fontSize: 12 }}>{t('Սահեցրեք վեր՝ հաջորդը')}</Text>
            </View>
          ) : null}
        </View>
      </View>

      <Modal visible={!!sheet} transparent animationType="slide" onRequestClose={() => setSheet(null)}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, justifyContent: 'flex-end' }}>
          <Pressable accessibilityLabel={t("Փակել")} onPress={() => setSheet(null)} style={{ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, backgroundColor: 'rgba(0,0,0,0.5)' }} />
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
                  setToast(t('✓ Հրապարակված է'));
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
                  setToast(t('✓ Առաջարկը ուղարկված է, շարունակությունը՝ չաթում'));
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
