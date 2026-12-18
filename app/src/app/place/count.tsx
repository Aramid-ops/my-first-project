// 📋 Գույքագրում (SPEC §39, §46). փաստացի → (ծախս՝ հաշվետար) → սպասվող և տարբերություն (+/−) քանակով և գումարով → «✓ Փակել»
// Սպասվող = նախորդ փակված գույքագրում + մուտքեր − ելքեր/վերադարձ/թափոն − ծախս; առաջինը՝ սկզբնակետ
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { ExcelImport } from '@/components/excel-import';
import { xnum, type Col } from '@/lib/excel';
import { exportCsv } from '@/lib/export';
import { formatAmd, formatTime } from '@/lib/rules';
import { fuzzyMatch } from '@/lib/search';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';

const COUNT_COLS: Col[] = [
  { key: 'name', label: 'Ապրանք', alias: ['անվանում', 'name'], required: true },
  { key: 'unit', label: 'Միավոր', alias: ['unit'] },
  { key: 'actual', label: 'Փաստացի', alias: ['actual', 'քանակ'], num: true, fill: true },
];
type Line = { key: string; product_id: string | null; name: string; unit: string | null; actual?: number | string; expense?: number; base?: number; price?: number | null };
type Count = { id: string; status: 'open' | 'saved' | 'closed'; lines: Line[]; created_at: string; closed_at: string | null };
const num = (v: unknown) => (v === '' || v == null ? NaN : Number(String(v).replace(',', '.')));

