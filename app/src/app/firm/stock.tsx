// 📦 Պահեստ. մնացորդ, պատվիրված (դեռ չառաքված), մուտք, դուրսգրում, գույքագրում, պատմություն։
// Առաքված պատվերը ինքն է հանում պահեստից. 0 → «Չկա» ինքնաբերաբար։ Փոխել կարող է «📦 Պահեստ» իրավունքով, մյուսները՝ միայն դիտում։
import { t, tOpts } from '@/lib/i18n';
import { Focus, head } from '@/components/thin';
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
import { exportCsv } from '@/lib/export';
import { CategorySelect } from '@/components/category-select';
import { Button, Chips, Field, Pill, Screen, styles, Title } from '@/lib/ui';
import { HelpBox } from '@/components/guide';

type Bal = { product_id: string; balance: number; reserved: number };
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
  const { session, employees, products, firms, perms, reload, sync, patch } = useStore();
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
    queueMicrotask(() => {
      load();
      if (product) loadMoves(product);
    });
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
  // §120. ղեկավարը կարող է փակել պահեստի աշխատողի համար
  const shut = (k: string) => me?.role === 'staff' && !!firms.find((f) => f.id === me.firmId)?.closed?.includes(k);
  const mine = products.filter((p) => p.firmId === me.firmId && !p.archived && matches(p.name, filter));
  // հաշվառվողները՝ վերևում, «քիչ է մնացել»-ը՝ ամենավերևում
  const isLow = (p: Product) => !!bal[p.id] && stockLow(p, Number(bal[p.id].balance)) === 'low';
  // ապրանքների էջի 📦-ից եկած ապրանքը՝ ամենավերևում
  const list = [...mine].sort((a, b) => Number(b.id === product) - Number(a.id === product) || Number(isLow(b)) - Number(isLow(a)) || Number(!!bal[b.id]) - Number(!!bal[a.id]));
  const lowCount = mine.filter(isLow).length;
  const undo = async (m: Move, p: Product) => {
    const { error } = await supabase.rpc('undo_stock_move', { p_id: m.id });
    setMsg(error ? error.message : t('✓ Չեղարկված է'));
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
    if (!(q >= 0) || (action !== 'adjust' && !(q > 0))) return setMsg(t('Գրեք քանակը'));
    if (action === 'writeoff' && q > Number(bal[p.id]?.balance ?? 0)) return setMsg(t('Մնացորդից շատ է'));
    setBusy(true);
    const { error } =
      action === 'adjust'
        ? await supabase.rpc('set_actual_stock', { p_product: p.id, p_actual: q, p_note: note.trim() || null })
        : await supabase.from('stock_moves').insert({ firm_id: me.firmId, product_id: p.id, qty: action === 'in' ? q : -q, kind: action, note: note.trim() || null, employee_id: me.id });
    setBusy(false);
    if (error) return setMsg(error.message);
    setQty('');
    setNote('');
    setMsg(action === 'in' && p.categoryAuto !== false ? t('✓ Պահված է · ապրանքը կերևա գնորդներին, երբ ընտրեք կատեգորիան 🏷') : t('✓ Պահված է'));
    await Promise.all([load(), loadMoves(p.id)]);
    sync();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Title sub={canEdit ? t('Մուտք, դուրսգրում, մնացորդ') : t('Միայն դիտում')}>{t('📦 Պահեստ')}</Title>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t('Գույքագրում և շարժ{a}', { a: countOpen ? t(', կա բաց պահանջ') : '' })}
          onPress={() => router.push('/firm/count')}
          hitSlop={8}
          style={{ minHeight: 44, borderRadius: radius.md, borderWidth: 1, borderColor: countOpen ? colors.primary : colors.border, backgroundColor: colors.card, paddingHorizontal: 10, justifyContent: 'center' }}>
          <Text style={{ color: colors.text, fontWeight: '400' }}>{t('📋 Գույքագրում{a}', { a: countOpen ? ' •' : '' })}</Text>
        </Pressable>
      </View>
      <TextInput
        placeholderTextColor={colors.textMuted}
        importantForAutofill="no"
        accessibilityLabel={t("Որոնել ապրանք")}
        placeholder={t("Որոնել ապրանք")}
        value={filter}
        onChangeText={setFilter}
        style={{ minHeight: 46, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, marginVertical: 10, color: colors.text }}
      />
      <HelpBox id="stock" />
      {canEdit ? <ReturnsPanel onDone={() => { sync(); return load(); }} /> : null}
      {/* §195. գլխավորը՝ պահեստի վիճակը. պակասող կա՝ նարնջագույն, չկա՝ բորդո */}
      <View style={{ marginBottom: 8 }}>
        <Focus side={lowCount ? 'warn' : 'firm'} label={t("Պահեստ")} value={lowCount ? t('{lowCount} պակասում է', { lowCount }) : t('{a} ապրանք', { a: mine.length })}
          sub={lowCount ? t('{a} ապրանքից՝ մնացորդը ≤10%', { a: mine.length }) : t('բոլորը բավարար են')} />
      </View>
      <RefreshScroll onRefresh={load} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
        {canEdit && !shut('warehouse_new_product') ? <NewProduct onDone={() => { void load(); sync(); }} /> : null}
        {!Object.keys(bal).length ? (
          <Text style={styles.muted}>{t('Պահեստը դեռ չի հաշվառվում։ Ընտրեք ապրանքը և գրանցեք առաջին մուտքը. դրանից հետո առաքված պատվերները ինքնաբերաբար կհանվեն, իսկ 0-ի դեպքում ապրանքը կդառնա «Չկա»։')}</Text>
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
                      ? `${t('Մնացորդ՝ {a} {u}', { a: n(b.balance), u: t(p.unit ?? '') })}${Number(b.reserved) ? t(' · պատվիրված՝ {a} · ազատ՝ {b}', { a: n(b.reserved), b: n(free) }) : ''}`
                      : t('Չի հաշվառվում')}
                  </Text>
                </View>
                {isLow(p) ? <Pill text={t("🔴 Պակասում է")} tone="warn" /> : b && !p.inStock ? <Pill text={t("Չկա")} tone="warn" /> : null}
                {/* §119. սլաք՝ որ պարզ լինի. սեղմելիս կբացվի (մուտք, դուրսգրում, պատմություն) */}
                <Text style={{ fontSize: 20, color: colors.textMuted, width: 18, textAlign: 'center' }}>{open === p.id ? '⌄' : '›'}</Text>
              </Pressable>
              {open === p.id ? (
                <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
                  {picking ? (
                    <CategoryPicker
                      product={p}
                      onDone={async (saved) => {
                        setPicking(false);
                        if (!saved) return;
                        // պահեստում կա → ապրանքը միանգամից երևում է գնորդներին
                        const turnOn = !p.inStock && Number(bal[p.id]?.balance ?? 0) > 0;
                        if (turnOn) {
                          patch((d) => ({ products: d.products.map((x) => (x.id === p.id ? { ...x, inStock: true } : x)) }));
                          const { error } = await supabase.from('products').update({ in_stock: true }).eq('id', p.id);
                          if (error) {
                            setMsg(t('✓ Կատեգորիան պահված է · {a}', { a: error.message }));
                            return reload();
                          }
                        }
                        setMsg(turnOn ? t('✓ Կատեգորիան պահված է · ապրանքը այժմ երևում է գնորդներին') : t('✓ Կատեգորիան պահված է'));
                        sync();
                      }}
                    />
                  ) : (
                    <Pressable accessibilityRole="button" onPress={() => setPicking(true)} hitSlop={6}>
                      <Text style={{ color: p.categoryAuto !== false ? colors.warnText : colors.primaryText, fontWeight: '400' }}>
                        🏷 {p.categoryAuto !== false ? `${t('Կատեգորիան ընտրված չէ')}${p.category && p.category !== 'Այլ' ? t(' (առաջարկ՝ {a})', { a: t(p.category) }) : ''} · ${t('ընտրել →')}` : `${t(p.category ?? '')} · ${t('փոխել')}`}
                      </Text>
                    </Pressable>
                  )}
                  {canEdit ? (
                    <>
                      <Chips options={tOpts(actions)} value={action} onChange={setAction} />
                      <Field
                        label={action === 'adjust' ? t('Փաստացի կա, {a}', { a: t(p.unit ?? '') }) : t('Քանակ, {a}', { a: t(p.unit ?? '') })}
                        value={qty}
                        onChangeText={(v) => setQty(v.replace(/[^\d.,]/g, ''))}
                        keyboardType="number-pad"
                      />
                      <Field label={t("Նշում (ըստ ցանկության)")} value={note} onChangeText={setNote} placeholder={action === 'writeoff' ? t('Օր.՝ ժամկետանց, կոտրված') : ''} />
                      <Button label={busy ? t('Պահվում է…') : t('Պահել')} disabled={busy || !qty} onPress={() => submit(p)} />
                    </>
                  ) : null}
                  {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primary : colors.warnText }}>{msg}</Text> : null}
                  <Text style={[styles.strong, { fontSize: 14 }]}>{t('Պատմություն')}</Text>
                  {!moves.length ? <Text style={styles.muted}>{t('Դեռ շարժ չկա')}</Text> : null}
                  {moves.map((m) => (
                    <View key={m.id} style={{ flexDirection: 'row', gap: 8 }}>
                      <Text style={[styles.body, { flex: 1 }]}>
                        {t(kindLabel[m.kind])}
                        {m.note && m.note !== 'Գույքագրում' ? <Text style={styles.muted}> · {m.note}</Text> : null}
                      </Text>
                      <Text style={[styles.strong, { color: Number(m.qty) > 0 ? colors.primaryText : colors.text }]}>
                        {Number(m.qty) > 0 ? '+' : ''}
                        {n(m.qty)}
                      </Text>
                      <Text style={styles.muted}>{formatDayTime(m.created_at)}</Text>
                      {canEdit && !shut('warehouse_undo') && (m.kind === 'in' || m.kind === 'writeoff') && !m.undone_at && Date.now() - new Date(m.created_at).getTime() < 48 * 3600000 ? (
                        <Text accessibilityRole="button" style={{ color: colors.warnText, fontWeight: '400' }} onPress={() => void undo(m, p)}>↺</Text>
                      ) : m.undone_at ? <Text style={styles.muted}>{t('չեղարկված')}</Text> : null}
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          );
        })}
        {Object.keys(bal).length ? (
          <Button kind="outline" icon="⬇️" label={t("Excel՝ մնացորդ")}
            onPress={() => exportCsv(t('Պահեստի-մնացորդ'), [[t('Ապրանք'), t('Մնացորդ'), t('Պատվիրված'), t('Միավոր')], ...mine.filter((p) => bal[p.id]).map((p) => [p.name, Number(bal[p.id].balance), Number(bal[p.id].reserved), p.unit])])} />
        ) : null}
      </RefreshScroll>
    </Screen>
  );
}

