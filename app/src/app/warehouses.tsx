// 🗝 Բոլոր պահեստները (SPEC §82). գլխավոր պահեստապետ, տնօրեն, հաշվետար.
// 📦 գնորդների պատվերները՝ ֆիլտրով, 🖨 տպել, ↪️ փոխանցել այլ պահեստի · 📊 մնացորդ · 🔁 տեղափոխում պահեստից պահեստ
// · 💳 պարտքեր՝ ըստ պահեստի և մատակարարի, սահմանաչափով (SPEC §83)
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { RefreshScroll } from '@/components/refresh-scroll';
import { PeriodPicker, presetRange, rangeBounds, type Range } from '@/components/period-picker';
import { exportCsv } from '@/lib/export';
import { printInternalOrders } from '@/lib/print';
import { formatAmd, formatTime } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Screen, styles, Title } from '@/lib/ui';
import { useStore } from '@/lib/store';

type Wh = { id: string; name: string };
type IO = { id: string; shop_id: string; warehouse_id: string; status: 'sent' | 'issued' | 'canceled'; items: { key: string; name: string; unit: string; qty: number; issued?: number }[]; created_at: string };
type DebtRow = { warehouse_id: string; warehouse: string; firm_id: string; firm: string; delivered: number; paid: number; debt: number; credit_limit: number | null; used: number; block: boolean };
type Stock = { warehouse_id: string; warehouse: string; key: string; product_id: string | null; name: string; unit: string | null; qty: number };