export default function StockCount() {
  const { place: placeId, id } = useLocalSearchParams<{ place: string; id?: string }>();
  const { shops } = useStore();
  const place = shops.find((s) => s.id === placeId);
  const [count, setCount] = useState<Count | null>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const [exp, setExp] = useState<Record<string, string>>({});
  const [role, setRole] = useState<string | null>(null);
  const [extra, setExtra] = useState({ name: '', qty: '', unit: 'կգ' });
  const [unitOpen, setUnitOpen] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async (cid?: string) => {
    if (!placeId) return;
    if (cid) {
      const { data } = await supabase.from('stock_counts').select('*').eq('id', cid).maybeSingle();
      if (data) { setCount(data as Count); setLines((data as Count).lines); }
    } else {
      const { data } = await supabase.rpc('count_template', { p_place: placeId });
      setLines(((data ?? []) as Line[]).map((l) => ({ ...l, actual: '' })));
    }
  }, [placeId]);
  useEffect(() => {
    queueMicrotask(() => load(id));
  }, [load, id]);
  useEffect(() => {
    if (place?.businessId) supabase.rpc('business_role', { b: place.businessId }).then(({ data }) => setRole((data as string) ?? null));
  }, [place?.businessId]);

  if (!place) return <Screen><Text style={styles.muted}>{t('Բեռնվում է…')}</Text></Screen>;
  const closed = count?.status === 'closed';
  const saved = !!count && count.status === 'saved';
  const canExpense = saved && (role === 'owner' || role === 'accountant' || !place.businessId);
  const canClose = saved && (role === 'accountant' || role === 'owner' || !place.businessId);
  const rows = lines.map((l) => {
    const actual = num(l.actual);
    const expense = num(exp[l.key] ?? l.expense ?? 0) || 0;
    const expected = l.base != null ? Number(l.base) - expense : NaN;
    const diff = actual - expected;
    return { ...l, actualN: actual, expense, expected, diff, amount: diff * Number(l.price ?? 0) };
  });
  const totalAmount = rows.reduce((s, r) => s + (Number.isFinite(r.amount) ? r.amount : 0), 0);
  const save = async () => {
    const { data, error } = await supabase.rpc('save_count', { p_place: placeId, p_count: count?.id ?? null, p_lines: lines.filter((l) => !Number.isNaN(num(l.actual))) });
    if (error) return setMsg({ ok: false, text: error.message });
    setMsg({ ok: true, text: t('Պահպանված է ✓ Հաշվետարը կստուգի և կփակի') });
    router.setParams({ id: String(data) });
    load(String(data));
  };
  // §110. նոր ապրանք. գրելիս՝ ցուցակում եղած նման անունները (տառասխալով), նույնը երկրորդ անգամ չի ավելանում
  const typed = extra.name.trim();
  const hits = typed.length >= 2 ? lines.filter((l) => fuzzyMatch(l.name, typed)).slice(0, 4) : [];
  const pickLine = (key: string) => {
    const l = lines.find((x) => x.key === key);
    if (extra.qty.trim()) setLines(lines.map((x) => (x.key === key ? { ...x, actual: extra.qty.trim() } : x)));
    else setMsg({ ok: true, text: t('«{a}» արդեն ցուցակում է. քանակը գրեք վերևում', { a: l?.name ?? '' }) });
    setExtra({ name: '', qty: '', unit: extra.unit });
    setUnitOpen(false);
  };
  const addExtra = () => {
    const same = lines.find((x) => x.key === typed.toLowerCase());
    if (same) return pickLine(same.key);
    setLines([...lines, { key: typed.toLowerCase(), product_id: null, name: typed, unit: extra.unit, actual: extra.qty.trim() }]);
    setExtra({ name: '', qty: '', unit: extra.unit });
    setUnitOpen(false);
  };
  const input = { minHeight: 40, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 8, backgroundColor: colors.card, color: colors.text, width: 72, textAlign: 'right' } as const;

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace(`/place/${placeId}`))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={count ? `${formatTime(count.created_at)} · ${closed ? t('✓ փակված') : t('սպասում է հաշվետարին')}` : t('Գրեք փաստացի մնացորդը')}>{t('📋 Գույքագրում · {a}', { a: place.name })}</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 32 }}>
        {msg ? <Text style={{ color: msg.ok ? colors.primary : colors.warnText }}>{msg.text}</Text> : null}
        {!lines.length ? <Text style={styles.muted}>{t('Ցանկը դատարկ է. ավելացրեք ապրանքները ներքևում։')}</Text> : null}
        {rows.map((r, i) => (
          <View key={r.key} style={[styles.card, { gap: 6, paddingVertical: 10 }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={[styles.body, { flex: 1 }]}>{r.name} <Text style={styles.muted}>{t(r.unit ?? '')}</Text></Text>
              {closed ? <Text style={styles.strong}>{r.actualN}</Text> : (
                <TextInput accessibilityLabel={t('Փաստացի՝ {a}', { a: r.name })} placeholder={t("Քանակ")} placeholderTextColor={colors.textMuted} keyboardType="decimal-pad" value={String(r.actual ?? '')}
                  onChangeText={(v) => setLines(lines.map((x, j) => (j === i ? { ...x, actual: v } : x)))} style={input} />
              )}
            </View>
            {Number.isFinite(r.expected) && Number.isFinite(r.actualN) ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <Text style={styles.muted}>{t('սպասվող {a}', { a: Math.round(r.expected * 100) / 100 })}</Text>
                {canExpense ? (
                  <>
                    <Text style={styles.muted}>{t('· ծախս')}</Text>
                    <TextInput accessibilityLabel={t('Ծախս՝ {a}', { a: r.name })} keyboardType="decimal-pad" value={exp[r.key] ?? String(r.expense || '')} placeholder="0" placeholderTextColor={colors.textMuted}
                      onChangeText={(v) => setExp({ ...exp, [r.key]: v })} style={[input, { width: 60, minHeight: 32 }]} />
                  </>
                ) : r.expense ? <Text style={styles.muted}>{t('· ծախս {a}', { a: r.expense })}</Text> : null}
                <Text style={[styles.strong, { marginLeft: 'auto', color: Math.abs(r.diff) < 1e-9 ? colors.primary : r.diff < 0 ? colors.warnText : colors.infoText }]}>
                  {Math.abs(r.diff) < 1e-9 ? '✓ 0' : `${r.diff > 0 ? '+' : ''}${Math.round(r.diff * 100) / 100}`}{r.price && Math.abs(r.diff) >= 1e-9 ? ` · ${r.diff > 0 ? '+' : '−'}${formatAmd(Math.abs(r.amount))}` : ''}
                </Text>
              </View>
            ) : null}
          </View>
        ))}

        {!closed ? (
          <Card style={{ gap: 8 }}>
            <ExcelImport name={t('Գույքագրում-{a}', { a: place.name })} cols={COUNT_COLS} hint={t("Ներբեռնեք ցանկը, գրեք «Փաստացի» սյունում և բեռնեք։ Հետո՝ «💾 Պահպանել»")}
              template={lines.map((l) => [l.name, l.unit, ''])}
              onImport={async (rows) => {
                const next = [...lines];
                for (const r of rows) {
                  const i = next.findIndex((l) => l.name.toLowerCase() === r.name.toLowerCase());
                  if (i >= 0) next[i] = { ...next[i], actual: String(xnum(r.actual)) };
                  else next.push({ key: r.name.toLowerCase(), product_id: null, name: r.name, unit: r.unit || null, actual: String(xnum(r.actual)) });
                }
                setLines(next);
                return null;
              }} />
            <Text style={head()}>{t('Նոր ապրանք')}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Նոր ապրանք")} placeholder={t("Ապրանքի անունը")} value={extra.name} onChangeText={(v) => setExtra({ ...extra, name: v })} style={[input, { flex: 1, width: undefined, textAlign: 'left' }]} />
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Քանակ")} placeholder={t("Քանակ")} keyboardType="decimal-pad" value={extra.qty} onChangeText={(v) => setExtra({ ...extra, qty: v })} style={input} />
              <Pressable accessibilityRole="button" accessibilityLabel={t("Միավոր")} onPress={() => setUnitOpen(!unitOpen)} style={[input, { width: 64, justifyContent: 'center', alignItems: 'center' }]}>
                <Text style={styles.body}>{t(extra.unit ?? '')} ▾</Text>
              </Pressable>
            </View>
            {unitOpen ? (
              <View style={{ flexDirection: 'row', gap: 6, alignSelf: 'flex-end' }}>
                {['հատ', 'կգ', 'լ', 'տուփ'].map((u) => (
                  <Pressable key={u} accessibilityRole="button" onPress={() => { setExtra({ ...extra, unit: u }); setUnitOpen(false); }}
                    style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: radius.sm, borderWidth: 1, borderColor: u === extra.unit ? colors.dark : colors.borderStrong, backgroundColor: u === extra.unit ? colors.dark : colors.card }}>
                    <Text style={{ color: u === extra.unit ? '#fff' : colors.text, fontWeight: '400' }}>{u}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {hits.map((l) => (
              <Pressable key={l.key} accessibilityRole="button" onPress={() => pickLine(l.key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 10, borderRadius: radius.sm, backgroundColor: colors.primarySoft }}>
                <Text style={[styles.body, { flex: 1, fontWeight: '400' }]}>{l.name} <Text style={styles.muted}>{t(l.unit ?? '')}</Text></Text>
                <Text style={styles.muted}>{t('ցուցակում կա ›')}</Text>
              </Pressable>
            ))}
            <Button label={t("+ Ավելացնել")} disabled={!typed} onPress={addExtra} />
          </Card>
        ) : null}

        {saved || closed ? (
          <Card style={{ gap: 4 }}>
            <Text style={[styles.strong, { fontSize: 17, color: totalAmount < 0 ? colors.warnText : colors.text }]}>{t('Տարբերություն՝')} {totalAmount > 0 ? '+' : totalAmount < 0 ? '−' : ''}{formatAmd(Math.abs(Math.round(totalAmount)))}</Text>
            <Text style={styles.muted}>{t('Գումարը՝ վերջին գնման գնով։ Առաջին գույքագրումը սկզբնակետ է (տարբերություն չկա)։')}</Text>
          </Card>
        ) : null}

        {!closed ? <Button kind="dark" label={t("💾 Պահպանել")} disabled={!lines.some((l) => !Number.isNaN(num(l.actual)))} onPress={save} /> : null}
        {canExpense && Object.keys(exp).length ? (
          <Button kind="outline" label={t("Պահպանել ծախսը")}
            onPress={async () => {
              const { error } = await supabase.rpc('set_count_expense', { p_count: count!.id, p_expense: Object.fromEntries(Object.entries(exp).map(([k, v]) => [k, Number(v.replace(',', '.')) || 0])) });
              setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('Ծախսը պահված է ✓') });
              if (!error) { setExp({}); load(count!.id); }
            }} />
        ) : null}
        {canClose ? (
          <Button label={t("✓ Փակել")} onPress={async () => {
            const { error } = await supabase.rpc('close_count', { p_count: count!.id });
            setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('Փակված է ✓ Արդյունքն ուղարկվեց տնօրենին և կետին') });
            if (!error) load(count!.id);
          }} />
        ) : null}
        {saved || closed ? (
          <Button kind="outline" label="⬇️ Excel" onPress={() => exportCsv(`Գույքագրում-${place.name}-${(count?.created_at ?? '').slice(0, 10)}`, [
            [t('Ապրանք'), t('Միավոր'), t('Փաստացի'), t('Սպասվող'), t('Ծախս'), t('Տարբերություն'), t('Գին'), t('Գումար')],
            ...rows.map((r) => [r.name, r.unit, r.actualN, Math.round(r.expected * 100) / 100, r.expense, Math.round(r.diff * 100) / 100, r.price, Math.round(r.amount)]),
          ])} />
        ) : null}
      </ScrollView>
    </Screen>
  );
}
