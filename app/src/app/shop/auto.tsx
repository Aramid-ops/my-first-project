// SPEC §68. 🔁 Ավտոմատ պատվերներ (գնորդ). ամեն մատակարարի մոտ՝ առավելագույնը 2։
// Վերջնաժամից 30 րոպե առաջ՝ հիշեցում, վերջնաժամին՝ ինքն է գնում մենեջերին։ Այս անգամ՝ «✏️ Փոխել» կամ «⏭ Բաց թողնել»։
// /shop/auto?order=<id>՝ նոր ավտոմատ պատվեր այդ պատվերից։
import { t } from '@/lib/i18n';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Field, Screen, styles, Title } from '@/lib/ui';

type Item = { product_id: string; qty: number };
type Auto = { id: string; firm_id: string; name: string; items: Item[]; days: number[]; active: boolean; paused_until: string | null };
type Next = { delivery: string; send_at: string; status: 'planned' | 'skipped' | 'sent' | 'failed'; items: Item[] | null };
type Draft = { id: string | null; firmId: string; name: string; days: number[]; qty: Record<string, string>; thisTime?: boolean };

const WD = ['', 'Երկ', 'Երք', 'Չրք', 'Հնգ', 'Ուրբ', 'Շբթ', 'Կիր'];
const ALL = [1, 2, 3, 4, 5, 6, 7];
const dm = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;
const num = (v: string) => Number(v.replace(',', '.'));

