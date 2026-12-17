// SPEC §66, §139. 📋 Գույքագրում (+ 🗓 ժամանակացույց) և 📊 պահեստի շարժ։
// Ղեկավարը (առանց ղեկավարի՝ մենեջերը) պահանջում է կամ պահեստը ինքն է սկսում (§120) → պահեստի աշխատողը լրացնում է իրական քանակը, երբ հարմար է
// (հաշվով մնացորդը չի տեսնում) → «📤 Ուղարկել» կամ «🖨 Տպել» դատարկ ցուցակ։ Արդյունքը՝ տարբերությամբ, ղեկավարին և հաշվապահին։
import { head } from '@/components/thin';
import { Redirect, router } from 'expo-router';
import { ExcelImport } from '@/components/excel-import';
import { PeriodPicker, presetRange, type Range } from '@/components/period-picker';
import { xnum, type Col, type XRow } from '@/lib/excel';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { formatDayTime } from '@/lib/rules';
import { matches } from '@/lib/search';
import { esc, printPages } from '@/lib/print';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import type { Product } from '@/lib/types';
import { Button, Card, Field, Screen, styles, Title } from '@/lib/ui';
import { CountSchedule } from '@/components/count-schedule';
import { HelpBox } from '@/components/guide';

type Count = { id: string; status: 'open' | 'sent' | 'cancelled'; note: string | null; requested_by: string | null; sent_by: string | null; sent_at: string | null; created_at: string };
const COUNT_COLS: Col[] = [
  { key: 'sku', label: 'Կոդ', alias: ['sku', 'արտիկուլ'] },
  { key: 'name', label: 'Ապրանք', alias: ['անվանում', 'name'], required: true },
  { key: 'unit', label: 'Միավոր', alias: ['unit'] },
  { key: 'actual', label: 'Փաստացի', alias: ['actual', 'քանակ'], num: true, fill: true },
];
type Item = { count_id: string; product_id: string; actual: number; expected: number | null };
type Move = { product_id: string; name: string; unit: string; start_qty: number; in_qty: number; out_qty: number; writeoff_qty: number; adjust_qty: number; end_qty: number };

const q = (v: unknown) => String(Number(v ?? 0));
const num = (v: string) => Number(v.replace(',', '.'));
const signed = (v: number) => (v > 0 ? `+${q(v)}` : q(v));

async function fetchCounts() {
  const [c, i] = await Promise.all([
    supabase.from('inventory_counts').select('id, status, note, requested_by, sent_by, sent_at, created_at').neq('status', 'cancelled').order('created_at', { ascending: false }).limit(12),
    supabase.from('inventory_items').select('count_id, product_id, actual, expected'),
  ]);
  const counts = (c.data ?? []) as Count[];
  const items = (i.data ?? []) as Item[];
  const cur = counts.find((x) => x.status === 'open');
  const vals = Object.fromEntries(items.filter((x) => x.count_id === cur?.id).map((x) => [x.product_id, q(x.actual)]));
  return { counts, items, vals };
}

/** Դատարկ ցուցակ՝ ձեռքով լրացնելու (կայքում՝ տպել, հեռախոսում՝ կիսվել) */
function printBlank(list: Product[], firm: string) {
  const rows = list.map((p, i) => `<tr><td>${i + 1}</td><td>${esc(p.name)}</td><td>${esc(p.unit)}</td><td style="width:30%"></td></tr>`).join('');
  return printPages('Գույքագրում', [`<h2>📋 Գույքագրում · ${esc(firm)}</h2><p>Ամսաթիվ՝ ____________ · Հաշվեց՝ ____________</p>
<table><tr><th>#</th><th>Ապրանք</th><th>Միավոր</th><th>Իրական քանակ</th></tr>${rows}</table>`],
    `📋 Գույքագրում · ${firm}\n\n` + list.map((p, i) => `${i + 1}. ${p.name} (${p.unit}) — ______`).join('\n'));
}

