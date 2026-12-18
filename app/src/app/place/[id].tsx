// Կետի կամ պահեստի շարժ (SPEC §46). մուտք / ելք / վերադարձ / թափոն / դուրս գրում՝ ըստ ամսաթվի,
// պահեստի մնացորդ, ներքին պատվերի տրում, թափոնի գծապատկեր, գույքագրումներ, Excel.
// Կետը պահեստից պատվիրում / վերադարձնում է «📦 Մեր պահեստը» էջից (SPEC §49)
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { AppIcon } from '@/components/app-icon';
import { ExcelImport } from '@/components/excel-import';
import { PeriodPicker, presetRange, rangeBounds, type Range } from '@/components/period-picker';
import { PLACE_KEY } from '@/lib/data';
import { xnum, type Col } from '@/lib/excel';
import { exportCsv } from '@/lib/export';
import { formatAmd, formatTime } from '@/lib/rules';
import { printInternalOrders } from '@/lib/print';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Screen, styles, Title } from '@/lib/ui';

const MOVE_COLS: Col[] = [
  { key: 'name', label: 'Ապրանք', alias: ['անվանում', 'name'], required: true },
  { key: 'unit', label: 'Միավոր', alias: ['unit'] },
  { key: 'qty', label: 'Քանակ', alias: ['qty'], num: true, fill: true },
  { key: 'price', label: 'Գին', alias: ['price'], num: true },
  { key: 'note', label: 'Որտեղից', alias: ['նշում'] },
];
type Move = { id: number; product_id: string | null; name: string; unit: string | null; qty: number; kind: string; price: number | null; status: string; note: string | null; created_at: string; order_id: string | null; by_user: string | null };
type Bal = { key: string; product_id: string | null; name: string; unit: string | null; qty: number; price?: number | null };
type IO = { id: string; shop_id: string; warehouse_id: string; status: string; items: { key: string; name: string; unit: string; qty: number; issued?: number }[]; created_at: string; issued_at: string | null };
type Count = { id: string; status: string; created_at: string; closed_at: string | null; lines: unknown[] };

// գույները՝ թեմայից (կանչվում է էջի ներսում, որ մուգ/բաց թեման կիրառվի, SPEC §48)
const kindLabel = (): Record<string, { t: string; c: string }> => ({
  in: { t: t('⬇️ Մուտք (մատակարար)'), c: colors.primary },
  manual_in: { t: t('⬇️ Մուտք (դրսից)'), c: colors.primary },
  internal_in: { t: t('⬇️ Մուտք պահեստից'), c: colors.primary },
  return_in: { t: t('↩️ Վերադարձ կետից'), c: colors.blue },
  out: { t: t('⬆️ Ելք կետին'), c: colors.purple },
  return_out: { t: t('↩️ Վերադարձ պահեստ'), c: colors.blue },
  waste: { t: t('🗑 Թափոն'), c: colors.accent },
  writeoff: { t: t('🗑 Դուրս գրում'), c: colors.accent },
  transfer_in: { t: t('🔁 Տեղափոխում (եկավ)'), c: colors.blue },
  transfer_out: { t: t('🔁 Տեղափոխում (գնաց)'), c: colors.blue },
});
const n = (v: string) => Number(v.replace(',', '.').replace(/[^\d.]/g, '')) || 0;
const day = (iso: string) => iso.slice(0, 10);