export default function AutoOrders() {
  // ?firm=<id>՝ մատակարարի էջից (SPEC §74). միայն այդ մատակարարի ավտոմատները
  const { order: fromOrder, firm: onlyFirm } = useLocalSearchParams<{ order?: string; firm?: string }>();
  const { session, firms, links, lines, products, orders } = useStore();
  const shopId = session?.kind === 'shop' ? session.shopId : undefined;
  const [list, setList] = useState<Auto[]>([]);
  const [next, setNext] = useState<Record<string, Next | null>>({});
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pause, setPause] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    const { data } = await supabase.from('auto_orders').select('id, firm_id, name, items, days, active, paused_until').order('created_at');
    const autos = (data ?? []) as Auto[];
    const ups = await Promise.all(autos.map((a) => supabase.rpc('auto_order_upcoming', { p_id: a.id })));
    return { autos, next: Object.fromEntries(autos.map((a, i) => [a.id, ((ups[i].data ?? []) as Next[])[0] ?? null])) };
  }, []);
  const apply = useCallback((r: Awaited<ReturnType<typeof fetchAll>>) => {
    setList(r.autos);
    setNext(r.next);
  }, []);
  const load = useCallback(async () => apply(await fetchAll()), [apply, fetchAll]);

  useEffect(() => {
    let live = true;
    fetchAll().then((r) => {
      if (!live) return;
      apply(r);
      // պատվերի էջից՝ «🔁 Դարձնել ավտոմատ»
      const o = fromOrder ? orders.find((x) => x.id === fromOrder) : undefined;
      if (o) setDraft({ id: null, firmId: o.firmId, name: t('Ավտոմատ պատվեր'), days: [], qty: Object.fromEntries(o.items.filter((i) => !i.replacementOf).map((i) => [i.productId, String(i.qty)])) });
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchAll, apply, fromOrder]);

  if (!shopId) return <Redirect href="/" />;
  const myLinks = links.filter((l) => l.shopId === shopId && l.status === 'active');
  const firmName = (id: string) => firms.find((f) => f.id === id)?.name ?? '';
  const allowedDays = (firmId: string): number[] => {
    const l = myLinks.find((x) => x.firmId === firmId);
    const ln = lines.find((x) => x.id === l?.lineId);
    return ln?.deliveryDays.length ? ln.deliveryDays : l?.deliveryDays.length ? l.deliveryDays : ALL;
  };

  const run = async (fn: () => PromiseLike<{ error: { message: string } | null }>, ok: string) => {
    setBusy(true);
    setMsg(null);
    const { error } = await fn();
    setBusy(false);
    setMsg(error ? error.message : ok);
    if (!error) {
      setDraft(null);
      setPause(null);
      await load();
    }
    return !error;
  };

  const save = () => {
    if (!draft) return;
    const items = Object.entries(draft.qty).filter(([, v]) => num(v) > 0).map(([product_id, v]) => ({ product_id, qty: num(v) }));
    if (!items.length) return setMsg(t('Ավելացրեք գոնե մեկ ապրանք'));
    if (draft.thisTime) return run(() => supabase.rpc('auto_order_this_time', { p_id: draft.id, p_skip: false, p_items: items }), t('✓ Այս անգամ կգնա փոխված'));
    if (!draft.days.length) return setMsg(t('Ընտրեք առաքման օրերը'));
    return run(
      () => supabase.rpc('save_auto_order', { p_id: draft.id, p_shop: shopId, p_firm: draft.firmId, p_name: draft.name.trim(), p_items: items, p_days: draft.days }),
      t('✓ Պահված է'),
    );
  };

  const edit = (a: Auto, thisTime = false) =>
    setDraft({
      id: a.id,
      firmId: a.firm_id,
      name: a.name,
      days: a.days,
      thisTime,
      qty: Object.fromEntries(((thisTime && next[a.id]?.items) || a.items).map((i) => [i.product_id, String(i.qty)])),
    });

  // ── Խմբագրիչ ──
  if (draft) {
    const firmProducts = products.filter((p) => p.firmId === draft.firmId && !p.archived);
    const chosen = firmProducts.filter((p) => draft.qty[p.id] !== undefined);
    const rest = firmProducts.filter((p) => draft.qty[p.id] === undefined);
    const setQty = (id: string, v: string | undefined) =>
      setDraft((d) => {
        if (!d) return d;
        const q = { ...d.qty };
        if (v === undefined) delete q[id];
        else q[id] = v.replace(/[^\d.,]/g, '');
        return { ...d, qty: q };
      });
    return (
      <Screen>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => setDraft(null)} hitSlop={12}>
            <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
          </Pressable>
          <Title sub={firmName(draft.firmId)}>{draft.thisTime ? t('✏️ Փոխել այս անգամ') : draft.id ? t('🔁 Փոխել') : t('🔁 Նոր ավտոմատ պատվեր')}</Title>
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
          {!draft.id ? (
            <Chips options={myLinks.map((l) => ({ value: l.firmId, label: firmName(l.firmId) }))} value={draft.firmId} onChange={(v) => setDraft({ ...draft, firmId: v, days: [], qty: {} })} />
          ) : null}
          {!draft.thisTime ? (
            <>
              <Field label={t("Անունը")} value={draft.name} onChangeText={(v) => setDraft({ ...draft, name: v })} placeholder={t("Օր.՝ Երկուշաբթի՝ մեծ")} />
              <Text style={[styles.muted, { fontSize: 13 }]}>{t('Առաքման օրերը')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {allowedDays(draft.firmId).map((d) => {
                  const on = draft.days.includes(d);
                  return (
                    <Pressable
                      key={d}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: on }}
                      onPress={() => setDraft({ ...draft, days: on ? draft.days.filter((x) => x !== d) : [...draft.days, d].sort() })}
                      style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primary : colors.card }}>
                      <Text style={{ color: on ? '#fff' : colors.text, fontWeight: '400' }}>{t(WD[d])}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : (
            <Text style={styles.muted}>{t('Փոփոխությունը վերաբերում է միայն մոտակա առաքմանը, հետո՝ նորից սովորականը։')}</Text>
          )}
          <Text style={[styles.strong, { marginTop: 4 }]}>{t('Ապրանքներ')} ({chosen.length})</Text>
          {chosen.map((p) => (
            <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 4 }}>
              <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>{p.name}</Text>
              <TextInput
                accessibilityLabel={t('{name}, քանակ', { name: p.name })}
                value={draft.qty[p.id]}
                onChangeText={(v) => setQty(p.id, v)}
                keyboardType="decimal-pad"
                style={{ width: 80, minHeight: 40, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 10, textAlign: 'right', backgroundColor: colors.card, color: colors.text, fontSize: 15 }}
              />
              <Text style={[styles.muted, { width: 36 }]}>{t(p.unit ?? '')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('Հանել {name}', { name: p.name })} onPress={() => setQty(p.id, undefined)} hitSlop={8}>
                <Text style={{ color: colors.textMuted, fontSize: 18 }}>✕</Text>
              </Pressable>
            </View>
          ))}
          {rest.length ? (
            <>
              <Text style={[styles.muted, { fontSize: 13 }]}>{t('➕ Ավելացնել')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {rest.slice(0, 40).map((p) => (
                  <Pressable key={p.id} accessibilityRole="button" onPress={() => setQty(p.id, String(p.minQty ?? 1))}
                    style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.card }}>
                    <Text style={styles.body}>+ {p.name}{p.inStock ? '' : t(' (չկա)')}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}
          {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
          <Button label={busy ? t('Պահվում է…') : t('Պահել')} disabled={busy || !draft.firmId} onPress={save} />
        </ScrollView>
      </Screen>
    );
  }

  // ── Ցանկ ──
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={onlyFirm ? firmName(onlyFirm) : t('Ինքն է գնում մենեջերին՝ վերջնաժամին')}>{t('🔁 Ավտոմատ պատվերներ')}</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <Text style={styles.muted}>{t('Վերջնաժամից 30 րոպե առաջ կհիշեցնենք. կարող եք փոխել կամ բաց թողնել։ Ամեն մատակարարի մոտ՝ մինչև 2։')}</Text>
        {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
        {list.filter((a) => !onlyFirm || a.firm_id === onlyFirm).map((a) => {
          const n = next[a.id];
          return (
            <Card key={a.id} style={{ gap: 8, opacity: a.active ? 1 : 0.6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>🔁 {a.name}</Text>
                  <Text style={styles.muted}>{firmName(a.firm_id)} · {a.days.map((d) => t(WD[d])).join(', ')} · {t('{n} ապրանք', { n: a.items.length })}</Text>
                </View>
                <Button kind="outline" label={a.active ? t('Անջատել') : t('Միացնել')} disabled={busy} onPress={() => run(() => supabase.rpc('set_auto_order', { p_id: a.id, p_active: !a.active }), a.active ? t('✓ Անջատված է') : t('✓ Միացված է'))} />
              </View>
              {a.active && a.paused_until ? <Text style={{ color: colors.warnText }}>{t('⏸ Դադար մինչև {d}', { d: dm(a.paused_until) })}</Text> : null}
              {a.active && n ? (
                <Text style={{ color: n.status === 'skipped' ? colors.warnText : colors.primaryText }}>
                  {n.status === 'skipped' ? t('⏭ Այս անգամ բաց է թողնված') : n.items ? t('✏️ Այս անգամ՝ փոխված') : t('⏰ Մոտակա')} · {t('առաքում՝ {d} · կգնա {s} {h}-ին', { d: dm(n.delivery), s: dm(n.send_at), h: n.send_at.slice(11, 16) })}
                </Text>
              ) : null}
              {a.active && n ? (
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  {n.status === 'skipped' ? (
                    <Button kind="outline" label={t("↩ Չբաց թողնել")} disabled={busy} onPress={() => run(() => supabase.rpc('auto_order_this_time', { p_id: a.id, p_skip: false }), t('✓ Այս անգամ կգնա'))} />
                  ) : (
                    <>
                      <Button kind="outline" label={t("✏️ Փոխել այս անգամ")} onPress={() => edit(a, true)} />
                      <Button kind="outline" label={t("⏭ Բաց թողնել այս անգամ")} disabled={busy} onPress={() => run(() => supabase.rpc('auto_order_this_time', { p_id: a.id, p_skip: true }), t('✓ Այս անգամ չի գնա'))} />
                    </>
                  )}
                </View>
              ) : null}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Button kind="outline" label={t("✏️ Փոխել")} onPress={() => edit(a)} />
                <Button kind="outline" label={t("⏸ Դադար")} onPress={() => setPause(pause === a.id ? null : a.id)} />
                <Button kind="outline" label="🗑" onPress={() => run(() => supabase.from('auto_orders').delete().eq('id', a.id), t('✓ Ջնջված է'))} />
              </View>
              {pause === a.id ? (
                <Chips
                  options={[7, 14, 30].map((d) => ({ value: String(d), label: t('{n} օր', { n: d }) }))}
                  value=""
                  onChange={(v) => {
                    const now = new Date();
                    now.setDate(now.getDate() + Number(v));
                    run(() => supabase.rpc('set_auto_order', { p_id: a.id, p_active: true, p_paused_until: toISODate(now) }), t('✓ Դադար մինչև {d}', { d: dm(toISODate(now)) }));
                  }}
                />
              ) : null}
            </Card>
          );
        })}
        {myLinks.length ? (
          <Button
            label={t("➕ Նոր ավտոմատ պատվեր")}
            onPress={() => {
              setMsg(null);
              const firmId = onlyFirm && myLinks.some((l) => l.firmId === onlyFirm) ? onlyFirm : myLinks[0].firmId;
              const last = orders.filter((o) => o.firmId === firmId).sort((x, y) => y.createdAt.localeCompare(x.createdAt))[0];
              setDraft({ id: null, firmId, name: t('Ավտոմատ պատվեր'), days: [], qty: Object.fromEntries((last?.items ?? []).filter((i) => !i.replacementOf).map((i) => [i.productId, String(i.qty)])) });
            }}
          />
        ) : (
          <Text style={styles.muted}>{t('Դեռ մատակարար չունեք։')}</Text>
        )}
      </ScrollView>
    </Screen>
  );
}