const UNITS = ['հատ', 'կգ', 'լ', 'տուփ'] as const;

/** §118. ➕ Նոր ապրանք՝ պահեստից (ապրանք + 📥 մուտք մեկ քայլով). առանց գնի՝ գնորդները չեն տեսնում, մենեջերին՝ «դրեք գինը» */
function NewProduct({ onDone }: { onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ name: '', unit: 'հատ' as string, qty: '', price: '', category: [] as string[] });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  if (!open) return <Button kind="outline" icon="➕" label={t("Նոր ապրանք")} onPress={() => { setOpen(true); setMsg(null); }} />;
  const save = async () => {
    setBusy(true);
    const price = num(f.price);
    const { data: pid, error } = await supabase.rpc('warehouse_new_product', { p_name: f.name.trim(), p_unit: f.unit, p_qty: num(f.qty), p_price: price > 0 ? price : null, p_category: f.category[0] ?? null });
    setBusy(false);
    if (error) return setMsg(error.message);
    // երևո՞ւմ է գնորդներին. առանց գնի՝ մենեջերը կդնի, կատեգորիա չկա՝ ընտրել 🏷
    const { data: p } = await supabase.from('products').select('in_stock').eq('id', pid as string).maybeSingle();
    setMsg(p?.in_stock ? t('✓ Մուտք է արված · ապրանքը երևում է գնորդներին')
      : !(price > 0) ? t('✓ Մուտք է արված · մենեջերը կդնի գինը, հետո գնորդները կտեսնեն')
      : t('✓ Մուտք է արված · ընտրեք կատեգորիան 🏷 (ապրանքի վրա), որ գնորդները տեսնեն'));
    setF({ name: '', unit: 'հատ', qty: '', price: '', category: [] });
    onDone();
  };
  return (
    <View style={[styles.card, { gap: 8 }]}>
      <Text style={head()}>{t('Նոր ապրանք')}</Text>
      <Field label={t("Անվանում")} value={f.name} onChangeText={(name) => setF({ ...f, name })} placeholder={t("օր.՝ Կաթ 3.2%, 1 լ")} />
      <Chips options={UNITS.map((u) => ({ value: u, label: t(u) }))} value={f.unit} onChange={(unit) => setF({ ...f, unit })} />
      <Field label={t('Քանակ, {a}', { a: t(f.unit ?? '') })} value={f.qty} onChangeText={(v) => setF({ ...f, qty: v.replace(/[^\d.,]/g, '') })} keyboardType="number-pad" />
      <Field label={t("Գին, ֏ (ըստ ցանկության)")} value={f.price} onChangeText={(v) => setF({ ...f, price: v.replace(/[^\d.,]/g, '') })} keyboardType="number-pad" />
      <CategorySelect value={f.category} onChange={(category) => setF({ ...f, category })} clearable />
      <Text style={[styles.muted, { fontSize: 12 }]}>{t('Առանց գնի ապրանքը գնորդները չեն տեսնի, մինչև մենեջերը գինը չդնի (նրան կգա ծանուցում)։')}</Text>
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="outline" label={t("Փակել")} onPress={() => setOpen(false)} style={{ flex: 1 }} />
        <Button label={busy ? t('Պահվում է…') : t('✓ Մուտք')} disabled={busy || !f.name.trim() || !(num(f.qty) > 0)} onPress={save} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
