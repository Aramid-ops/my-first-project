// 📦 Մեր պահեստը (SPEC §49). խանութը պատվիրում է իր բիզնեսի պահեստից և վերադարձնում պահեստ։
// Բացվում է «Բոլոր մատակարարները» էջից՝ ինչպես մյուս մատակարարները (պատվերը՝ մեկ տեղից)։
// Ներքին պատվերը վաճառք չէ՝ պարտք չի ստեղծում (SPEC §46)։
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { ExcelImport } from '@/components/excel-import';
import { xnum, type Col } from '@/lib/excel';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Screen, styles, Title } from '@/lib/ui';

type Stock = { warehouse_id: string; warehouse: string; key: string; product_id: string | null; name: string; unit: string | null; qty: number };
const IO_COLS: Col[] = [
  { key: 'name', label: 'Ապրանք', alias: ['անվանում', 'name'], required: true },
  { key: 'unit', label: 'Միավոր', alias: ['unit'] },
  { key: 'qty', label: 'Քանակ', alias: ['qty'], num: true, fill: true },
];
type Item = { key: string; product_id: string | null; name: string; unit: string | null; qty: number };
type IO = { id: string; status: string; items: { key: string }[]; created_at: string };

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
  const [pick, setPick] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!shopId) return;
    const [ws, m, io] = await Promise.all([
      supabase.rpc('warehouse_stock_for', { p_shop: shopId }),
      // վերադարձի համար՝ այն ապրանքները, որ խանութն արդեն ունեցել է
      supabase.from('place_moves').select('product_id, name, unit').eq('place_id', shopId).gt('qty', 0).order('created_at', { ascending: false }).limit(500),
      supabase.from('internal_orders').select('id, status, items, created_at').eq('shop_id', shopId).eq('status', 'sent').order('created_at', { ascending: false }),
    ]);
    setStock((ws.data ?? []) as Stock[]);
    const seen = new Map<string, Item>();
    for (const x of (m.data ?? []) as { product_id: string | null; name: string; unit: string | null }[]) {
      const key = keyOf(x.product_id, x.name);
      if (!seen.has(key)) seen.set(key, { key, product_id: x.product_id, name: x.name, unit: x.unit, qty: 0 });
    }
    setMine([...seen.values()]);
    setWaiting((io.data ?? []) as IO[]);
  }, [shopId]);
  useEffect(() => {
    load();
  }, [load]);

  const list: Item[] = useMemo(() => (tab === 'order' ? (stock ?? []).map((s) => ({ ...s, qty: Number(s.qty) })) : mine), [tab, stock, mine]);
  if (!shopId || shop?.isWarehouse) return <Redirect href="/shop/suppliers" />;

  const chosen = list.filter((x) => n(pick[x.key] ?? '') > 0).map((x) => ({ key: x.key, product_id: x.product_id, name: x.name, unit: x.unit, qty: n(pick[x.key]) }));
  const tooMuch = tab === 'order' && chosen.some((c) => c.qty > (list.find((x) => x.key === c.key)?.qty ?? 0));
  const send = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = tab === 'order'
      ? await supabase.rpc('place_internal_order', { p_shop: shopId, p_items: chosen })
      : await supabase.rpc('send_return', { p_shop: shopId, p_items: chosen, p_note: note.trim() || null });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: tab === 'order' ? 'Ուղարկված է պահեստին ✓' : 'Վերադարձն ուղարկված է ✓ Պահեստը կընդունի' });
    setPick({});
    setNote('');
    load();
  };
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/shop/suppliers'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={`${stock?.[0]?.warehouse ?? 'Պահեստ'} · ներքին, պարտք չի ստեղծում`}>📦 Մեր պահեստը</Title>
      </View>
      <View style={{ marginBottom: 8 }}>
        <Chips options={[{ value: 'order', label: '🛒 Պատվիրել' }, { value: 'return', label: '↩️ Վերադարձ' }]} value={tab} onChange={(v) => { setTab(v); setPick({}); setMsg(null); }} />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
        {waiting.map((o) => (
          <Text key={o.id} style={styles.muted}>⏳ Պատվեր ({o.items.length} ապրանք)՝ սպասում է պահեստին</Text>
        ))}
        {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}
        {stock === null ? <Text style={styles.muted}>Բեռնվում է…</Text> : null}
        {stock !== null && !list.length ? (
          <Text style={styles.muted}>{tab === 'order' ? 'Պահեստում հիմա ոչինչ չկա։' : 'Դեռ ապրանք չեք ստացել. վերադարձնելու բան չկա։'}</Text>
        ) : null}
        {list.length ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.strong}>{tab === 'order' ? 'Պահեստում կա' : 'Ի՞նչ եք վերադարձնում'}</Text>
            <ExcelImport key={tab} name={tab === 'order' ? 'Պատվեր-պահեստից' : 'Վերադարձ'} cols={IO_COLS} hint="Շատ ապրանք՝ Excel-ով. ներբեռնեք ցանկը, գրեք քանակները, բեռնեք և ստուգեք ներքևում"
              template={list.map((x) => [x.name, x.unit, ''])}
              check={(r) => (list.some((x) => x.name.toLowerCase() === r.name.toLowerCase()) ? null : `«${r.name}»՝ ցանկում չկա`)}
              onImport={async (rows) => {
                const next = { ...pick };
                for (const r of rows) next[list.find((x) => x.name.toLowerCase() === r.name.toLowerCase())!.key] = String(xnum(r.qty));
                setPick(next);
                return null;
              }} />
            {list.map((x) => (
              <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]}>
                  {x.name}
                  {tab === 'order' ? <Text style={styles.muted}> · կա {x.qty} {x.unit ?? ''}</Text> : x.unit ? <Text style={styles.muted}> · {x.unit}</Text> : null}
                </Text>
                <TextInput accessibilityLabel={`Քանակ՝ ${x.name}`} placeholder="0" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" value={pick[x.key] ?? ''}
                  onChangeText={(v) => setPick({ ...pick, [x.key]: v })} style={[input, { width: 70, textAlign: 'right' }]} />
              </View>
            ))}
            {tab === 'return' ? <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Պատճառ" placeholder="Պատճառ (ըստ ցանկության)" value={note} onChangeText={setNote} style={input} /> : null}
            {tooMuch ? <Text style={{ color: colors.warnText }}>Պահեստում այդքան չկա</Text> : null}
            <Button kind="dark" label={busy ? 'Ուղարկվում է…' : tab === 'order' ? '📦 Ուղարկել պահեստին' : '↩️ Ուղարկել վերադարձը'} disabled={busy || !chosen.length || tooMuch} onPress={send} />
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