export default function InventoryCount() {
  const { session, employees, products, firms, perms } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const [counts, setCounts] = useState<Count[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [note, setNote] = useState('');
  const [filter, setFilter] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [range, setRange] = useState<Range>(presetRange('month'));
  const [moves, setMoves] = useState<Move[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const apply = useCallback((r: Awaited<ReturnType<typeof fetchCounts>>) => {
    setCounts(r.counts);
    setItems(r.items);
    setVals(r.vals);
  }, []);
  const load = useCallback(async () => apply(await fetchCounts()), [apply]);
  useEffect(() => {
    let live = true;
    fetchCounts().then((r) => {
      if (live) apply(r);
    });
    return () => {
      live = false;
    };
  }, [apply]);
  useEffect(() => {
    let live = true;
    supabase.rpc('stock_movement', { p_from: range.from, p_to: range.to }).then(({ data, error }) => {
      if (live) setMoves(error ? null : ((data ?? []) as Move[]));
    });
    return () => {
      live = false;
    };
  }, [range]);

  if (!me || me.role === 'driver') return <Redirect href="/" />;
  const firmName = firms.find((f) => f.id === me.firmId)?.name ?? '';
  const hasAdmin = employees.some((e) => e.firmId === me.firmId && e.role === 'admin');
  const canRequest = me.role === 'admin' || (me.role === 'manager' && !hasAdmin);
  const canFill = perms.includes('stock');
  // §120. պահեստը ինքն էլ է սկսում, եթե ղեկավարը չի փակել
  const selfStart = !canRequest && canFill && !firms.find((f) => f.id === me.firmId)?.closed?.includes('warehouse_count');
  const open = counts.find((c) => c.status === 'open');
  const sent = counts.filter((c) => c.status === 'sent');
  const who = (id: string | null) => employees.find((e) => e.id === id)?.name ?? '';
  const mine = products.filter((p) => p.firmId === me.firmId && !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'hy'));
  const shown = mine.filter((p) => matches(p.name, filter));
  // §123. «Լրացված» և «📤 Ուղարկել»՝ ըստ գրածի (միանգամից), ոչ թե սերվերում պահվածի
  const filled = open ? mine.filter((p) => (vals[p.id] ?? '').trim() !== '').length : 0;
  const find = (r: XRow) => mine.find((p) => (r.sku && p.sku === r.sku) || p.name.toLowerCase() === r.name.toLowerCase());

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setBusy(true);
    setMsg(null);
    const { error } = await fn();
    setBusy(false);
    setMsg(error ? error.message : ok);
    if (!error) await load();
  };

  /** Պահում է մեկ տողը. սխալի դեպքում վերադարձնում է տեքստը (և ցույց տալիս) */
  const saveOne = async (p: Product): Promise<string | null> => {
    if (!open) return null;
    const v = (vals[p.id] ?? '').trim();
    const before = items.find((i) => i.count_id === open.id && i.product_id === p.id);
    if (!v && !before) return null;
    if (v && !(num(v) >= 0)) { setMsg(`Գրեք ճիշտ քանակ՝ ${p.name}`); return `Գրեք ճիշտ քանակ՝ ${p.name}`; }
    if (before && v && num(v) === Number(before.actual)) return null;
    const { error } = await supabase.rpc('save_count_item', { p_count: open.id, p_product: p.id, p_actual: v ? num(v) : null });
    if (error) { setMsg(error.message); return error.message; }
    setItems((xs) => [...xs.filter((i) => !(i.count_id === open.id && i.product_id === p.id)), ...(v ? [{ count_id: open.id, product_id: p.id, actual: num(v), expected: null }] : [])]);
    return null;
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={open ? 'Բաց պահանջ կա' : 'Պահեստի հաշվում և շարժ'}>📋 Գույքագրում</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <HelpBox id="count" />
        {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
        {canRequest || canFill ? <CountSchedule edit={canRequest} /> : null}

        {!open && (canRequest || selfStart) ? (
          <Card style={{ gap: 10 }}>
            <Text style={styles.strong}>{selfStart ? '📋 Նոր գույքագրում' : '📋 Պահանջել գույքագրում'}</Text>
            <Text style={styles.muted}>{selfStart ? 'Սկսեք, հաշվեք և լրացրեք։ Արդյունքը՝ տարբերությամբ, կգնա ղեկավարին և հաշվապահին։' : 'Պահեստը կստանա ծանուցում և կլրացնի, երբ հարմար լինի։ Արդյունքը կտեսնեք այստեղ՝ տարբերությամբ։'}</Text>
            <Field label="Նշում (ըստ ցանկության)" value={note} onChangeText={setNote} placeholder="Օր.՝ մինչև ուրբաթ" />
            <Button
              label={busy ? '…' : selfStart ? '📋 Սկսել' : '📋 Պահանջել գույքագրում'}
              disabled={busy}
              onPress={() => run(() => supabase.rpc('request_stock_count', { p_note: note.trim() || null }), selfStart ? '✓ Սկսված է. լրացրեք ներքևում' : '✓ Պահանջը ուղարկված է պահեստին')}
            />
          </Card>
        ) : null}

        {open ? (
          <Card style={{ gap: 10 }}>
            <Text style={styles.strong}>📋 Պահանջ՝ {formatDayTime(open.created_at)}{open.requested_by ? ` · ${who(open.requested_by)}` : ''}</Text>
            {open.note ? <Text style={styles.body}>💬 {open.note}</Text> : null}
            <Text style={styles.muted}>Լրացված է {filled} / {mine.length}</Text>
            {canFill ? (
              <>
                <Text style={styles.muted}>Հաշվեք և գրեք, թե իրականում քանի կա։ Կարող եք լրացնել մաս-մաս, ամեն ինչ պահվում է։</Text>
                <ExcelImport name="Գույքագրում" cols={COUNT_COLS} hint="Կամ՝ ներբեռնեք ցանկը, լրացրեք «Փաստացի» սյունը և բեռնեք"
                  template={mine.map((p) => [p.sku ?? '', p.name, p.unit, ''])}
                  check={(r) => (find(r) ? null : `«${r.name}» ապրանքը չի գտնվել`)}
                  onRow={async (r) => (await supabase.rpc('save_count_item', { p_count: open.id, p_product: find(r)!.id, p_actual: xnum(r.actual) })).error?.message ?? null}
                  onDone={() => load()} />
                <TextInput
                  placeholderTextColor={colors.textMuted}
                  accessibilityLabel="Որոնել ապրանք"
                  placeholder="Որոնել ապրանք"
                  value={filter}
                  onChangeText={setFilter}
                  style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, fontSize: 15, backgroundColor: colors.card, color: colors.text }}
                />
                {shown.map((p) => (
                  <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 4 }}>
                    <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>{p.name}</Text>
                    <TextInput
                      accessibilityLabel={`${p.name}, իրական քանակ`}
                      placeholder="—"
                      placeholderTextColor={colors.textMuted}
                      value={vals[p.id] ?? ''}
                      onChangeText={(v) => setVals((x) => ({ ...x, [p.id]: v.replace(/[^\d.,]/g, '') }))}
                      onBlur={() => saveOne(p)}
                      onSubmitEditing={() => saveOne(p)}
                      keyboardType="decimal-pad"
                      style={{ width: 90, minHeight: 40, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 10, textAlign: 'right', backgroundColor: colors.card, color: colors.text, fontSize: 15 }}
                    />
                    <Text style={[styles.muted, { width: 36 }]}>{p.unit}</Text>
                  </View>
                ))}
                <Button
                  label={busy ? 'Ուղարկվում է…' : '📤 Ուղարկել'}
                  disabled={busy || !filled}
                  onPress={() => run(async () => {
                    // նախ՝ գրված, բայց դեռ չպահված թվերը
                    for (const p of mine) {
                      const err = await saveOne(p);
                      if (err) return { error: { message: err } };
                    }
                    return supabase.rpc('send_stock_count', { p_count: open.id });
                  }, '✓ Ուղարկված է. մնացորդը ուղղվեց իրականին')}
                />
              </>
            ) : (
              <Text style={styles.muted}>Սպասում ենք պահեստին։</Text>
            )}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind="outline" label="🖨 Տպել դատարկ ցուցակ" onPress={() => printBlank(mine, firmName)} style={{ flex: 1 }} />
              {canRequest ? (
                <Button kind="outline" label="Չեղարկել" disabled={busy} onPress={() => run(() => supabase.rpc('cancel_stock_count', { p_count: open.id }), '✓ Չեղարկված է')} />
              ) : null}
            </View>
          </Card>
        ) : null}

        {sent.length ? <Text style={[styles.strong, { fontSize: 16 }]}>Արված գույքագրումներ</Text> : null}
        {sent.map((c) => {
          const its = items.filter((i) => i.count_id === c.id);
          const diff = its.filter((i) => i.expected != null && Number(i.actual) !== Number(i.expected));
          const expanded = openId === c.id;
          return (
            <Card key={c.id} style={{ gap: 6 }}>
              <Pressable accessibilityRole="button" onPress={() => setOpenId(expanded ? null : c.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{c.sent_at ? formatDayTime(c.sent_at) : ''}{c.sent_by ? ` · ${who(c.sent_by)}` : ''}</Text>
                  <Text style={{ color: its.length && diff.length ? colors.warnText : colors.textMuted }}>
                    {!its.length ? 'Արդյունքը տեսնում են ղեկավարը և հաշվապահը' : diff.length ? `⚠️ ${diff.length} ապրանքում տարբերություն` : '✓ Տարբերություն չկա'}
                  </Text>
                </View>
                {its.length ? <Text style={{ color: colors.textMuted, fontSize: 18 }}>{expanded ? '˄' : '›'}</Text> : null}
              </Pressable>
              {expanded
                ? its.map((i) => {
                    const p = products.find((x) => x.id === i.product_id);
                    const d = Number(i.actual) - Number(i.expected ?? 0);
                    return (
                      <View key={i.product_id} style={{ flexDirection: 'row', gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 4 }}>
                        <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>{p?.name ?? '—'}</Text>
                        <Text style={styles.muted}>հաշվով {q(i.expected)}</Text>
                        <Text style={styles.body}>կա {q(i.actual)}</Text>
                        <Text style={{ width: 54, textAlign: 'right', fontWeight: '400', color: d ? colors.warnText : colors.primaryText }}>{d ? signed(d) : '✓'}</Text>
                      </View>
                    );
                  })
                : null}
            </Card>
          );
        })}

        {moves ? (
          <Card style={{ gap: 8 }}>
            <Text style={head()}>Պահեստի շարժ</Text>
            <PeriodPicker value={range} onChange={setRange} />
            {!moves.length ? <Text style={styles.muted}>Պահեստը դեռ չի հաշվառվում</Text> : null}
            {moves.map((m) => (
              <View key={m.product_id} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, gap: 2 }}>
                <Text style={styles.body}>{m.name}</Text>
                <Text style={styles.muted}>
                  Սկիզբ {q(m.start_qty)}
                  {Number(m.in_qty) ? ` · 📥 +${q(m.in_qty)}` : ''}
                  {Number(m.out_qty) ? ` · 🚚 −${q(m.out_qty)}` : ''}
                  {Number(m.writeoff_qty) ? ` · 🗑 −${q(m.writeoff_qty)}` : ''}
                  {Number(m.adjust_qty) ? ` · 📝 ${signed(Number(m.adjust_qty))}` : ''} · <Text style={{ fontWeight: '400', color: colors.text }}>Վերջ {q(m.end_qty)} {products.find((x) => x.id === m.product_id)?.unit ?? ''}</Text>
                </Text>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
