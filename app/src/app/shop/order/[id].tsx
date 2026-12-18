// Պատվերի մանրամասներ. վիճակ, ապրանքներ, «Խնդիր» ամեն տողի կողքին, «Կրկնել պատվերը»
import { currentLang, t } from '@/lib/i18n';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { RefreshScroll } from '@/components/refresh-scroll';
import { ItemChange } from '@/components/order-edit';
import { RateCard } from '@/components/score';
import { issueStatusText } from '@/components/home-kit';
import { pickAndUpload } from '@/lib/media';
import { mapOrder } from '@/lib/mappers';
import { formatAmd, formatQty, formatTime } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { issueLabel, linePrice, lineQty, shopStatusLabel, type IssueKind } from '@/lib/types';
import { Button, Chips, Pill, say, Screen, styles, Title } from '@/lib/ui';

export default function ShopOrder() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, orders, firms, products, issues, links, reportIssue, repeatOrder, reload, sync, patch } = useStore();
  const [now] = useState(() => Date.now());   // էջը բացելու պահը (§166)
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [kind, setKind] = useState<IssueKind>('broken');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | undefined>();
  // §104. հին պատվեր (հաշվի պատմությունից/որոնումից)՝ բեռնված չէ → բերել սերվերից
  const has = orders.some((x) => x.id === id);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (has || !id) return;
    supabase.from('orders').select('*, order_items(*), order_events(*)').eq('id', id).maybeSingle().then(({ data }) => {
      if (data) patch((d) => ({ orders: [...d.orders, mapOrder(data)] }));
      else setMissing(true);
    });
  }, [has, id, patch]);
  if (session?.kind !== 'shop') return <Redirect href="/" />;
  const o = orders.find((x) => x.id === id);
  if (!o) return missing ? <Redirect href="/shop/orders" /> : <Screen><Text style={styles.muted}>{t('Բեռնվում է…')}</Text></Screen>;
  const firm = firms.find((f) => f.id === o.firmId);
  const myIssues = issues.filter((x) => x.orderId === o.id);
  // «⚠️ Խնդիր»՝ առաքումից N օր (մատակարարի պայման, լռելյայն 10) — SPEC §47
  const returnDays = links.find((l) => l.shopId === o.shopId && l.firmId === o.firmId)?.returnDays ?? 10;
  const issueUntil = new Date(`${o.deliveryDate}T23:59:59`).getTime() + returnDays * 86400000;
  const canIssue = o.status === 'delivered' && now <= issueUntil;
  const total = o.items.reduce((sum, i) => sum + lineQty(i) * linePrice(i), 0);
  const answer = async (itemId: string, accept: boolean) => {
    const { error } = await supabase.rpc('answer_substitute', { p_item: itemId, p_accept: accept });
    setMsg(error?.message ?? null);
    sync();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={`${t('Պատվեր')} № ${o.orderNo}${o.invoiceNumber ? ` · ${t('ֆակտուրա')} № ${o.invoiceNumber}` : ''}`}>{firm?.name}</Title>
      </View>

      <RefreshScroll keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        <View style={[styles.card, { gap: 6 }]}>
          <Pill text={shopStatusLabel[o.status]} tone={o.status === 'returned' ? 'warn' : 'ok'} />
          {o.events.map((e, i) => (
            <Text key={i} style={styles.muted}>
              {formatTime(e.at)} · {e.text}
            </Text>
          ))}
        </View>

        <View style={[styles.card, { gap: 4 }]}>
          {o.items.map((it) => {
            const p = products.find((x) => x.id === it.productId);
            const reported = myIssues.filter((x) => x.productId === it.productId);
            const isOpen = openItem === it.productId;
            return (
              <View key={it.id ?? it.productId} style={{ gap: 8, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.body}>{p?.name}</Text>
                    <Text style={styles.muted}>
                      {p ? formatQty(p, lineQty(it)) : lineQty(it)} · {formatAmd(linePrice(it))}
                    </Text>
                    <ItemChange item={it} unit={t(p?.unit ?? '')} />
                    {it.replacementOf ? <Text style={{ color: colors.infoText, fontSize: 13, fontWeight: '400' }}>{t('🔄 Փոխարինում · 0 ֏ (նախորդ խնդրի համար)')}</Text> : null}
                  </View>
                  {canIssue && !it.replacementOf ? (
                    <Pressable
                      accessibilityRole="button"
                      onPress={() => { setOpenItem(isOpen ? null : it.productId); setMsg(null); }}
                      style={{ minHeight: 40, paddingHorizontal: 12, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong, justifyContent: 'center' }}>
                      <Text style={{ color: colors.text }}>{t('Խնդիր')}</Text>
                    </Pressable>
                  ) : null}
                </View>
                {it.subStatus === 'proposed' && it.id ? (
                  <View style={{ gap: 8, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
                    <Text style={styles.body}>
                      {t('🔄 Մատակարարը առաջարկում է փոխարինել՝')} <Text style={styles.strong}>{products.find((x) => x.id === it.subProductId)?.name}</Text> × {it.subQty}
                      {products.find((x) => x.id === it.subProductId) ? ` · ${formatAmd(products.find((x) => x.id === it.subProductId)!.price)}` : ''}
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Button kind="outline" label={t("❌ Ոչ")} onPress={() => answer(it.id!, false)} style={{ flex: 1 }} />
                      <Button label={t("✅ Համաձայն եմ")} onPress={() => answer(it.id!, true)} style={{ flex: 1 }} />
                    </View>
                  </View>
                ) : null}
                {reported.map((r) => (
                  <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <Pill tone={r.status === 'rejected' || r.status === 'open' ? 'warn' : 'ok'} text={`${issueLabel[r.kind]}${r.qty ? ` · ${r.qty}` : ''} · ${issueStatusText(r)}`} />
                    {r.status === 'open' ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={t("Չեղարկել խնդիրը")}
                        hitSlop={8}
                        onPress={async () => {
                          patch((d) => ({ issues: d.issues.filter((x) => x.id !== r.id) }));
                          const { error } = await supabase.rpc('cancel_issue', { p_issue: r.id });
                          if (error) {
                            say(error.message);
                            reload();
                          } else sync();
                        }}>
                        <Text style={{ color: colors.textMuted, textDecorationLine: 'underline' }}>{t('✕ Չեղարկել')}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                ))}
                {isOpen ? (
                  <View style={{ gap: 8, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 12 }}>
                    <Chips options={(Object.keys(issueLabel) as IssueKind[]).map((k) => ({ value: k, label: issueLabel[k] }))} value={kind} onChange={setKind} />
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <TextInput placeholderTextColor={colors.textMuted} importantForAutofill="no" accessibilityLabel={t("Քանակ")} placeholder={t("Քանակ")} value={qty} onChangeText={(v) => setQty(v.replace(/[^\d.]/g, ''))} keyboardType="decimal-pad" style={input()} />
                      <TextInput placeholderTextColor={colors.textMuted} importantForAutofill="no" accessibilityLabel={t("Նշում")} placeholder={t("Նշում (ըստ ցանկության)")} value={note} onChangeText={setNote} style={[input(), { flex: 1 }]} />
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      onPress={async () => {
                        const r = await pickAndUpload(`shop/${o.shopId}`);
                        if (r.url) setPhoto(r.url);
                        if (r.error) setMsg(r.error);
                      }}
                      style={{ minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }}>
                      <Text>{photo ? t('📷 Լուսանկարը կցված է ✓') : t('📷 Կցել լուսանկար')}</Text>
                    </Pressable>
                    <Button
                      label={t("Ուղարկել մենեջերին և վարորդին")}
                      onPress={async () => {
                        const err = await reportIssue(o.id, it.productId, kind, qty ? Number(qty) : null, note, photo);
                        setMsg(err);
                        if (!err) { setOpenItem(null); setQty(''); setNote(''); setPhoto(undefined); }
                      }}
                    />
                    {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
                  </View>
                ) : null}
              </View>
            );
          })}
        </View>

        <Text style={[styles.strong, { textAlign: 'right' }]}>{t('Ընդամենը՝ {sum}', { sum: formatAmd(total) })}</Text>
        {o.status === 'delivered' ? (
          <Text style={styles.muted}>{canIssue ? t('⚠️ Խնդիր (վերադարձ, փոխարինում) կարող եք նշել մինչև {d}', { d: new Date(issueUntil).toLocaleDateString(currentLang() === 'ru' ? 'ru-RU' : 'hy-AM') }) : t('Խնդիր նշելու ժամկետն ({n} օր) անցել է', { n: returnDays })}</Text>
        ) : null}
        {o.status === 'delivered' ? <RateCard orderId={o.id} /> : null}
        {/* SPEC §70. գնորդը կարող է ավարտել պատվերը */}
        {['accepted', 'preparing', 'on_the_way'].includes(o.status) ? (
          <Button
            label={t("📥 Ստացա")}
            onPress={async () => {
              patch((d) => ({ orders: d.orders.map((x) => (x.id === o.id ? { ...x, status: 'delivered' } : x)) }));
              const { error } = await supabase.rpc('shop_mark_received', { p_order: o.id });
              if (error) {
                say(error.message);
                reload();
              } else sync();
            }}
          />
        ) : null}
        {msg && !openItem ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
        <Button kind="outline" label={t("🔁 Դարձնել ավտոմատ")} onPress={() => router.push(`/shop/auto?order=${o.id}`)} />
        <Button
          kind="dark"
          label={t("Կրկնել պատվերը")}
          onPress={() => {
            repeatOrder(o);
            router.push('/shop/cart');
          }}
        />
      </RefreshScroll>
    </Screen>
  );
}

const input = () => ({
  minHeight: 44,
  minWidth: 80,
  borderWidth: 1,
  borderColor: colors.borderStrong,
  borderRadius: radius.sm,
  paddingHorizontal: 10,
  backgroundColor: colors.card,
  color: colors.text,
}) as const;
