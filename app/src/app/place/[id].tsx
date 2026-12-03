// Խանութի կամ պահեստի շարժ (SPEC §46). մուտք / ելք / վերադարձ / թափոն / դուրս գրում՝ ըստ ամսաթվի,
// պահեստի մնացորդ, ներքին պատվեր, թափոնի գծապատկեր, գույքագրումներ, Excel
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { exportCsv } from '@/lib/export';
import { formatAmd, formatTime } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Screen, styles, Title } from '@/lib/ui';

type Move = { id: number; product_id: string | null; name: string; unit: string | null; qty: number; kind: string; price: number | null; status: string; note: string | null; created_at: string; order_id: string | null };
type Bal = { key: string; product_id: string | null; name: string; unit: string | null; qty: number; price?: number | null };
type IO = { id: string; shop_id: string; warehouse_id: string; status: string; items: { key: string; name: string; unit: string; qty: number; issued?: number }[]; created_at: string };
type Count = { id: string; status: string; created_at: string; closed_at: string | null; lines: unknown[] };

const kindLabel: Record<string, { t: string; c: string }> = {
  in: { t: '⬇️ Մուտք (մատակարար)', c: '#1C8A5C' },
  manual_in: { t: '⬇️ Մուտք (դրսից)', c: '#1C8A5C' },
  internal_in: { t: '⬇️ Մուտք պահեստից', c: '#1C8A5C' },
  return_in: { t: '↩️ Վերադարձ խանութից', c: '#0EA5E9' },
  out: { t: '⬆️ Ելք խանութին', c: '#8B5CF6' },
  return_out: { t: '↩️ Վերադարձ պահեստ', c: '#0EA5E9' },
  waste: { t: '🗑 Թափոն', c: '#F59E0B' },
  writeoff: { t: '🗑 Դուրս գրում', c: '#F59E0B' },
};
const n = (v: string) => Number(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
const day = (iso: string) => iso.slice(0, 10);

export default function PlacePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { shops } = useStore();
  const place = shops.find((s) => s.id === id);
  const wh = !!place?.isWarehouse;
  const [tab, setTab] = useState<'moves' | 'balance' | 'waste' | 'counts'>('moves');
  const [period, setPeriod] = useState<'7' | '30' | '90'>('30');
  const [moves, setMoves] = useState<Move[]>([]);
  const [bal, setBal] = useState<Bal[]>([]);
  const [whStock, setWhStock] = useState<Bal[]>([]);
  const [ios, setIos] = useState<IO[]>([]);
  const [counts, setCounts] = useState<Count[]>([]);
  const [waste, setWaste] = useState<{ day: string; qty: number; amount: number }[]>([]);
  const [form, setForm] = useState<null | 'manual_in' | 'waste' | 'return' | 'order'>(null);
  const [f, setF] = useState({ name: '', unit: 'հատ', qty: '', price: '', note: '' });
  const [pick, setPick] = useState<Record<string, string>>({});
  const [issue, setIssue] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    const since = new Date(Date.now() - 90 * 86400000).toISOString();
    const [m, b, io, c, w, ws] = await Promise.all([
      supabase.from('place_moves').select('*').eq('place_id', id).gte('created_at', since).order('created_at', { ascending: false }).limit(1000),
      supabase.rpc('place_balance', { p_place: id }),
      supabase.from('internal_orders').select('*').or(`shop_id.eq.${id},warehouse_id.eq.${id}`).order('created_at', { ascending: false }).limit(30),
      supabase.from('stock_counts').select('id, status, created_at, closed_at, lines').eq('place_id', id).order('created_at', { ascending: false }).limit(30),
      supabase.rpc('waste_by_day', { p_place: id, p_days: 30 }),
      supabase.rpc('warehouse_stock_for', { p_shop: id }),
    ]);
    setMoves((m.data ?? []) as Move[]);
    setBal(((b.data ?? []) as Bal[]).filter((x) => Number(x.qty) !== 0));
    setIos((io.data ?? []) as IO[]);
    setCounts((c.data ?? []) as Count[]);
    setWaste(((w.data ?? []) as { day: string; qty: number; amount: number }[]).map((x) => ({ ...x, qty: Number(x.qty), amount: Number(x.amount) })));
    setWhStock((ws.data ?? []) as Bal[]);
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);

  // Արագ ընտրություն՝ արդեն եղած ապրանքներից
  const known = useMemo(() => {
    const m = new Map<string, { name: string; unit: string | null; product_id: string | null }>();
    for (const x of moves) if (!m.has(x.name)) m.set(x.name, { name: x.name, unit: x.unit, product_id: x.product_id });
    return [...m.values()];
  }, [moves]);

  const run = async (p: PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    const { error } = await p;
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: ok });
    if (!error) { setForm(null); setF({ name: '', unit: 'հատ', qty: '', price: '', note: '' }); setPick({}); load(); }
  };
  if (!place) return <Screen><Text style={styles.muted}>Բեռնվում է…</Text></Screen>;

  const shown = moves.filter((m) => Date.now() - new Date(m.created_at).getTime() <= Number(period) * 86400000);
  const byDay = shown.reduce<Record<string, Move[]>>((acc, m) => ((acc[day(m.created_at)] ??= []).push(m), acc), {});
  const pendingReturns = moves.filter((m) => m.kind === 'return_in' && m.status === 'pending');
  const sentIO = ios.filter((o) => o.status === 'sent');
  const maxWaste = Math.max(1, ...waste.map((w) => w.amount || w.qty));
  const known1 = known.find((k) => k.name === f.name);
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;

  const csv = () => exportCsv(`${place.name}-${new Date().toISOString().slice(0, 10)}`, [
    ['Ամսաթիվ', 'Տեսակ', 'Ապրանք', 'Քանակ', 'Միավոր', 'Գին', 'Գումար', 'Նշում'],
    ...shown.map((m) => [m.created_at.slice(0, 16).replace('T', ' '), kindLabel[m.kind]?.t.replace(/^\S+ /, '') ?? m.kind, m.name, m.qty, m.unit, m.price, m.price != null ? Math.round(m.qty * m.price) : '', m.note]),
  ]);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/business'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={`${place.code ?? ''}${wh ? ' · պահեստ' : ' · մուտքեր և թափոն'}`}>{wh ? '📦' : '🏪'} {place.name}</Title>
      </View>
      <View style={{ marginBottom: 8 }}>
        <Chips
          options={[
            { value: 'moves', label: '📒 Շարժ' },
            ...(wh ? [{ value: 'balance' as const, label: '📦 Մնացորդ' }] : [{ value: 'waste' as const, label: '📊 Թափոն' }]),
            { value: 'counts', label: '📋 Գույքագրում', hint: counts.some((c) => c.status === 'saved') ? '!' : undefined },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
        {msg ? <Text style={{ color: msg.ok ? colors.primary : colors.warnText }}>{msg.text}</Text> : null}

        {/* Սպասող գործեր (պահեստ). ներքին պատվերներ և վերադարձներ */}
        {wh && sentIO.map((o) => (
          <Card key={o.id} style={{ gap: 8, borderColor: '#8B5CF6' }}>
            <Text style={styles.strong}>📦 Ներքին պատվեր՝ {shops.find((s) => s.id === o.shop_id)?.name} · {formatTime(o.created_at)}</Text>
            {o.items.map((it) => (
              <View key={it.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]}>{it.name} · {it.qty} {it.unit}</Text>
                <TextInput accessibilityLabel={`Տալ՝ ${it.name}`} keyboardType="decimal-pad" value={issue[`${o.id}:${it.key}`] ?? String(it.qty)}
                  onChangeText={(v) => setIssue({ ...issue, [`${o.id}:${it.key}`]: v })} style={[input, { width: 70, textAlign: 'right' }]} />
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="outline" label="Չեղարկել" onPress={() => run(supabase.rpc('cancel_internal_order', { p_id: o.id }), 'Չեղարկված է')} style={{ flex: 1 }} />
              <Button label="✓ Տվեցի" style={{ flex: 1 }}
                onPress={() => run(supabase.rpc('issue_internal_order', { p_id: o.id, p_qty: Object.fromEntries(o.items.map((it) => [it.key, n(issue[`${o.id}:${it.key}`] ?? String(it.qty))])) }), 'Տրված է ✓')} />
            </View>
          </Card>
        ))}
        {wh && pendingReturns.map((m) => (
          <Card key={m.id} style={{ gap: 8, borderColor: '#0EA5E9' }}>
            <Text style={styles.strong}>↩️ Վերադարձ՝ {m.note} · {formatTime(m.created_at)}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.body, { flex: 1 }]}>{m.name} · {m.qty} {m.unit}</Text>
              <TextInput accessibilityLabel={`Ընդունել՝ ${m.name}`} keyboardType="decimal-pad" value={issue[`r${m.id}`] ?? String(m.qty)}
                onChangeText={(v) => setIssue({ ...issue, [`r${m.id}`]: v })} style={[input, { width: 70, textAlign: 'right' }]} />
              <Button label="✓ Ընդունել" onPress={() => run(supabase.rpc('accept_return', { p_move: m.id, p_qty: n(issue[`r${m.id}`] ?? String(m.qty)) }), 'Ընդունված է ✓')} />
            </View>
          </Card>
        ))}
        {!wh && ios.filter((o) => o.status === 'sent').map((o) => (
          <Text key={o.id} style={styles.muted}>⏳ Պատվեր պահեստից ({o.items.length} ապրանք)՝ սպասում է պահեստին</Text>
        ))}

        {tab === 'moves' ? (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button kind={form === 'manual_in' ? 'dark' : 'outline'} label="➕ Մուտք դրսից" onPress={() => setForm(form === 'manual_in' ? null : 'manual_in')} style={{ flexGrow: 1 }} />
              <Button kind={form === 'waste' ? 'dark' : 'outline'} label={wh ? '🗑 Դուրս գրել' : '🗑 Թափոն'} onPress={() => setForm(form === 'waste' ? null : 'waste')} style={{ flexGrow: 1 }} />
              {!wh && place.businessId && whStock.length ? (
                <>
                  <Button kind={form === 'order' ? 'dark' : 'outline'} label="📦 Պատվիրել պահեստից" onPress={() => { setForm(form === 'order' ? null : 'order'); setPick({}); }} style={{ flexGrow: 1 }} />
                  <Button kind={form === 'return' ? 'dark' : 'outline'} label="↩️ Վերադարձ պահեստ" onPress={() => { setForm(form === 'return' ? null : 'return'); setPick({}); }} style={{ flexGrow: 1 }} />
                </>
              ) : null}
            </View>

            {form === 'manual_in' || form === 'waste' ? (
              <Card style={{ gap: 8 }}>
                <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Ապրանք" placeholder="Ապրանք" value={f.name} onChangeText={(v) => setF({ ...f, name: v })} style={input} />
                {f.name && !known1 ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {known.filter((k) => k.name.toLowerCase().includes(f.name.toLowerCase())).slice(0, 6).map((k) => (
                      <Pressable key={k.name} accessibilityRole="button" onPress={() => setF({ ...f, name: k.name, unit: k.unit ?? f.unit })}
                        style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: colors.borderStrong }}>
                        <Text style={{ color: colors.text }}>{k.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Քանակ" placeholder="Քանակ" keyboardType="decimal-pad" value={f.qty} onChangeText={(v) => setF({ ...f, qty: v })} style={[input, { flex: 1 }]} />
                  <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Միավոր" placeholder="կգ / հատ" value={f.unit} onChangeText={(v) => setF({ ...f, unit: v })} style={[input, { width: 90 }]} />
                  {form === 'manual_in' ? <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Գին" placeholder="Գին ֏" keyboardType="decimal-pad" value={f.price} onChangeText={(v) => setF({ ...f, price: v })} style={[input, { width: 90 }]} /> : null}
                </View>
                <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Պատճառ" placeholder={form === 'waste' ? 'Պատճառ (փչացած, ժամկետանց…)' : 'Որտեղից (ըստ ցանկության)'} value={f.note} onChangeText={(v) => setF({ ...f, note: v })} style={input} />
                <Button kind="dark" label={form === 'waste' ? 'Դուրս գրել' : '✓ Մուտք'} disabled={!f.name.trim() || !n(f.qty) || (form === 'waste' && !f.note.trim())}
                  onPress={() => run(supabase.rpc('add_place_move', { p_place: id, p_kind: form === 'waste' ? (wh ? 'writeoff' : 'waste') : 'manual_in', p_product: known1?.product_id ?? null,
                    p_name: f.name, p_unit: f.unit, p_qty: n(f.qty), p_note: f.note || null, p_price: f.price ? n(f.price) : null }), 'Գրանցված է ✓')} />
              </Card>
            ) : null}

            {form === 'order' || form === 'return' ? (
              <Card style={{ gap: 8 }}>
                <Text style={styles.strong}>{form === 'order' ? `Պահեստում կա (${whStock[0]?.name ?? ''})` : 'Ի՞նչ եք վերադարձնում'}</Text>
                {(form === 'order' ? whStock : known.map((k) => ({ key: k.product_id ?? k.name.toLowerCase().trim(), product_id: k.product_id, name: k.name, unit: k.unit, qty: 0 }))).map((x) => (
                  <View key={x.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[styles.body, { flex: 1 }]}>{x.name}{form === 'order' ? <Text style={styles.muted}> · կա {Number(x.qty)} {x.unit}</Text> : null}</Text>
                    <TextInput accessibilityLabel={`Քանակ՝ ${x.name}`} placeholder="0" placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" value={pick[x.key] ?? ''}
                      onChangeText={(v) => setPick({ ...pick, [x.key]: v })} style={[input, { width: 70, textAlign: 'right' }]} />
                  </View>
                ))}
                {form === 'return' ? <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Պատճառ" placeholder="Պատճառ (ըստ ցանկության)" value={f.note} onChangeText={(v) => setF({ ...f, note: v })} style={input} /> : null}
                <Button kind="dark" label={form === 'order' ? '📦 Ուղարկել պահեստին' : '↩️ Ուղարկել վերադարձը'} disabled={!Object.values(pick).some((v) => n(v) > 0)}
                  onPress={() => {
                    const src = form === 'order' ? whStock : known.map((k) => ({ key: k.product_id ?? k.name.toLowerCase().trim(), product_id: k.product_id, name: k.name, unit: k.unit, qty: 0 }));
                    const items = src.filter((x) => n(pick[x.key] ?? '') > 0).map((x) => ({ key: x.key, product_id: x.product_id, name: x.name, unit: x.unit, qty: n(pick[x.key]) }));
                    return form === 'order'
                      ? run(supabase.rpc('place_internal_order', { p_shop: id, p_items: items }), 'Ուղարկված է պահեստին ✓')
                      : run(supabase.rpc('send_return', { p_shop: id, p_items: items, p_note: f.note || null }), 'Վերադարձն ուղարկված է ✓');
                  }} />
              </Card>
            ) : null}

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Chips options={[{ value: '7', label: '7 օր' }, { value: '30', label: 'Ամիս' }, { value: '90', label: '3 ամիս' }]} value={period} onChange={setPeriod} />
              </View>
              <Pressable accessibilityRole="button" onPress={csv} hitSlop={8}><Text style={{ color: colors.primary, fontWeight: '700' }}>⬇️ Excel</Text></Pressable>
            </View>
            {!shown.length ? <Text style={styles.muted}>Գրառում չկա։ Մատակարարներից ստացածը այստեղ կհայտնվի ինքնաբերաբար։</Text> : null}
            {Object.entries(byDay).map(([d, ms]) => (
              <View key={d} style={{ gap: 6 }}>
                <Text style={[styles.strong, { color: colors.textMuted, fontSize: 14 }]}>{d.split('-').reverse().join('.')}</Text>
                {ms.map((m) => (
                  <View key={m.id} style={[styles.card, { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 10, borderLeftWidth: 4, borderLeftColor: kindLabel[m.kind]?.c ?? colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.body}>{m.name}</Text>
                      <Text style={styles.muted}>{kindLabel[m.kind]?.t ?? m.kind}{m.status === 'pending' ? ' · ⏳ չի ընդունվել' : ''}{m.note ? ` · ${m.note}` : ''}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.strong, { color: m.qty > 0 ? colors.primary : colors.text }]}>{m.qty > 0 ? '+' : ''}{Number(m.qty)} {m.unit ?? ''}</Text>
                      {m.price != null ? <Text style={styles.muted}>{formatAmd(Math.abs(m.qty * m.price))}</Text> : null}
                    </View>
                  </View>
                ))}
              </View>
            ))}
          </>
        ) : null}

        {tab === 'balance' ? (
          <>
            {!bal.length ? <Text style={styles.muted}>Պահեստը դատարկ է։ Սկսեք «➕ Մուտք դրսից»-ով կամ գույքագրումով։</Text> : null}
            {bal.map((b) => (
              <View key={b.key} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }]}>
                <Text style={[styles.body, { flex: 1 }]}>{b.name}</Text>
                <Text style={[styles.strong, { color: Number(b.qty) < 0 ? colors.warnText : colors.text }]}>{Number(b.qty)} {b.unit ?? ''}</Text>
              </View>
            ))}
            {bal.length ? <Button kind="outline" label="⬇️ Excel" onPress={() => exportCsv(`${place.name}-մնացորդ`, [['Ապրանք', 'Քանակ', 'Միավոր'], ...bal.map((b) => [b.name, b.qty, b.unit])])} /> : null}
          </>
        ) : null}

        {tab === 'waste' ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.strong}>📊 Թափոն՝ վերջին 30 օր{waste.length ? ` · ${formatAmd(waste.reduce((s, w) => s + w.amount, 0))}` : ''}</Text>
            {!waste.length ? <Text style={styles.muted}>Թափոն չկա 👍</Text> : null}
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 120 }}>
              {waste.map((w) => (
                <View key={w.day} accessibilityLabel={`${w.day}՝ ${formatAmd(w.amount)}`} style={{ flex: 1, height: `${Math.max(4, (100 * (w.amount || w.qty)) / maxWaste)}%`, backgroundColor: colors.accent, borderTopLeftRadius: 3, borderTopRightRadius: 3 }} />
              ))}
            </View>
            {waste.length ? <Text style={styles.muted}>{waste[0].day.split('-').reverse().join('.')} — {waste[waste.length - 1].day.split('-').reverse().join('.')}</Text> : null}
            {waste.slice().reverse().slice(0, 7).map((w) => (
              <Text key={w.day} style={styles.body}>{w.day.split('-').reverse().join('.')} · {w.qty} · {formatAmd(w.amount)}</Text>
            ))}
          </Card>
        ) : null}

        {tab === 'counts' ? (
          <>
            <Button kind="dark" label="📋 Նոր գույքագրում" onPress={() => router.push(`/place/count?place=${id}`)} />
            <Text style={styles.muted}>Գրեք միայն փաստացի մնացորդը։ Ծրագիրը կհաշվի սպասվողը և տարբերությունը (+/−) քանակով և գումարով։</Text>
            {counts.map((c) => (
              <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push(`/place/count?place=${id}&id=${c.id}`)} style={[styles.card, { gap: 4 }]}>
                <Text style={styles.strong}>{formatTime(c.created_at)} · {c.lines.length} ապրանք</Text>
                <Text style={{ color: c.status === 'closed' ? colors.primary : colors.warnText }}>{c.status === 'closed' ? `✓ Փակված ${c.closed_at ? formatTime(c.closed_at) : ''}` : '⏳ Սպասում է հաշվետարին'}</Text>
              </Pressable>
            ))}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
