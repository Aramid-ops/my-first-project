// 📦 Մեր պահեստը (SPEC §49). կետը պատվիրում է իր բիզնեսի պահեստից և վերադարձնում պահեստ։
// Բացվում է «Բոլոր մատակարարները» էջից՝ ինչպես մյուս մատակարարները (պատվերը՝ մեկ տեղից)։
// Ներքին պատվերը վաճառք չէ՝ պարտք չի ստեղծում (SPEC §46)։ Մի քանի պահեստ (§81). ապրանքները՝ ըստ պահեստի,
// պատվերը բաժանվում է պահեստներով, վերադարձը գնում է այնտեղ, որտեղից եկել է (կարելի է փոխել)
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { ExcelImport } from '@/components/excel-import';
import { xnum, type Col, type XRow } from '@/lib/excel';
import { useStore } from '@/lib/store';
import { whCatsLabel } from '@/lib/warehouse';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Screen, styles, Title } from '@/lib/ui';

type Stock = { warehouse_id: string; warehouse: string; key: string; product_id: string | null; name: string; unit: string | null; qty: number };
const IO_COLS: Col[] = [
  { key: 'name', label: 'Ապրանք', alias: ['անվանում', 'name'], required: true },
  { key: 'unit', label: 'Միավոր', alias: ['unit'] },
  { key: 'qty', label: 'Քանակ', alias: ['qty'], num: true, fill: true },
  { key: 'wh', label: 'Պահեստ', alias: ['warehouse'] },
];
/** id՝ տողի եզակի բանալին (պահեստ + ապրանք) */
type Item = { id: string; key: string; product_id: string | null; name: string; unit: string | null; qty: number; warehouse_id?: string; warehouse?: string };
type IO = { id: string; status: string; warehouse_id: string; items: { key: string }[]; created_at: string };
type Wh = { id: string; name: string; categories: string[] };

