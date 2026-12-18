// Ֆիրմայի ապրանքներ (📦 «Ապրանքներ» իրավունքով). ավելացնել, փոխել, նկար, «Չկա», Excel/CSV ներմուծում՝ նախադիտումով
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { Linking, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';

import { CategoryPicker } from '@/components/category-picker';
import { HealthRow, useFirmHealth } from '@/components/health-cert';
import { pickProductPhoto } from '@/lib/media';
import { ProductPhoto } from '@/components/product-photo';
import { SaleBox } from '@/components/sale-box';
import { offPct, priceFree, saleNow, usePriceHours } from '@/lib/prices';
import { supabase } from '@/lib/supabase';
import { pickTable } from '@/components/excel-import';
import { buildPreview, type ImportPreview } from '@/lib/product-import';
import { formatAmd } from '@/lib/rules';
import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { ArchiveButton } from '@/components/archive-kit';
import { colors, radius } from '@/lib/theme';
import { units, type Product, type Unit } from '@/lib/types';
import { Button, Card, Chips, Field, Screen, styles, Title } from '@/lib/ui';
import { HelpBox } from '@/components/guide';

const STOCK_HINT = 'Եթե նշեք քանակը, գնորդները դրանից ավել չեն կարող պատվիրել, իսկ վերջանալուց հետո ապրանքը չի երևա։ 10% մնալիս՝ «⚠️ Խնդիրներ»-ում կտեսնեք «պակասում է»։ Առանց քանակի՝ ապրանքը միշտ երևում է։';

// Նմուշը դրված է կայքում (public/products-template.xlsx)
const TEMPLATE_URL = 'https://aramid-ops.github.io/my-first-project/products-template.xlsx';

type Draft = { id?: string; track: boolean; stockQty: string; /** ձևը բացելիս եղածը. փոխվել է՝ նոր ենք պահում */ stockQty0?: string; name: string; unit: Unit; packNote: string; price: string; minQty: string; step: string; weighed: boolean; inStock: boolean; imageUrl?: string; category?: string; categoryAuto: boolean };
/** §133. միավորի լրիվ անունը (որ «լ»-ն և «մլ»-ն չշփոթվեն) */
const UNIT_FULL: Partial<Record<Unit, string>> = { կգ: 'կիլոգրամ', գ: 'գրամ', լ: 'լիտր', մլ: 'միլիլիտր', մ: 'մետր' };
const empty: Draft = { track: false, stockQty: '', name: '', unit: 'հատ', packNote: '', price: '', minQty: '1', step: '1', weighed: false, inStock: true, categoryAuto: true };
const toDraft = (p: Product): Draft => ({ id: p.id, track: !!p.trackStock, stockQty: '', name: p.name, unit: p.unit, packNote: p.packNote ?? '', price: String(p.nextPrice ?? p.price), minQty: String(p.minQty), step: String(p.step), weighed: !!p.weighed, inStock: p.inStock, imageUrl: p.imageUrl, category: p.category, categoryAuto: p.categoryAuto !== false });

/** Վեբում՝ ուղիղ ներբեռնում (ոչ թե բացում Excel Online-ում), հեռախոսում՝ բրաուզերով */
function downloadTemplate() {
  if (Platform.OS !== 'web') return Linking.openURL(TEMPLATE_URL);
  const a = document.createElement('a');
  a.href = TEMPLATE_URL.replace('https://aramid-ops.github.io', location.origin);
  a.download = 'matakarar-apranqner.xlsx';
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function FirmProducts() {
  const { session, employees, products, saveProduct, perms, reload, patch, sync, categories } = useStore();
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [newCat, setNewCat] = useState<string | null>(null);
  // «միացնել» → պահեստում քանակ չկա → հարցնում ենք քանակը
  const [activate, setActivate] = useState<{ id: string; qty: string } | null>(null);
  // 🏷 կատեգորիայի ընտրություն (thenOn՝ հետո շարունակել միացումը)
  const [catFor, setCatFor] = useState<{ id: string; thenOn: boolean } | null>(null);
  const [filter, setFilter] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const hours = usePriceHours();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const health = useFirmHealth(me?.firmId);
  const openDraft = async (p: Product) => {
    setDraft(toDraft(p));
    if (!p.trackStock) return;
    const { data } = await supabase.rpc('stock_balance');
    const b = ((data ?? []) as { product_id: string; balance: number }[]).find((x) => x.product_id === p.id);
    const q = String(Number(b?.balance ?? 0));
    setDraft((d) => (d?.id === p.id ? { ...d, stockQty: q, stockQty0: q } : d));
  };  // «⚠️ Խնդիրներ» → «Լրացնել»՝ միանգամից ապրանքի ձևը (քանակի դաշտով)
  const { edit } = useLocalSearchParams<{ edit?: string }>();
  useEffect(() => {
    const p = edit ? products.find((x) => x.id === edit) : undefined;
    if (p && me && perms.includes('products')) void Promise.resolve(p).then(openDraft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit]);
  if (!me || !perms.includes('products')) return <Redirect href="/" />;
  const list = products.filter((p) => p.firmId === me.firmId && !p.archived && (matches(p.name, filter) || (p.sku ?? '').toLowerCase().startsWith(filter.trim().toLowerCase())));
  // Կատեգորիաներով խմբավորված (այբբենական, «Այլ»-ը՝ վերջում)
  const groups = Object.entries(
    list.reduce<Record<string, Product[]>>((g, p) => ((g[p.category || t('Այլ')] ??= []).push(p), g), {}),
  ).sort(([a], [b]) => (a === 'Այլ' ? 1 : b === 'Այլ' ? -1 : a.localeCompare(b, 'hy')));
  // ստանդարտ + ֆիրմայի իր (նոր) կատեգորիաները
  const allCats = categories;
  const set = (patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d));
  const num = (v: string) => Number(v.replace(',', '.'));
  // §145, §149. եղած ապրանքի գինը. իջեցնել՝ միշտ (միանգամից), բարձրացնել՝ միայն գների ժամերին
  const editing = draft?.id ? products.find((x) => x.id === draft.id) : undefined;
  const raiseLocked = !!editing && !priceFree(editing) && !hours.openNow && num(draft?.price ?? '') > editing.price;

  const save = async () => {
    if (!draft) return;
    setBusy(true);
    const err = await saveProduct({
      id: draft.id,
      firmId: me.firmId,
      name: draft.name.trim(),
      unit: draft.unit,
      packNote: draft.packNote.trim(),
      price: num(draft.price),
      minQty: num(draft.minQty) || 1,
      step: num(draft.step) || 1,
      weighed: draft.weighed,
      inStock: draft.inStock,
      imageUrl: draft.imageUrl,
      category: draft.category,
      categoryAuto: draft.categoryAuto,
    });
    let stockErr: string | null = null;
    if (!err) {
      const id = draft.id ?? (await supabase.from('products').select('id').eq('firm_id', me.firmId).eq('name', draft.name.trim()).order('created_at', { ascending: false }).limit(1).maybeSingle()).data?.id;
      const was = products.find((x) => x.id === draft.id);
      // քանակը՝ միայն եթե փոխվել է (այլապես ձևը բացելուց հետո առաքվածը չի «վերադառնա»)
      const changed = draft.track !== !!was?.trackStock || (draft.track && draft.stockQty !== draft.stockQty0);
      if (id && changed) stockErr = await setStock(id, draft.track ? num(draft.stockQty) : null);
      // §145. ⏳ նոր գինը չեղարկել՝ վերադարձրել է ընթացիկ գինը
      if (was?.nextPrice != null && num(draft.price) === was.price) {
        const { error } = await supabase.from('products').update({ next_price: null }).eq('id', was.id);
        stockErr = stockErr ?? error?.message ?? null;
      }
      sync();
    }
    setBusy(false);
    if (err || stockErr) return setMsg(err ?? stockErr);
    const amount = draft.track ? ` · ${+num(draft.stockQty).toFixed(3)} ${t(draft.unit ?? '')}` : '';
    const seen = draft.inStock && (!draft.categoryAuto || (draft.category ?? t('Այլ')) !== 'Այլ') && (!draft.track || num(draft.stockQty) > 0);
    setMsg(`✓ ${draft.name.trim()}${amount} · ${seen ? t('գնորդները տեսնում են') : t('պահված է, բայց գնորդները դեռ չեն տեսնում (ընտրեք կատեգորիան 🏷 / միացրեք «Կա»)')}`);
    setDraft(null);
  };



  // §103. քանակ (null՝ «Կա» առանց քանակի)՝ մեկ ֆունկցիայով, «Ապրանքներ» իրավունքով
  const setStock = async (productId: string, qty: number | null) => {
    const { error } = await supabase.rpc('set_product_stock', { p_product: productId, p_qty: qty });
    await reload();   // մնացորդը և «Կա»-ն պետք են միանգամից
    return error?.message ?? null;
  };

  // 1) ընտրել ֆայլ → 2) նախադիտում → 3) հաստատել
  const pickFile = async () => {
    setMsg(null);
    try {
      const table = await pickTable();
      if (!table) return;
      setPreview(buildPreview(table as unknown[][], products.filter((p) => p.firmId === me.firmId), categories));
    } catch {
      setMsg(t('Ֆայլը չհաջողվեց կարդալ։ Պահեք .xlsx կամ .csv ձևաչափով (ներբեռնեք նմուշը)'));
    }
  };

  const runImport = async () => {
    if (!preview) return;
    setBusy(true);
    let ok = 0;
    const errors = [...preview.errors];
    for (const r of preview.rows) {
      const err = await saveProduct({
        id: r.existing?.id,
        firmId: me.firmId,
        name: r.name,
        unit: r.unit,
        price: r.price,
        minQty: r.minQty,
        step: r.step,
        packNote: r.packNote || r.existing?.packNote || '',
        weighed: r.existing?.weighed ?? (r.unit === 'կգ' || r.unit === 'գ'),
        inStock: r.existing?.inStock ?? true, // նորը՝ միանգամից «Կա» (§103)
        imageUrl: r.existing?.imageUrl,
        category: r.category ?? r.existing?.category,
        categoryAuto: r.category ? false : r.existing?.categoryAuto ?? true,
      });
      const id = !err && r.stock !== undefined
        ? r.existing?.id ?? (await supabase.from('products').select('id').eq('firm_id', me.firmId).eq('name', r.name).limit(1).maybeSingle()).data?.id
        : undefined;
      const stockErr = id ? (await supabase.rpc('set_product_stock', { p_product: id, p_qty: r.stock! })).error?.message : null;
      if (err || stockErr) errors.push(`${r.name}: ${err ?? stockErr}`);
      else ok++;
    }
    setBusy(false);
    setPreview(null);
    reload();
    setMsg(`${t('✓ Ներմուծված է՝ {n}', { n: ok })}${errors.length ? t(' · չներմուծված՝ {n}', { n: errors.length }) : ''}`);
  };

  // Անջատել՝ միշտ; միացնել՝ եթե պահեստում կա, այլապես հարցնում ենք քանակը
  // Քայլեր՝ 1) կատեգորիան ընտրված է 2) պահեստում կա քանակ → «Կա»
  const toggleStock = async (p: Product, on: boolean) => {
    setMsg(null);
    setActivate(null);
    if (on && p.categoryAuto !== false) return setCatFor({ id: p.id, thenOn: true });
    // միայն վիճակը (ոչ թե ամբողջ տողը, որ թարմ ընտրված կատեգորիան չփոխվի); էկրանը՝ միանգամից (SPEC §87)
    patch((d) => ({ products: d.products.map((x) => (x.id === p.id ? { ...x, inStock: on } : x)) }));
    const { error } = await supabase.from('products').update({ in_stock: on }).eq('id', p.id);
    if (error && on && error.message.includes('պահեստում')) setActivate({ id: p.id, qty: '' });
    else if (error && on && error.message.includes('կատեգորիան')) setCatFor({ id: p.id, thenOn: true });
    else setMsg(error?.message ?? null);
    if (error) reload();
    else sync();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t('{a} ապրանք', { a: list.length })}>{t('Ապրանքներ')}</Title>
      </View>

      {preview ? (
        <ScrollView contentContainerStyle={{ gap: 10, paddingBottom: 40 }}>
          <Card style={{ gap: 6 }}>
            <Text style={head()}>{t('Նախադիտում')}</Text>
            <Text style={styles.body}>{t('🆕 Նոր ապրանք՝ {a}', { a: preview.added.length })}</Text>
            <Text style={styles.body}>{t('🔄 Թարմացվող՝ {a}', { a: preview.updated.length })}</Text>
            {preview.priceChanges.length ? <Text style={[styles.body, { color: colors.warnText }]}>{t('💰 {a} ապրանքի գինը կփոխվի', { a: preview.priceChanges.length })}</Text> : null}
            {preview.added.length ? <Text style={styles.muted}>{t('Նոր ապրանքները միանգամից «Կա» են։ «Քանակ» սյունը լրացրածները՝ քանակով. {STOCK_HINT}', { STOCK_HINT })}</Text> : null}
            {preview.newCategories.length ? <Text style={styles.body}>{t('🏷 Ցանկում չկա՝ {a}. այդ ապրանքների կատեգորիան կընտրեք 🏷-ով', { a: preview.newCategories.join(', ') })}</Text> : null}
            {preview.errors.length ? <Text style={[styles.body, { color: colors.warnText }]}>{t('⚠️ Սխալ տողեր՝ {a} (չեն ներմուծվի)', { a: preview.errors.length })}</Text> : null}
          </Card>
          {preview.priceChanges.length ? (
            <Card style={{ gap: 4 }}>
              <Text style={head()}>{t('Գների փոփոխություն')}</Text>
              {preview.priceChanges.map((c) => (
                <Text key={c.name} style={styles.body}>
                  {c.name}՝ {formatAmd(c.from)} → <Text style={{ fontWeight: '400', color: c.to > c.from ? colors.warnText : colors.primaryText }}>{formatAmd(c.to)}</Text>
                </Text>
              ))}
            </Card>
          ) : null}
          {preview.added.length ? (
            <Card style={{ gap: 4 }}>
              <Text style={head()}>{t('Նոր ապրանքներ')}</Text>
              {preview.added.map((r) => (
                <Text key={r.line} style={styles.body}>{r.name} · {formatAmd(r.price)} / {t(r.unit ?? '')}</Text>
              ))}
            </Card>
          ) : null}
          {preview.errors.length ? (
            <Card style={{ gap: 4 }}>
              <Text style={head()}>{t('Սխալներ')}</Text>
              {preview.errors.map((e) => (
                <Text key={e} style={[styles.body, { color: colors.warnText }]}>{e}</Text>
              ))}
            </Card>
          ) : null}
          <Button label={busy ? t('Ներմուծվում է…') : t('✓ Հաստատել ({a})', { a: preview.rows.length })} disabled={busy || !preview.rows.length} onPress={runImport} />
          <Button kind="outline" label={t("Չեղարկել")} onPress={() => setPreview(null)} />
        </ScrollView>
      ) : draft ? (
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
          <Card style={{ gap: 12 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Ընտրել նկար")}
              onPress={async () => {
                const r = await pickProductPhoto(me.firmId);
                if (r.url) set({ imageUrl: r.url });
                setMsg(r.error ?? r.warn ?? null);
              }}
              style={{ alignSelf: 'flex-start', width: 96, height: 96, borderRadius: radius.md, backgroundColor: colors.muteBg, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
              {draft.imageUrl ? <ProductPhoto uri={draft.imageUrl} width={96} height={96} radius={radius.md} /> : <Text style={styles.muted}>{t('+ Նկար')}</Text>}
            </Pressable>
            <Text style={styles.muted}>{t('💡 Նկարեք սպիտակ կամ միագույն ֆոնի վրա')}</Text>
            <Field label={t('Անվանում')} value={draft.name} onChangeText={(v) => set({ name: v })} />
            <Text style={styles.muted}>
              {t('Կատեգորիա')}{draft.categoryAuto && draft.category && draft.category !== 'Այլ' ? t(' · առաջարկ՝ {a} (ընտրեք, որ ապրանքը կարողանա երևալ)', { a: draft.category }) : draft.categoryAuto ? t(' · ընտրեք, որ ապրանքը կարողանա երևալ') : ''}
            </Text>
            <Chips
              options={allCats.map((c) => ({ value: c, label: c }))}
              value={newCat !== null ? '__new' : draft.categoryAuto ? '' : draft.category ?? ''}
              onChange={(v) => {
                setNewCat(v === '__new' ? '' : null);
                if (v !== '__new') set({ category: v, categoryAuto: false });
              }}
            />
            <Text style={styles.muted}>{t('Չգտա՞ք հարմարը՝ ընտրեք «Այլ», մենք կավելացնենք նոր կատեգորիա։')}</Text>
            <Text style={styles.muted}>{t('Միավոր')}</Text>
            <Chips options={units.map((u) => ({ value: u, label: UNIT_FULL[u] ? `${t(u)} (${t(UNIT_FULL[u])})` : t(u) }))} value={draft.unit} onChange={(u) => set({ unit: u, weighed: u === 'կգ' || u === 'գ' ? true : draft.weighed })} />
            <Field label={t('Գին մեկ {a}-ի համար, ֏', { a: t(draft.unit ?? '') })} value={draft.price} onChangeText={(v) => set({ price: v.replace(/[^\d.,]/g, '') })} keyboardType="number-pad" />
            {editing && !priceFree(editing) ? (
              <Text style={[styles.muted, { fontSize: 12, color: raiseLocked ? colors.warnText : colors.textMuted }]}>
                {editing.nextPrice != null ? t('⏳ Նոր գինը՝ {a}, գնորդները կտեսնեն {b}:00-ին։ ', { a: formatAmd(editing.nextPrice), b: hours.apply }) : ''}
                {t('▼ Իջեցնել՝ ցանկացած ժամի, միանում է միանգամից։ ▲ Բարձրացնել՝ {a}:00–{b}:00, գնորդները կտեսնեն {c}:00-ին', { a: hours.open, b: hours.close, c: hours.apply })}
                {raiseLocked ? t(' (հիմա՝ ոչ)։') : '։'}
              </Text>
            ) : null}
            <StockChoice track={draft.track} qty={draft.stockQty} unit={t(draft.unit ?? '')} onChange={(track, stockQty) => set({ track, stockQty })} />
            {/* §133. քանակի դաշտերը՝ պարզ բառերով և ընտրված միավորով */}
            <Field label={t("Ինչպե՞ս է փաթեթավորված (պարտադիր չէ)")} value={draft.packNote} onChangeText={(v) => set({ packNote: v })} placeholder={t("օր.՝ 1 տուփ = 12 շիշ × 1 լ")} />
            <Text style={[styles.muted, { marginTop: -6 }]}>{t('Միայն տեղեկություն է գնորդի համար։ Կարող եք թողնել դատարկ')}</Text>
            <Field label={t('Ամենաքիչը քանի՞ {a} կարող է պատվիրել գնորդը', { a: t(draft.unit ?? '') })} value={draft.minQty} onChangeText={(v) => set({ minQty: v.replace(/[^\d.,]/g, '') })} keyboardType="decimal-pad" />
            <Field label={t('Քանի՞ {a}-ով կարող է ավելացնել', { a: t(draft.unit ?? '') })} value={draft.step} onChangeText={(v) => set({ step: v.replace(/[^\d.,]/g, '') })} keyboardType="decimal-pad" />
            {num(draft.minQty) > 0 && num(draft.step) > 0 ? (
              <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.md, padding: 10, gap: 2 }}>
                <Text style={[styles.body, { fontWeight: '400' }]}>
                  {t('👉 Գնորդը կկարողանա պատվիրել՝')} {[0, 1, 2].map((k) => `${+(num(draft.minQty) + k * num(draft.step)).toFixed(3)} ${t(draft.unit ?? '')}`).join(', ')}…
                </Text>
                <Text style={[styles.muted, { fontSize: 12 }]}>{t('Օրինակ. եթե ամենաքիչը 10 է, իսկ ավելանում է 5-ով, գնորդը կպատվիրի 10, 15, 20 {a}', { a: t(draft.unit ?? '') })}</Text>
              </View>
            ) : null}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.body}>{t('Կշռվող (իրական քաշը՝ առաքելիս)')}</Text>
              <Switch value={draft.weighed} onValueChange={(v) => set({ weighed: v })} />
            </View>
          </Card>
          {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
          <Button label={busy ? t('Պահվում է…') : t('Պահել')} disabled={busy || !draft.name.trim() || !num(draft.price) || (draft.track && !draft.stockQty.trim())} onPress={save} />
          {editing ? <SaleBox p={editing} onDone={(m) => { setMsg(m); sync(); }} /> : null}
          <Button kind="outline" label={t("Չեղարկել")} onPress={() => setDraft(null)} />
          {draft.id ? (
            <View style={{ alignItems: 'center', paddingVertical: 8 }}>
              <ArchiveButton kind="product" refId={draft.id} title={t('🗄 Արխիվացնել՝ {a}', { a: draft.name })} />
            </View>
          ) : null}
        </ScrollView>
      ) : (
        <>
          <HelpBox id="products" />
          <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
            <Button label={t("+ Նոր ապրանք")} onPress={() => { setMsg(null); setNewCat(null); setDraft({ ...empty }); }} style={{ flex: 1 }} />
            <Button kind="outline" label={t("📊 Ներմուծել Excel-ից")} onPress={pickFile} style={{ flex: 1 }} />
          </View>
          <Pressable accessibilityRole="button" onPress={downloadTemplate} hitSlop={8} style={{ marginBottom: 10 }}>
            <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('📥 Ներբեռնել նմուշը (Excel)')}</Text>
          </Pressable>
          <TextInput placeholderTextColor={colors.textMuted} importantForAutofill="no"
            accessibilityLabel={t("Որոնել ապրանք")}
            placeholder={t("Որոնել ապրանք կամ արտիկուլ")}
            value={filter}
            onChangeText={setFilter}
            style={{ minHeight: 46, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, marginBottom: 10, color: colors.text }}
          />
          {msg ? <Text style={{ color: colors.primaryText, marginBottom: 8 }}>{msg}</Text> : null}
          <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
            {!list.length ? <Text style={styles.muted}>{t('Ապրանք չկա')}</Text> : null}
            {groups.map(([cat, items]) => (
              <View key={cat} style={{ gap: 8 }}>
                <Text style={[styles.strong, { fontSize: 15, marginTop: 6 }]}>
                  {t(cat)} <Text style={styles.muted}>· {items.length}</Text>
                </Text>
                {items.map((p) => (
                  <View key={p.id} style={[styles.card, { gap: 8 }]}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                      <Pressable accessibilityRole="button" onPress={() => { setMsg(null); setNewCat(null); setActivate(null); setCatFor(null); openDraft(p); }}
                        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: p.inStock ? 1 : 0.6 }}>
                        {p.imageUrl ? <ProductPhoto uri={p.imageUrl} width={44} height={44} radius={10} off={offPct(saleNow(p) ?? p.price, p.price)} /> : <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: colors.muteBg }} />}
                        <View style={{ flex: 1 }}>
                          <Text style={styles.body}>{p.name}</Text>
                          <Text style={styles.muted}>
                            {p.sku ? `${p.sku} · ` : ''}
                            {formatAmd(saleNow(p) ?? p.price)} / {t(p.unit ?? '')} · min {p.minQty}
                            {saleNow(p) ? ` · 🏷 −${offPct(saleNow(p)!, p.price)}%` : ''}
                            {p.nextPrice != null ? t(' · ⏳ {a}՝ {b}:00-ին', { a: formatAmd(p.nextPrice), b: hours.apply }) : ''}
                          </Text>
                        </View>
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel={t('Կատեգորիա՝ {a}', { a: p.name })} onPress={() => { setActivate(null); setCatFor(catFor?.id === p.id ? null : { id: p.id, thenOn: false }); }} hitSlop={6}
                        style={{ paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: p.categoryAuto !== false ? colors.warnText : colors.border }}>
                        <Text style={{ fontSize: 13 }}>{p.categoryAuto !== false ? '🏷?' : '🏷'}</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" accessibilityLabel={t('Պահեստ՝ {a}', { a: p.name })} onPress={() => router.push(`/firm/stock?product=${p.id}`)} hitSlop={6}
                        style={{ paddingHorizontal: 8, paddingVertical: 6, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.border }}>
                        <Text style={{ fontSize: 13 }}>📦</Text>
                      </Pressable>
                      <View style={{ alignItems: 'center' }}>
                        <Switch value={p.inStock} onValueChange={(v) => toggleStock(p, v)} accessibilityLabel={`${p.name}՝ ${p.inStock ? t('Կա') : t('Չկա')}`} />
                        <Text style={{ fontSize: 11, color: p.inStock ? colors.primaryText : colors.textMuted }}>{p.inStock ? t('Կա') : t('Չկա')}</Text>
                      </View>
                    </View>
                    <HealthRow productId={p.id} firmId={me.firmId} h={health.map[p.id]} onChange={health.reload} />
                    {catFor?.id === p.id ? (
                      <CategoryPicker
                        product={p}
                        onDone={(saved) => {
                          const then = catFor.thenOn;
                          setCatFor(null);
                          if (saved && then) toggleStock({ ...p, categoryAuto: false }, true);
                        }}
                      />
                    ) : null}
                    {activate?.id === p.id ? (
                      <View style={{ gap: 8, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
                        <Text style={styles.body}>{t('📦 Որ ապրանքը երևա գնորդներին, նշեք՝ քանի՞ {a} կա պահեստում', { a: t(p.unit ?? '') })}</Text>
                        <View style={{ flexDirection: 'row', gap: 8 }}>
                          <TextInput placeholderTextColor={colors.textMuted} importantForAutofill="no" accessibilityLabel={t("Քանակ պահեստում")} placeholder={t('Քանակ, {a}', { a: t(p.unit ?? '') })} value={activate.qty}
                            onChangeText={(v) => setActivate({ ...activate, qty: v.replace(/[^\d.,]/g, '') })} keyboardType="number-pad"
                            style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }} />
                          <Button label={t("Միացնել")} disabled={!(num(activate.qty) > 0)} onPress={async () => { const e = await setStock(p.id, num(activate.qty)); setMsg(e); if (!e) setActivate(null); }} />
                          <Button kind="outline" label="✕" onPress={() => setActivate(null)} />
                        </View>
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>
        </>
      )}
    </Screen>
  );
}

/** §103, §149. «✅ Կա» (առանց քանակի) կամ «📦 Կա, քանակով» + ընտրվածի կարճ բացատրությունը տակը */
function StockChoice({ track, qty, unit, onChange }: { track: boolean; qty: string; unit: string; onChange: (track: boolean, qty: string) => void }) {
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.muted}>{t('Պահեստ')}</Text>
      <Chips options={[{ value: 'free', label: t('✅ Կա') }, { value: 'qty', label: t('📦 Կա, քանակով') }]} value={track ? 'qty' : 'free'} onChange={(v) => onChange(v === 'qty', qty)} />
      <Text style={[styles.muted, { fontSize: 12 }]}>
        {track
          ? t('Գնորդը կտեսնի՝ կա, թե չկա, և ձեր ունեցածից ավել չի կարող պատվիրել։ Վերջանալիս ապրանքը կթաքնվի։')
          : t('Գնորդը միշտ կտեսնի ապրանքը, բայց չի իմանա քանակը և կարող է պատվիրել ձեր ունեցածից շատ։')}
      </Text>
      {track ? (
        <Field label={t('Քանի՞ {unit} կա պահեստում', { unit })} value={qty} onChangeText={(v) => onChange(true, v.replace(/[^\d.,]/g, ''))} keyboardType="number-pad" placeholder={t("օր.՝ 120")} />
      ) : null}
    </View>
  );
}