const n = (v: string) => Number(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
const statusName = { sent: '⏳ սպասում է', issued: '✓ տրված', canceled: '✕ չեղարկված' };

export default function Warehouses() {
  useStore(); // §205. թեմա/լեզու փոխելիս՝ վերանկարվի
  const { b } = useLocalSearchParams<{ b: string }>();
  const [tab, setTab] = useState<'orders' | 'stock' | 'move' | 'debts'>('orders');
  const [whs, setWhs] = useState<Wh[]>([]);
  const [shopNames, setShopNames] = useState<Record<string, string>>({});
  const [orders, setOrders] = useState<IO[]>([]);
  const [stock, setStock] = useState<Stock[]>([]);
  const [debts, setDebts] = useState<DebtRow[]>([]);
  const [wh, setWh] = useState<string>('all');
  const [status, setStatus] = useState<'sent' | 'issued'>('sent');
  const [range, setRange] = useState<Range>(presetRange('week'));
  const [moveTo, setMoveTo] = useState<string | null>(null); // ↪️ որ պատվերն է բաց
  const [tr, setTr] = useState<{ from: string; to: string; qty: Record<string, string>; note: string }>({ from: '', to: '', qty: {}, note: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!b) return;
    const { since, until } = rangeBounds(range);
    const [s, io, st, db] = await Promise.all([
      supabase.from('shops').select('id, name, is_warehouse, archived_at, created_at').eq('business_id', b).order('created_at'),
      // սպասողները՝ ցանկացած օրվա, մնացածը՝ ընտրած օրերի
      supabase.from('internal_orders').select('*').eq('business_id', b).or(`and(created_at.gte.${since},created_at.lt.${until}),status.eq.sent`).order('created_at', { ascending: false }).limit(500),
      supabase.rpc('warehouses_stock', { p_business: b }),
      supabase.rpc('warehouses_debts', { p_business: b }),
    ]);
    setDebts(((db.data ?? []) as DebtRow[]).map((x) => ({ ...x, debt: Number(x.debt), paid: Number(x.paid), delivered: Number(x.delivered), used: Number(x.used), credit_limit: x.credit_limit == null ? null : Number(x.credit_limit) })));
    const all = (s.data ?? []) as { id: string; name: string; is_warehouse: boolean; archived_at: string | null }[];
    setWhs(all.filter((x) => x.is_warehouse && !x.archived_at));
    setShopNames(Object.fromEntries(all.map((x) => [x.id, x.name])));
    setOrders((io.data ?? []) as IO[]);
    setStock(((st.data ?? []) as Stock[]).filter((x) => Number(x.qty) !== 0).map((x) => ({ ...x, qty: Number(x.qty) })));
  }, [b, range]);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    const { error } = await p;
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: ok });
    if (!error) { setMoveTo(null); setTr({ ...tr, qty: {}, note: '' }); load(); }
  };

  const whName = (id: string) => whs.find((w) => w.id === id)?.name ?? '';
  const byWh = <T extends { warehouse_id: string }>(xs: T[]) => (wh === 'all' ? xs : xs.filter((x) => x.warehouse_id === wh));
  const shownOrders = byWh(orders).filter((o) => o.status === status);
  const shownStock = byWh(stock);
  const fromStock = stock.filter((x) => x.warehouse_id === tr.from && x.qty > 0);
  const chosen = fromStock.filter((x) => n(tr.qty[x.key] ?? '') > 0).map((x) => ({ key: x.key, product_id: x.product_id, name: x.name, unit: x.unit, qty: n(tr.qty[x.key]) }));
  const tooMuch = fromStock.some((x) => n(tr.qty[x.key] ?? '') > x.qty);
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;
  const whChips = [{ value: 'all', label: t('Բոլորը') }, ...whs.map((w) => ({ value: w.id, label: `📦 ${w.name}` }))];
  const print = (list: IO[]) => printInternalOrders(list.map((o) => ({ shop: shopNames[o.shop_id] ?? '', warehouse: whName(o.warehouse_id), created_at: o.created_at, items: o.items })));

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/business'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t('{a} պահեստ', { a: whs.length })}>{t('🗝 Բոլոր պահեստները')}</Title>
      </View>
      <View style={{ marginBottom: 8 }}>
        <Chips options={[{ value: 'orders', icon: '📦', label: t('Պատվերներ') }, { value: 'stock', icon: '📊', label: t('Մնացորդ') }, { value: 'move', icon: '🔁', label: t('Տեղափոխել') }, { value: 'debts', icon: '💳', label: t('Պարտքեր') }]}
          value={tab} onChange={(v) => { setTab(v); setMsg(null); }} />
      </View>
      <RefreshScroll onRefresh={load} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
        {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}
        {tab !== 'move' && whs.length > 1 ? <Chips options={whChips} value={wh} onChange={setWh} /> : null}

        {tab === 'orders' ? (
          <>
            <Chips options={[{ value: 'sent', label: t('⏳ Սպասող') }, { value: 'issued', label: t('✓ Տրված') }]} value={status} onChange={setStatus} />
            <PeriodPicker value={range} onChange={setRange} />
            {shownOrders.length ? <Button kind="dark" icon="🖨" label={t('Տպել ({a})՝ ամեն պատվերը առանձին էջ', { a: shownOrders.length })} onPress={() => print(shownOrders)} /> : <Text style={styles.muted}>{t('Պատվեր չկա')}</Text>}
            {shownOrders.map((o) => (
              <Card key={o.id} style={{ gap: 6 }}>
                <Text style={styles.strong}>📦 {whName(o.warehouse_id)} → 🏪 {shopNames[o.shop_id]}</Text>
                <Text style={styles.muted}>{formatTime(o.created_at)} · {t(statusName[o.status])} · {t('{n} ապրանք', { n: o.items.length })}</Text>
                <Text style={styles.body} numberOfLines={3}>{o.items.map((it) => `${it.name} ${it.issued ?? it.qty} ${t(it.unit ?? '')}`).join(' · ')}</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" icon="🖨" label={t("Տպել")} onPress={() => print([o])} style={{ flex: 1 }} />
                  {o.status === 'sent' && whs.length > 1 ? (
                    <Button kind={moveTo === o.id ? 'dark' : 'outline'} icon="↪️" label={t("Այլ պահեստ")} onPress={() => setMoveTo(moveTo === o.id ? null : o.id)} style={{ flex: 1 }} />
                  ) : null}
                </View>
                {moveTo === o.id ? (
                  <Chips options={whs.filter((w) => w.id !== o.warehouse_id).map((w) => ({ value: w.id, label: `→ ${w.name}` }))} value={null}
                    onChange={(to) => run(supabase.rpc('move_internal_order', { p_id: o.id, p_warehouse: to }), t('↪️ Փոխանցվեց «{a}»-ին', { a: whName(to) }))} />
                ) : null}
              </Card>
            ))}
          </>
        ) : null}

        {tab === 'stock' ? (
          <>
            {!shownStock.length ? <Text style={styles.muted}>{t('Պահեստները դատարկ են')}</Text> : null}
            {shownStock.map((x, i) => (
              <View key={`${x.warehouse_id}|${x.key}`} style={{ gap: 6 }}>
                {x.warehouse_id !== shownStock[i - 1]?.warehouse_id ? <Text style={[styles.strong, { paddingTop: 6 }]}>📦 {x.warehouse}</Text> : null}
                <View style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }]}>
                  <Text style={[styles.body, { flex: 1 }]}>{x.name}</Text>
                  <Text style={[styles.strong, { color: x.qty < 0 ? colors.warnText : colors.text }]}>{x.qty} {t(x.unit ?? '')}</Text>
                </View>
              </View>
            ))}
            {shownStock.length ? (
              <Button kind="outline" icon="⬇️" label="Excel" onPress={() => exportCsv(t('Պահեստների-մնացորդ'), [[t('Պահեստ'), t('Ապրանք'), t('Քանակ'), t('Միավոր')], ...shownStock.map((x) => [x.warehouse, x.name, x.qty, x.unit])])} />
            ) : null}
          </>
        ) : null}

        {tab === 'debts' ? (
          <>
            {!byWh(debts).length ? <Text style={styles.muted}>{t('Մատակարարներ չկան')}</Text> : (
              <Card style={{ alignItems: 'center', gap: 2 }}>
                <Text style={styles.muted}>{t('Ընդհանուր պարտք')}</Text>
                <Text style={{ fontSize: 24, fontWeight: '400', color: colors.brandText }}>{formatAmd(byWh(debts).reduce((a, x) => a + Math.max(0, x.debt), 0))}</Text>
              </Card>
            )}
            {byWh(debts).map((x, i, arr) => {
              const share = x.credit_limit ? x.used / x.credit_limit : x.credit_limit === 0 && x.used > 0 ? 2 : 0;
              const tone = share > 1 ? colors.warnText : share >= 0.8 ? colors.accent : colors.primary;
              return (
                <View key={`${x.warehouse_id}|${x.firm_id}`} style={{ gap: 6 }}>
                  {x.warehouse_id !== arr[i - 1]?.warehouse_id ? <Text style={[styles.strong, { paddingTop: 6 }]}>📦 {x.warehouse}</Text> : null}
                  <Card style={{ gap: 4 }}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Text style={[styles.strong, { flex: 1 }]}>{x.firm}</Text>
                      <Text style={{ fontWeight: '400', color: x.debt > 0 ? colors.brandText : colors.primaryText }}>{formatAmd(x.debt)}</Text>
                    </View>
                    <Text style={styles.muted}>{t('Առաքված՝ {a} · վճարված՝ {b}', { a: formatAmd(x.delivered), b: formatAmd(x.paid) })}</Text>
                    {x.credit_limit != null ? (
                      <Text style={{ fontSize: 13, color: tone, fontWeight: '400' }}>
                        {share > 1 ? '🔴' : share >= 0.8 ? '🟠' : '🟢'} {t('Սահմանաչափ՝ {a}', { a: formatAmd(x.credit_limit) })} · {x.credit_limit - x.used >= 0 ? t('մնացել է՝ {a}', { a: formatAmd(x.credit_limit - x.used) }) : t('գերազանցված՝ {a}', { a: formatAmd(x.used - x.credit_limit) })}{x.block ? t(' · 🔒 արգելում է') : ''}
                      </Text>
                    ) : null}
                  </Card>
                </View>
              );
            })}
            {byWh(debts).length ? (
              <Button kind="outline" icon="⬇️" label="Excel" onPress={() => exportCsv(t('Պահեստների-պարտքեր'), [[t('Պահեստ'), t('Մատակարար'), t('Առաքված'), t('Վճարված'), t('Պարտք'), t('Սահմանաչափ'), t('Օգտագործված')],
                ...byWh(debts).map((x) => [x.warehouse, x.firm, x.delivered, x.paid, x.debt, x.credit_limit, x.used])])} />
            ) : null}
          </>
        ) : null}

        {tab === 'move' ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.muted}>{t('Որտեղից')}</Text>
            <Chips options={whs.map((w) => ({ value: w.id, label: `📦 ${w.name}` }))} value={tr.from || null} onChange={(v) => setTr({ ...tr, from: v, to: tr.to === v ? '' : tr.to, qty: {} })} />
            <Text style={styles.muted}>{t('Ուր')}</Text>
            <Chips options={whs.filter((w) => w.id !== tr.from).map((w) => ({ value: w.id, label: `📦 ${w.name}` }))} value={tr.to || null} onChange={(v) => setTr({ ...tr, to: v })} />
            {tr.from && !fromStock.length ? <Text style={styles.muted}>{t('Այս պահեստում ապրանք չկա')}</Text> : null}
            {fromStock.map((x) => (
              <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]}>{x.name} <Text style={styles.muted}>{t('· կա {a} {b}', { a: x.qty, b: t(x.unit ?? '') })}</Text></Text>
                <TextInput accessibilityLabel={t('Քանակ՝ {a}', { a: x.name })} placeholder="0" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" value={tr.qty[x.key] ?? ''}
                  onChangeText={(v) => setTr({ ...tr, qty: { ...tr.qty, [x.key]: v } })} style={[input, { width: 70, textAlign: 'right' }]} />
              </View>
            ))}
            {tr.from ? <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Նշում")} placeholder={t("Նշում (ըստ ցանկության)")} value={tr.note} onChangeText={(v) => setTr({ ...tr, note: v })} style={input} /> : null}
            {tooMuch ? <Text style={{ color: colors.warnText }}>{t('Պահեստում այդքան չկա')}</Text> : null}
            <Button kind="dark" icon="🔁" label={t("Տեղափոխել")} disabled={!tr.from || !tr.to || !chosen.length || tooMuch}
              onPress={() => run(supabase.rpc('transfer_stock', { p_from: tr.from, p_to: tr.to, p_items: chosen, p_note: tr.note.trim() || null }), t('🔁 Տեղափոխվեց «{a}»', { a: whName(tr.to) }))} />
          </Card>
        ) : null}
      </RefreshScroll>
    </Screen>
  );
}