const n = (v: string) => Number(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
const keyOf = (productId: string | null, name: string) => productId ?? name.toLowerCase().trim();

export default function OurWarehouse() {
  const { session, shops } = useStore();
  const shopId = session?.kind === 'shop' ? session.shopId : undefined;
  const shop = shops.find((s) => s.id === shopId);
  const [tab, setTab] = useState<'order' | 'return'>('order');
  const [stock, setStock] = useState<Stock[] | null>(null);
  const [mine, setMine] = useState<Item[]>([]);
  const [waiting, setWaiting] = useState<IO[]>([]);
  const [whs, setWhs] = useState<Wh[]>([]);
  // վերադարձի պահեստը. null՝ ավտոմատ (որտեղից եկել է)
  const [retWh, setRetWh] = useState<string | null>(null);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!shopId) return;
    const [ws, m, io, wl] = await Promise.all([
      supabase.rpc('warehouse_stock_for', { p_shop: shopId }),
      // վերադարձի համար՝ այն ապրանքները, որ կետն արդեն ունեցել է
      supabase.from('place_moves').select('product_id, name, unit').eq('place_id', shopId).gt('qty', 0).order('created_at', { ascending: false }).limit(500),
      supabase.from('internal_orders').select('id, status, warehouse_id, items, created_at').eq('shop_id', shopId).eq('status', 'sent').order('created_at', { ascending: false }),
      supabase.rpc('business_warehouses', { p_shop: shopId }),
    ]);
    setWhs((wl.data ?? []) as Wh[]);
    setStock((ws.data ?? []) as Stock[]);
    const seen = new Map<string, Item>();
    for (const x of (m.data ?? []) as { product_id: string | null; name: string; unit: string | null }[]) {
      const key = keyOf(x.product_id, x.name);
      if (!seen.has(key)) seen.set(key, { id: key, key, product_id: x.product_id, name: x.name, unit: x.unit, qty: 0 });
    }
    setMine([...seen.values()]);
    setWaiting((io.data ?? []) as IO[]);
  }, [shopId]);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);

  const list: Item[] = useMemo(() => (tab === 'order' ? (stock ?? []).map((s) => ({ ...s, id: `${s.warehouse_id}|${s.key}`, qty: Number(s.qty) })).sort((a, b) => a.warehouse.localeCompare(b.warehouse, 'hy') || a.warehouse_id.localeCompare(b.warehouse_id) || a.name.localeCompare(b.name, 'hy')) : mine), [tab, stock, mine]);
  if (!shopId || shop?.isWarehouse) return <Redirect href="/shop/suppliers" />;

  const chosen = list.filter((x) => n(pick[x.id] ?? '') > 0).map((x) => ({ warehouse_id: x.warehouse_id, key: x.key, product_id: x.product_id, name: x.name, unit: x.unit, qty: n(pick[x.id]) }));
  const tooMuch = tab === 'order' && list.some((x) => n(pick[x.id] ?? '') > x.qty);
  // Excel տող → ցանկի տող (անունով, պահեստ նշված լինելու դեպքում՝ նաև պահեստով)
  const find = (r: XRow) => {
    const same = list.filter((x) => x.name.toLowerCase() === r.name.toLowerCase());
    const wh = r.wh?.trim().toLowerCase();
    return wh ? same.find((x) => x.warehouse?.toLowerCase() === wh) : same[0];
  };
  const send = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = tab === 'order'
      ? await supabase.rpc('place_internal_order', { p_shop: shopId, p_items: chosen })
      : await supabase.rpc('send_return', { p_shop: shopId, p_items: chosen, p_note: note.trim() || null, p_warehouse: retWh });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: tab === 'order' ? (new Set(chosen.map((c) => c.warehouse_id)).size > 1 ? t('Ուղարկված է ✓ Ամեն պահեստ կտեսնի իր մասը') : t('Ուղարկված է պահեստին ✓')) : t('Վերադարձն ուղարկված է ✓ Պահեստը կընդունի') });
    setPick({});
    setNote('');
    load();
  };
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/shop/suppliers'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={`${whs.length > 1 ? t('{n} պահեստ', { n: whs.length }) : (whs[0]?.name ?? t('Պահեստ'))} · ${t('ներքին, պարտք չի ստեղծում')}`}>{t('📦 Մեր պահեստը')}</Title>
      </View>
      <View style={{ marginBottom: 8 }}>
        <Chips options={[{ value: 'order', label: t('🛒 Պատվիրել') }, { value: 'return', label: t('↩️ Վերադարձ') }]} value={tab} onChange={(v) => { setTab(v); setPick({}); setMsg(null); }} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
        {waiting.map((o) => (
          <Text key={o.id} style={styles.muted}>{t('⏳ Պատվեր ({n} ապրանք)՝ սպասում է {w}', { n: o.items.length, w: whs.length > 1 ? `«${whs.find((w) => w.id === o.warehouse_id)?.name ?? t('պահեստ')}»-ին` : t('պահեստին') })}</Text>
        ))}
        {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}
        {stock === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
        {stock !== null && !list.length ? (
          <Text style={styles.muted}>{tab === 'order' ? t('Պահեստում հիմա ոչինչ չկա։') : t('Դեռ ապրանք չեք ստացել. վերադարձնելու բան չկա։')}</Text>
        ) : null}
        {list.length ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.strong}>{tab === 'order' ? t('Պահեստում կա') : t('Ի՞նչ եք վերադարձնում')}</Text>
            <ExcelImport key={tab} name={tab === 'order' ? t('Պատվեր-պահեստից') : t('Վերադարձ')} cols={IO_COLS} hint={t("Շատ ապրանք՝ Excel-ով. ներբեռնեք ցանկը, գրեք քանակները, բեռնեք և ստուգեք ներքևում")}
              template={list.map((x) => [x.name, x.unit, '', x.warehouse ?? ''])}
              check={(r) => (find(r) ? null : `«${r.name}»${r.wh ? ` (${r.wh})` : ''}${t('՝ ցանկում չկա')}`)}
              onImport={async (rows) => {
                const next = { ...pick };
                for (const r of rows) next[find(r)!.id] = String(xnum(r.qty));
                setPick(next);
                return null;
              }} />
            {tab === 'return' && whs.length > 1 ? (
              <View style={{ gap: 4 }}>
                <Text style={styles.muted}>{t('Ո՞ր պահեստ')}</Text>
                <Chips options={[{ value: '', label: t('🔁 Որտեղից եկել է') }, ...whs.map((w) => ({ value: w.id, label: `📦 ${w.name}` }))]} value={retWh ?? ''} onChange={(v) => setRetWh(v || null)} />
              </View>
            ) : null}
            {list.map((x, i) => (
              <View key={x.id} style={{ gap: 6 }}>
              {tab === 'order' && whs.length > 1 && x.warehouse_id !== list[i - 1]?.warehouse_id ? (
                <Text style={[styles.strong, { paddingTop: 6 }]}>📦 {x.warehouse} <Text style={styles.muted}>{whCatsLabel(whs.find((w) => w.id === x.warehouse_id)?.categories)}</Text></Text>
              ) : null}
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]}>
                  {x.name}
                  {tab === 'order' ? <Text style={styles.muted}>{t(' · կա {n} {unit}', { n: x.qty, unit: t(x.unit ?? '') })}</Text> : x.unit ? <Text style={styles.muted}> · {t(x.unit ?? '')}</Text> : null}
                </Text>
                <TextInput accessibilityLabel={t('Քանակ՝ {name}', { name: x.name })} placeholder="0" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" value={pick[x.id] ?? ''}
                  onChangeText={(v) => setPick({ ...pick, [x.id]: v })} style={[input, { width: 70, textAlign: 'right' }]} />
              </View>
              </View>
            ))}
            {tab === 'return' ? <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Պատճառ")} placeholder={t("Պատճառ (ըստ ցանկության)")} value={note} onChangeText={setNote} style={input} /> : null}
            {tooMuch ? <Text style={{ color: colors.warnText }}>{t('Պահեստում այդքան չկա')}</Text> : null}
            <Button kind="dark" label={busy ? t('Ուղարկվում է…') : tab === 'order' ? t('📦 Ուղարկել պահեստին') : t('↩️ Ուղարկել վերադարձը')} disabled={busy || !chosen.length || tooMuch} onPress={send} />
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