export default function PlacePage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { shops, session, reload } = useStore();
  // պահեստի անունից բացել «Մատակարարներ»-ը (SPEC §49 «Ում համար»)
  const orderForWarehouse = async () => {
    await AsyncStorage.setItem(PLACE_KEY, id);
    await reload();
    router.push('/shop/suppliers');
  };
  const place = shops.find((s) => s.id === id);
  const wh = !!place?.isWarehouse;
  const [now] = useState(() => Date.now());   // էջը բացելու պահը (§166)
  const [tab, setTab] = useState<'moves' | 'balance' | 'waste' | 'counts'>('moves');
  const [range, setRange] = useState<Range>(presetRange('month'));
  const [moves, setMoves] = useState<Move[]>([]);
  const [bal, setBal] = useState<Bal[]>([]);
  const [ios, setIos] = useState<IO[]>([]);
  const [counts, setCounts] = useState<Count[]>([]);
  const [waste, setWaste] = useState<{ day: string; qty: number; amount: number }[]>([]);
  const [form, setForm] = useState<null | 'manual_in' | 'waste'>(null);
  const [f, setF] = useState({ name: '', unit: 'հատ', qty: '', price: '', note: '' });
  const [issue, setIssue] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [uid, setUid] = useState<string | null>(null);
  const [edit, setEdit] = useState<{ id: number; qty: string; note: string } | null>(null);
  // §82. դերը բիզնեսում և պահեստի «բաց» լինելը
  const [biz, setBiz] = useState<{ role: string; open: boolean } | null>(null);
  const kinds = kindLabel();

  const load = useCallback(async () => {
    if (!id) return;
    const { since, until } = rangeBounds(range);
    const [m, b, io, c, w, mb] = await Promise.all([
      // ընտրած օրերը + չընդունված վերադարձները (ցանկացած օրվա)
      supabase.from('place_moves').select('*').eq('place_id', id).or(`and(created_at.gte.${since},created_at.lt.${until}),status.eq.pending`).order('created_at', { ascending: false }).limit(2000),
      supabase.rpc('place_balance', { p_place: id }),
      supabase.from('internal_orders').select('*').or(`shop_id.eq.${id},warehouse_id.eq.${id}`).order('created_at', { ascending: false }).limit(30),
      supabase.from('stock_counts').select('id, status, created_at, closed_at, lines').eq('place_id', id).order('created_at', { ascending: false }).limit(30),
      supabase.rpc('waste_by_day', { p_place: id, p_from: range.from, p_to: range.to }),
      supabase.rpc('my_businesses'),
    ]);
    const bz = ((mb.data ?? []) as { role: string; places: { id: string; open: boolean }[] }[]).find((x) => x.places.some((p) => p.id === id));
    setBiz(bz ? { role: bz.role, open: !!bz.places.find((p) => p.id === id)?.open } : null);
    setUid((await supabase.auth.getSession()).data.session?.user.id ?? null);
    setMoves((m.data ?? []) as Move[]);
    setBal(((b.data ?? []) as Bal[]).filter((x) => Number(x.qty) !== 0));
    setIos((io.data ?? []) as IO[]);
    setCounts((c.data ?? []) as Count[]);
    setWaste(((w.data ?? []) as { day: string; qty: number; amount: number }[]).map((x) => ({ ...x, qty: Number(x.qty), amount: Number(x.amount) })));
  }, [id, range]);
  useEffect(() => {
    queueMicrotask(load);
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
    if (!error) { setForm(null); setEdit(null); setF({ name: '', unit: 'հատ', qty: '', price: '', note: '' }); load(); }
  };
  if (!place) return <Screen><Text style={styles.muted}>{t('Բեռնվում է…')}</Text></Screen>;

  const { since, until } = rangeBounds(range);
  const shown = moves.filter((m) => new Date(m.created_at) >= new Date(since) && new Date(m.created_at) < new Date(until));
  const byDay = shown.reduce<Record<string, Move[]>>((acc, m) => ((acc[day(m.created_at)] ??= []).push(m), acc), {});
  const pendingReturns = moves.filter((m) => m.kind === 'return_in' && m.status === 'pending');
  const sentIO = ios.filter((o) => o.status === 'sent');
  const fresh = (iso: string | null, h = 48) => !!iso && now - new Date(iso).getTime() < h * 3600000;
  const issuedIO = ios.filter((o) => o.status === 'issued' && fresh(o.issued_at));
  // գլխավոր պահեստապետ / տնօրեն / հաշվետար
  const chief = !!biz && ['owner', 'accountant', 'storekeeper'].includes(biz.role);
  // մուտք/թափոն. պահեստում՝ ղեկավարը, կամ աշխատողը, եթե պահեստը 🔓 բաց է (§82)
  const canManage = !wh || chief || !!biz?.open;
  const mine = (m: Move) => canManage && fresh(m.created_at)
    && (['manual_in', 'waste', 'writeoff'].includes(m.kind) && (m.by_user === uid || (wh && chief)) || (m.kind === 'transfer_out' && chief));
  const shopName = (sid: string) => shops.find((s) => s.id === sid)?.name ?? '';
  const print = (list: IO[]) => printInternalOrders(list.map((o) => ({ shop: shopName(o.shop_id), warehouse: place?.name ?? '', created_at: o.created_at, items: o.items })));
  const maxWaste = Math.max(1, ...waste.map((w) => w.amount || w.qty));
  const known1 = known.find((k) => k.name === f.name);
  const input = { minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text } as const;

  const csv = () => exportCsv(`${place.name}-${new Date().toISOString().slice(0, 10)}`, [
    [t('Ամսաթիվ'), t('Տեսակ'), t('Ապրանք'), t('Քանակ'), t('Միավոր'), t('Գին'), t('Գումար'), t('Նշում')],
    ...shown.map((m) => [m.created_at.slice(0, 16).replace('T', ' '), kinds[m.kind]?.t.replace(/^\S+ /, '') ?? m.kind, m.name, m.qty, m.unit, m.price, m.price != null ? Math.round(m.qty * m.price) : '', m.note]),
  ]);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/business'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={`${place.code ?? ''}${wh ? t(' · պահեստ') : t(' · մուտքեր և թափոն')}`}>{wh ? '📦' : '🏪'} {place.name}</Title>
      </View>
      <View style={{ marginBottom: 8 }}>
        <Chips
          options={[
            { value: 'moves', icon: '📒', label: t('Շարժ') },
            ...(wh ? [{ value: 'balance' as const, icon: '📦', label: t('Մնացորդ') }] : [{ value: 'waste' as const, icon: '📊', label: t('Թափոն') }]),
            { value: 'counts', icon: '📋', label: t('Գույքագրում'), hint: counts.some((c) => c.status === 'saved') ? '!' : undefined },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
        {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}

        {/* Սպասող գործեր (պահեստ). ներքին պատվերներ և վերադարձներ */}
        {wh && sentIO.length > 1 ? <Button kind="outline" icon="🖨" label={t('Տպել բոլոր պատվերները ({a})', { a: sentIO.length })} onPress={() => print(sentIO)} /> : null}
        {wh && chief ? <Button kind="outline" icon="🗝" label={t("Բոլոր պահեստները")} onPress={() => router.push({ pathname: '/warehouses', params: { b: place.businessId ?? '' } })} /> : null}
        {wh && sentIO.map((o) => (
          <Card key={o.id} style={{ gap: 8, borderColor: colors.purple }}>
            <Text style={styles.strong}>{t('📦 Ներքին պատվեր՝ {a} · {b}', { a: shops.find((s) => s.id === o.shop_id)?.name, b: formatTime(o.created_at) })}</Text>
            {o.items.map((it) => (
              <View key={it.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]}>{it.name} · {it.qty} {t(it.unit ?? '')}</Text>
                <TextInput accessibilityLabel={t('Տալ՝ {a}', { a: it.name })} keyboardType="decimal-pad" value={issue[`${o.id}:${it.key}`] ?? String(it.qty)}
                  onChangeText={(v) => setIssue({ ...issue, [`${o.id}:${it.key}`]: v })} style={[input, { width: 70, textAlign: 'right' }]} />
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="outline" icon="🖨" label={t("Տպել")} onPress={() => print([o])} />
              <Button kind="outline" label={t("Չեղարկել")} onPress={() => run(supabase.rpc('cancel_internal_order', { p_id: o.id }), t('Չեղարկված է'))} style={{ flex: 1 }} />
              <Button label={t("✓ Տվեցի")} style={{ flex: 1 }}
                onPress={() => run(supabase.rpc('issue_internal_order', { p_id: o.id, p_qty: Object.fromEntries(o.items.map((it) => [it.key, n(issue[`${o.id}:${it.key}`] ?? String(it.qty))])) }), t('Տրված է ✓'))} />
            </View>
          </Card>
        ))}
        {wh && issuedIO.map((o) => (
          <View key={o.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.muted, { flex: 1 }]}>{t('✓ Տրված՝ {a} · {b}', { a: shops.find((s) => s.id === o.shop_id)?.name, b: formatTime(o.issued_at!) })}</Text>
            <Text accessibilityRole="button" style={{ color: colors.warnText, fontWeight: '400' }}
              onPress={() => run(supabase.rpc('undo_internal_order', { p_id: o.id }), t('↺ «Տվեցի»-ն չեղարկված է. պատվերը նորից սպասում է'))}>{t('↺ Չեղարկել')}</Text>
          </View>
        ))}
        {wh && pendingReturns.map((m) => (
          <Card key={m.id} style={{ gap: 8, borderColor: colors.blue }}>
            <Text style={styles.strong}>{t('↩️ Վերադարձ՝ {a} · {b}', { a: m.note, b: formatTime(m.created_at) })}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.body, { flex: 1 }]}>{m.name} · {m.qty} {t(m.unit ?? '')}</Text>
              <TextInput accessibilityLabel={t('Ընդունել՝ {a}', { a: m.name })} keyboardType="decimal-pad" value={issue[`r${m.id}`] ?? String(m.qty)}
                onChangeText={(v) => setIssue({ ...issue, [`r${m.id}`]: v })} style={[input, { width: 70, textAlign: 'right' }]} />
              <Button label={t("✓ Ընդունել")} onPress={() => run(supabase.rpc('accept_return', { p_move: m.id, p_qty: n(issue[`r${m.id}`] ?? String(m.qty)) }), t('Ընդունված է ✓'))} />
            </View>
          </Card>
        ))}
        {!wh && ios.filter((o) => o.status === 'sent').map((o) => (
          <Text key={o.id} style={styles.muted} onPress={() => router.push('/shop/warehouse')}>{t('⏳ Պատվեր պահեստից ({a} ապրանք)՝ սպասում է պահեստին', { a: o.items.length })}</Text>
        ))}

        {tab === 'moves' ? (
          <>
            {canManage ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Button kind={form === 'manual_in' ? 'dark' : 'outline'} icon="➕" label={t("Մուտք դրսից")} onPress={() => setForm(form === 'manual_in' ? null : 'manual_in')} style={{ flexGrow: 1 }} />
              <Button kind={form === 'waste' ? 'dark' : 'outline'} icon="🗑" label={wh ? t('Դուրս գրել') : t('Թափոն')} onPress={() => setForm(form === 'waste' ? null : 'waste')} style={{ flexGrow: 1 }} />
            </View>
            ) : <Text style={styles.muted}>{t('🔒 Մուտքը, դուրսգրումը և շարժը այս պահեստում անում է գլխավոր պահեստապետը')}</Text>}
            {/* §76. պահեստը պատվիրում է մատակարարներից (մուտքը նստում է այստեղ ինքնաբերաբար) */}
            {wh && session?.kind === 'shop' ? (
              <Button kind="dark" icon="🏭" label={t("Պատվիրել մատակարարից")} onPress={orderForWarehouse} />
            ) : null}

            {canManage && (form === 'manual_in' || form === 'waste') ? (
              <Card style={{ gap: 8 }}>
                {form === 'manual_in' ? (
                  <ExcelImport name={t('{a}-մուտք', { a: place.name })} cols={MOVE_COLS}
                    hint={t("Շատ ապրանք կա՞ (օր.՝ սկզբնական մնացորդ)։ Ներբեռնեք նմուշը, լրացրեք քանակները և բեռնեք։ Դատարկ քանակով տողերը բաց են թողնվում")}
                    template={known.length ? known.map((k) => [k.name, k.unit, '', '', '']) : [['Կարտոֆիլ', 'կգ', 50, 200, 'Շուկա']]}
                    onRow={async (r) => (await supabase.rpc('add_place_move', { p_place: id, p_kind: 'manual_in', p_product: known.find((k) => k.name.toLowerCase() === r.name.toLowerCase())?.product_id ?? null,
                      p_name: r.name, p_unit: r.unit || t('հատ'), p_qty: xnum(r.qty), p_note: r.note || null, p_price: r.price ? xnum(r.price) : null })).error?.message ?? null}
                    onDone={(saved) => { if (saved.length) load(); }} />
                ) : null}
                <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Ապրանք")} placeholder={t("Ապրանք")} value={f.name} onChangeText={(v) => setF({ ...f, name: v })} style={input} />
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
                  <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Քանակ")} placeholder={t("Քանակ")} keyboardType="decimal-pad" value={f.qty} onChangeText={(v) => setF({ ...f, qty: v })} style={[input, { flex: 1 }]} />
                  <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Միավոր")} placeholder={t("կգ / հատ")} value={f.unit} onChangeText={(v) => setF({ ...f, unit: v })} style={[input, { width: 90 }]} />
                  {form === 'manual_in' ? <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Գին")} placeholder={t("Գին ֏")} keyboardType="decimal-pad" value={f.price} onChangeText={(v) => setF({ ...f, price: v })} style={[input, { width: 90 }]} /> : null}
                </View>
                <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Պատճառ")} placeholder={form === 'waste' ? t('Պատճառ (փչացած, ժամկետանց…)') : t('Որտեղից (ըստ ցանկության)')} value={f.note} onChangeText={(v) => setF({ ...f, note: v })} style={input} />
                <Button kind="dark" label={form === 'waste' ? t('Դուրս գրել') : t('✓ Մուտք')} disabled={!f.name.trim() || !n(f.qty) || (form === 'waste' && !f.note.trim())}
                  onPress={() => run(supabase.rpc('add_place_move', { p_place: id, p_kind: form === 'waste' ? (wh ? 'writeoff' : 'waste') : 'manual_in', p_product: known1?.product_id ?? null,
                    p_name: f.name, p_unit: f.unit, p_qty: n(f.qty), p_note: f.note || null, p_price: f.price ? n(f.price) : null }), t('Գրանցված է ✓'))} />
              </Card>
            ) : null}

            <PeriodPicker value={range} onChange={setRange} />
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end' }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Excel" onPress={csv} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}><AppIcon emoji="⬇️" size={18} /><Text style={{ color: colors.primaryText, fontWeight: '400' }}>Excel</Text></Pressable>
            </View>
            {!shown.length ? <Text style={styles.muted}>{t('Գրառում չկա։ Մատակարարներից ստացածը այստեղ կհայտնվի ինքնաբերաբար։')}</Text> : null}
            {Object.entries(byDay).map(([d, ms]) => (
              <View key={d} style={{ gap: 6 }}>
                <Text style={[styles.strong, { color: colors.textMuted, fontSize: 14 }]}>{d.split('-').reverse().join('.')}</Text>
                {ms.map((m) => (
                  <View key={m.id} style={{ gap: 6 }}>
                  <View style={[styles.card, { flexDirection: 'row', gap: 10, alignItems: 'center', paddingVertical: 10, borderLeftWidth: 4, borderLeftColor: kinds[m.kind]?.c ?? colors.border }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.body}>{m.name}</Text>
                      <Text style={styles.muted}>{kinds[m.kind]?.t ?? m.kind}{m.status === 'pending' ? t(' · ⏳ չի ընդունվել') : ''}{m.note ? ` · ${m.note}` : ''}</Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={[styles.strong, { color: m.qty > 0 ? colors.primaryText : colors.text }]}>{m.qty > 0 ? '+' : ''}{Number(m.qty)} {t(m.unit ?? '')}</Text>
                      {m.price != null ? <Text style={styles.muted}>{formatAmd(Math.abs(m.qty * m.price))}</Text> : null}
                      {mine(m) ? (
                        <View style={{ flexDirection: 'row', gap: 12, marginTop: 4 }}>
                          {m.kind !== 'transfer_out' ? <Text accessibilityRole="button" style={{ color: colors.primaryText, fontWeight: '400' }} onPress={() => setEdit({ id: m.id, qty: String(Math.abs(m.qty)), note: m.note ?? '' })}>{t('✎ Ուղղել')}</Text> : null}
                          <Text accessibilityRole="button" style={{ color: colors.warnText, fontWeight: '400' }} onPress={() => run(supabase.rpc('undo_place_move', { p_id: m.id }), t('↺ Չեղարկված է'))}>↺</Text>
                        </View>
                      ) : null}
                      {m.kind === 'return_out' && fresh(m.created_at, 24 * 7) ? (
                        <Text accessibilityRole="button" style={{ color: colors.warnText, fontWeight: '400', marginTop: 4 }} onPress={() => run(supabase.rpc('undo_place_move', { p_id: m.id }), t('↺ Վերադարձը ետ կանչված է'))}>{t('↺ Ետ կանչել')}</Text>
                      ) : null}
                    </View>
                  </View>
                  {edit?.id === m.id ? (
                    <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                      <TextInput accessibilityLabel={t("Քանակ")} keyboardType="decimal-pad" value={edit.qty} onChangeText={(v) => setEdit({ ...edit, qty: v })} style={[input, { width: 80 }]} />
                      <TextInput accessibilityLabel={t("Նշում")} placeholder={t("Պատճառ / նշում")} placeholderTextColor={colors.textMuted} value={edit.note} onChangeText={(v) => setEdit({ ...edit, note: v })} style={[input, { flex: 1 }]} />
                      <Button label="✓" onPress={() => run(supabase.rpc('edit_place_move', { p_id: m.id, p_qty: n(edit.qty), p_note: edit.note }), t('✓ Ուղղված է'))} />
                    </View>
                  ) : null}
                  </View>
                ))}
              </View>
            ))}
          </>
        ) : null}

        {tab === 'balance' ? (
          <>
            {!bal.length ? <Text style={styles.muted}>{t('Պահեստը դատարկ է։ Սկսեք «➕ Մուտք դրսից»-ով կամ գույքագրումով։')}</Text> : null}
            {bal.map((b) => (
              <View key={b.key} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }]}>
                <Text style={[styles.body, { flex: 1 }]}>{b.name}</Text>
                <Text style={[styles.strong, { color: Number(b.qty) < 0 ? colors.warnText : colors.text }]}>{Number(b.qty)} {t(b.unit ?? '')}</Text>
              </View>
            ))}
            {bal.length ? <Button kind="outline" icon="⬇️" label="Excel" onPress={() => exportCsv(`${place.name}-մնացորդ`, [[t('Ապրանք'), t('Քանակ'), t('Միավոր')], ...bal.map((b) => [b.name, b.qty, b.unit])])} /> : null}
          </>
        ) : null}

        {tab === 'waste' ? (
          <Card style={{ gap: 8 }}>
            <PeriodPicker value={range} onChange={setRange} />
            <Text style={styles.strong}>{t('📊 Թափոն')}{waste.length ? ` · ${formatAmd(waste.reduce((s, w) => s + w.amount, 0))}` : ''}</Text>
            {!waste.length ? <Text style={styles.muted}>{t('Թափոն չկա 👍')}</Text> : null}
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
            <Button kind="dark" label={t("📋 Նոր գույքագրում")} onPress={() => router.push(`/place/count?place=${id}`)} />
            <Text style={styles.muted}>{t('Գրեք միայն փաստացի մնացորդը։ Ծրագիրը կհաշվի սպասվողը և տարբերությունը (+/−) քանակով և գումարով։')}</Text>
            {counts.map((c) => (
              <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push(`/place/count?place=${id}&id=${c.id}`)} style={[styles.card, { gap: 4 }]}>
                <Text style={styles.strong}>{t('{a} · {b} ապրանք', { a: formatTime(c.created_at), b: c.lines.length })}</Text>
                <Text style={{ color: c.status === 'closed' ? colors.primaryText : colors.warnText }}>{c.status === 'closed' ? t('✓ Փակված {a}', { a: c.closed_at ? formatTime(c.closed_at) : '' }) : t('⏳ Սպասում է հաշվետարին')}</Text>
              </Pressable>
            ))}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
