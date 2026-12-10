// 📦 Պահեստ. մնացորդ, պատվիրված (դեռ չառաքված), մուտք, դուրսգրում, գույքագրում, պատմություն։
// Առաքված պատվերը ինքն է հանում պահեստից. 0 → «Չկա» ինքնաբերաբար։ Փոխել կարող է «📦 Պահեստ» իրավունքով, մյուսները՝ միայն դիտում։
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { formatDayTime, stockLow } from '@/lib/rules';
import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import type { Product } from '@/lib/types';
import { RefreshScroll } from '@/components/refresh-scroll';
import { CategoryPicker } from '@/components/category-picker';
import { ReturnsPanel } from '@/components/returns-panel';
import { MyItems } from '@/components/my-items';
import { exportCsv } from '@/lib/export';
import { Button, Chips, Field, Pill, Screen, styles, Title } from '@/lib/ui';

type Bal = { product_id: string; balance: number; reserved: number; last_in: string | null };
type Move = { id: string; qty: number; kind: 'in' | 'out' | 'writeoff' | 'adjust'; note: string | null; created_at: string; order_id: string | null; undone_at: string | null };
type Action = 'in' | 'writeoff' | 'adjust';
const kindLabel: Record<Move['kind'], string> = { in: '📥 Մուտք', out: '🚚 Առաքում', writeoff: '🗑 Դուրսգրում', adjust: '📝 Գույքագրում' };
const actions: { value: Action; label: string }[] = [
  { value: 'in', label: '📥 Մուտք' },
  { value: 'writeoff', label: '🗑 Դուրս գրել' },
  { value: 'adjust', label: '📝 Փաստացի մնացորդ' },
];
const n = (v: number) => String(Number(v));
const num = (v: string) => Number(v.replace(',', '.'));

export default function Stock() {
  const { session, employees, products, perms, reload, sync, patch } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const [bal, setBal] = useState<Record<string, Bal>>({});
  const [filter, setFilter] = useState('');
  const { product } = useLocalSearchParams<{ product?: string }>();
  const [open, setOpen] = useState<string | null>(product ?? null);
  const [moves, setMoves] = useState<Move[]>([]);
  const [action, setAction] = useState<Action>('in');
  const [qty, setQty] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [countOpen, setCountOpen] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('stock_balance');
    setBal(Object.fromEntries(((data ?? []) as Bal[]).map((b) => [b.product_id, b])));
  }, []);
  const loadMoves = useCallback(async (id: string) => {
    const { data } = await supabase.from('stock_moves').select('id, qty, kind, note, created_at, order_id, undone_at').eq('product_id', id).order('created_at', { ascending: false }).limit(30);
    setMoves((data ?? []) as Move[]);
  }, []);
  useEffect(() => {
    load();
    if (product) loadMoves(product);
  }, [load, loadMoves, product]);
  useEffect(() => {
    let live = true;
    supabase.from('inventory_counts').select('id', { count: 'exact', head: true }).eq('status', 'open').then(({ count }) => {
      if (live) setCountOpen(!!count);
    });
    return () => {
      live = false;
    };
  }, []);

  if (!me || me.role === 'driver') return <Redirect href="/" />;
  const canEdit = perms.includes('stock');
  const mine = products.filter((p) => p.firmId === me.firmId && !p.archived && matches(p.name, filter));
  // հաշվառվողները՝ վերևում, «քիչ է մնացել»-ը՝ ամենավերևում
  const isLow = (p: Product) => !!bal[p.id] && stockLow(p, Number(bal[p.id].balance)) === 'low';
  // ապրանքների էջի 📦-ից եկած ապրանքը՝ ամենավերևում
  const list = [...mine].sort((a, b) => Number(b.id === product) - Number(a.id === product) || Number(isLow(b)) - Number(isLow(a)) || Number(!!bal[b.id]) - Number(!!bal[a.id]));
  const lowCount = mine.filter(isLow).length;
  // §117. «📋 Իմ ապրանքները»՝ վերջին 📥 մուտքից
  const lastIn = Object.fromEntries(Object.values(bal).filter((b) => b.last_in).map((b) => [b.product_id, b.last_in as string]));
  const undo = async (m: Move, p: Product) => {
    const { error } = await supabase.rpc('undo_stock_move', { p_id: m.id });
    setMsg(error ? error.message : '✓ Չեղարկված է');
    await Promise.all([load(), loadMoves(p.id)]);
    sync();
  };

  const toggle = (p: Product) => {
    setMsg(null);
    setPicking(false);
    setQty('');
    setNote('');
    setAction('in');
    if (open === p.id) return setOpen(null);
    setOpen(p.id);
    loadMoves(p.id);
  };

  const submit = async (p: Product) => {
    const q = num(qty);
    if (!(q >= 0) || (action !== 'adjust' && !(q > 0))) return setMsg('Գրեք քանակը');
    if (action === 'writeoff' && q > Number(bal[p.id]?.balance ?? 0)) return setMsg('Մնացորդից շատ է');
    setBusy(true);
    const { error } =
      action === 'adjust'
        ? await supabase.rpc('set_actual_stock', { p_product: p.id, p_actual: q, p_note: note.trim() || null })
        : await supabase.from('stock_moves').insert({ firm_id: me.firmId, product_id: p.id, qty: action === 'in' ? q : -q, kind: action, note: note.trim() || null, employee_id: me.id });
    setBusy(false);
    if (error) return setMsg(error.message);
    setQty('');
    setNote('');
    setMsg(action === 'in' && p.categoryAuto !== false ? '✓ Պահված է · ապրանքը կերևա խանութներին, երբ ընտրեք կատեգորիան 🏷' : '✓ Պահված է');
    await Promise.all([load(), loadMoves(p.id)]);
    sync();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Title sub={canEdit ? 'Մուտք, դուրսգրում, մնացորդ' : 'Միայն դիտում'}>📦 Պահեստ</Title>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Գույքագրում և շարժ${countOpen ? ', կա բաց պահանջ' : ''}`}
          onPress={() => router.push('/firm/count')}
          hitSlop={8}
          style={{ minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: countOpen ? colors.primary : colors.border, backgroundColor: colors.card, paddingHorizontal: 10, justifyContent: 'center' }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>📋 Գույքագրում{countOpen ? ' •' : ''}</Text>
        </Pressable>
      </View>
      <TextInput
        placeholderTextColor={colors.textMuted}
        importantForAutofill="no"
        accessibilityLabel="Որոնել ապրանք"
        placeholder="Որոնել ապրանք"
        value={filter}
        onChangeText={setFilter}
        style={{ minHeight: 46, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, marginVertical: 10, color: colors.text }}
      />
      {canEdit ? <ReturnsPanel onDone={() => { sync(); return load(); }} /> : null}
      {lowCount ? <Text style={{ color: colors.warnText, marginBottom: 8 }}>🔴 {lowCount} ապրանք պակասում է (≤10%)</Text> : null}
      <RefreshScroll onRefresh={load} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
        {!filter ? <MyItems firm={{ id: me.firmId, lastIn, canEdit, onPick: (pid) => { const p = mine.find((x) => x.id === pid); if (p && open !== pid) toggle(p); } }} titled /> : null}
        {Object.keys(bal).length ? (
          <Button kind="outline" icon="⬇️" label="Excel՝ մնացորդ"
            onPress={() => exportCsv('Պահեստի-մնացորդ', [['Ապրանք', 'Մնացորդ', 'Պատվիրված', 'Միավոր'], ...mine.filter((p) => bal[p.id]).map((p) => [p.name, Number(bal[p.id].balance), Number(bal[p.id].reserved), p.unit])])} />
        ) : null}
        {!Object.keys(bal).length ? (
          <Text style={styles.muted}>Պահեստը դեռ չի հաշվառվում։ Ընտրեք ապրանքը և գրանցեք առաջին մուտքը. դրանից հետո առաքված պատվերները ինքնաբերաբար կհանվեն, իսկ 0-ի դեպքում ապրանքը կդառնա «Չկա»։</Text>
        ) : null}
        {list.map((p) => {
          const b = bal[p.id];
          const free = b ? Number(b.balance) - Number(b.reserved) : 0;
          return (
            <View key={p.id} style={[styles.card, { gap: 8 }]}>
              <Pressable accessibilityRole="button" onPress={() => toggle(p)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{p.name}</Text>
                  <Text style={styles.muted}>
                    {b
                      ? `Մնացորդ՝ ${n(b.balance)} ${p.unit}${Number(b.reserved) ? ` · պատվիրված՝ ${n(b.reserved)} · ազատ՝ ${n(free)}` : ''}`
                      : 'Չի հաշվառվում'}
                  </Text>
                </View>
                {isLow(p) ? <Pill text="🔴 Պակասում է" tone="warn" /> : b && !p.inStock ? <Pill text="Չկա" tone="warn" /> : null}
              </Pressable>
              {open === p.id ? (
                <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
                  {picking ? (
                    <CategoryPicker
                      product={p}
                      onDone={async (saved) => {
                        setPicking(false);
                        if (!saved) return;
                        // պահեստում կա → ապրանքը միանգամից երևում է խանութներին
                        const turnOn = !p.inStock && Number(bal[p.id]?.balance ?? 0) > 0;
                        if (turnOn) {
                          patch((d) => ({ products: d.products.map((x) => (x.id === p.id ? { ...x, inStock: true } : x)) }));
                          const { error } = await supabase.from('products').update({ in_stock: true }).eq('id', p.id);
                          if (error) {
                            setMsg(`✓ Կատեգորիան պահված է · ${error.message}`);
                            return reload();
                          }
                        }
                        setMsg(turnOn ? '✓ Կատեգորիան պահված է · ապրանքը այժմ երևում է խանութներին' : '✓ Կատեգորիան պահված է');
                        sync();
                      }}
                    />
                  ) : (
                    <Pressable accessibilityRole="button" onPress={() => setPicking(true)} hitSlop={6}>
                      <Text style={{ color: p.categoryAuto !== false ? colors.warnText : colors.primaryText, fontWeight: '600' }}>
                        🏷 {p.categoryAuto !== false ? `Կատեգորիան ընտրված չէ${p.category && p.category !== 'Այլ' ? ` (առաջարկ՝ ${p.category})` : ''} · ընտրել →` : `${p.category} · փոխել`}
                      </Text>
                    </Pressable>
                  )}
                  {canEdit ? (
                    <>
                      <Chips options={actions} value={action} onChange={setAction} />
                      <Field
                        label={action === 'adjust' ? `Փաստացի կա, ${p.unit}` : `Քանակ, ${p.unit}`}
                        value={qty}
                        onChangeText={(v) => setQty(v.replace(/[^\d.,]/g, ''))}
                        keyboardType="number-pad"
                      />
                      <Field label="Նշում (ըստ ցանկության)" value={note} onChangeText={setNote} placeholder={action === 'writeoff' ? 'Օր.՝ ժամկետանց, կոտրված' : ''} />
                      <Button label={busy ? 'Պահվում է…' : 'Պահել'} disabled={busy || !qty} onPress={() => submit(p)} />
                    </>
                  ) : null}
                  {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primary : colors.warnText }}>{msg}</Text> : null}
                  <Text style={[styles.strong, { fontSize: 14 }]}>Պատմություն</Text>
                  {!moves.length ? <Text style={styles.muted}>Դեռ շարժ չկա</Text> : null}
                  {moves.map((m) => (
                    <View key={m.id} style={{ flexDirection: 'row', gap: 8 }}>
                      <Text style={[styles.body, { flex: 1 }]}>
                        {kindLabel[m.kind]}
                        {m.note && m.note !== 'Գույքագրում' ? <Text style={styles.muted}> · {m.note}</Text> : null}
                      </Text>
                      <Text style={[styles.strong, { color: Number(m.qty) > 0 ? colors.primaryText : colors.text }]}>
                        {Number(m.qty) > 0 ? '+' : ''}
                        {n(m.qty)}
                      </Text>
                      <Text style={styles.muted}>{formatDayTime(m.created_at)}</Text>
                      {canEdit && (m.kind === 'in' || m.kind === 'writeoff') && !m.undone_at && Date.now() - new Date(m.created_at).getTime() < 48 * 3600000 ? (
                        <Text accessibilityRole="button" style={{ color: colors.warnText, fontWeight: '600' }} onPress={() => void undo(m, p)}>↺</Text>
                      ) : m.undone_at ? <Text style={styles.muted}>չեղարկված</Text> : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
      </RefreshScroll>
    </Screen>
  );
}
