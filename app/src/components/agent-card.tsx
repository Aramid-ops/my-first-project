import { useFocusEffect } from 'expo-router';
import { t } from '@/lib/i18n';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { decQty, formatAmd, formatQty, incQty } from '@/lib/rules';
import { useStore } from '@/lib/store';
import type { Product } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, styles } from '@/lib/ui';

/** ԱԲ խելացի օգնական՝ վաղվա զամբյուղի առաջարկ (SPEC §122)։ Ինքը երբեք չի ուղարկում։ */
type State = { level: number; need_level: number; orders: number; need_orders: number; unlocked: boolean; enabled: boolean; accuracy: number | null };
type Item = { product_id: string; firm_id: string; qty: number; last_qty: number; gap: number; since: number; sure: boolean };

export function AgentCard({ shopId }: { shopId: string }) {
  const { products, firms, priceOf, setQty, cart, moneyHidden } = useStore();
  const [st, setSt] = useState<State | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [qty, setQ] = useState<Record<string, number>>({});
  const [open, setOpen] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('agent_state', { p_shop: shopId });
    setSt(data as State);
    if (!(data as State)?.enabled) return setItems([]);
    const { data: b } = await supabase.rpc('agent_basket', { p_shop: shopId });
    const list = ((b ?? []) as Item[]).filter((x) => products.some((p) => p.id === x.product_id) && !cart[x.product_id]);
    setItems(list);
    setQ(Object.fromEntries(list.map((x) => [x.product_id, Number(x.qty)])));
  }, [shopId, products, cart]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  const toggle = async (on: boolean) => {
    const { error } = await supabase.rpc('set_agent', { p_shop: shopId, p_on: on });
    if (error) return setMsg(error.message);
    setMsg(null);
    await load();
  };

  if (!st) return null;

  const box = [styles.card, { gap: 8, borderColor: colors.primary, borderWidth: 1 }];
  const head = <Text style={[styles.body, { fontWeight: '400' }]}>{t('🤖 ԱԲ խելացի օգնական')}</Text>;

  if (!st.unlocked) {
    const left = Math.max(0, st.need_orders - st.orders);
    return (
      <View style={box}>
        {head}
        <Text style={styles.muted}>
          {t('🔒 Կբացվի {n}-րդ դիրքից', { n: st.need_level })}{st.level < st.need_level ? t(' (հիմա՝ {n})', { n: st.level }) : ''}
          {left ? t(' · մնաց {n} պատվեր (28 օրում)', { n: left }) : ''}
        </Text>
        {st.enabled ? (
          <Pressable accessibilityRole="button" onPress={() => void toggle(false)}>
            <Text style={[styles.muted, { fontSize: 12, textAlign: 'center' }]}>{t('Անջատել օգնականը')}</Text>
          </Pressable>
        ) : null}
      </View>
    );
  }

  if (!st.enabled) {
    return (
      <View style={box}>
        {head}
        <Text style={styles.muted}>{t('Սովորում է ձեր պատվերներից և ամեն երեկո հավաքում է վաղվա զամբյուղը։ Դուք նայում եք, փոխում և ինքներդ ուղարկում։')}</Text>
        {msg ? <Text style={{ color: colors.danger }}>{msg}</Text> : null}
        <Button label={t("✨ Միացնել")} onPress={() => void toggle(true)} />
      </View>
    );
  }

  const rows = items.filter((x) => (qty[x.product_id] ?? 0) > 0);
  const total = rows.reduce((s, x) => {
    const p = products.find((q) => q.id === x.product_id);
    return s + (p ? priceOf(p) * qty[x.product_id] : 0);
  }, 0);
  const add = async () => {
    for (const x of rows) setQty(x.product_id, (cart[x.product_id] ?? 0) + qty[x.product_id]);
    const { error } = await supabase.rpc('agent_feedback_add', {
      p_shop: shopId,
      p_items: items.map((x) => ({ product_id: x.product_id, suggested: Number(x.qty), final: qty[x.product_id] ?? 0 })),
    });
    setItems([]);
    setMsg(error ? error.message : t('✓ Ավելացվեց զամբյուղ'));
  };
  const step = (p: Product, up: boolean) => setQ((q) => ({ ...q, [p.id]: up ? incQty(p, q[p.id] ?? 0) : decQty(p, q[p.id] ?? 0) }));

  const row = (x: Item) => {
    const p = products.find((q) => q.id === x.product_id)!;
    const n = qty[x.product_id] ?? 0;
    return (
      <View key={x.product_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, opacity: n ? 1 : 0.45 }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.body}>{p.name}</Text>
          <Text style={[styles.muted, { fontSize: 12 }]}>
            {t('սովորաբար {a} օրը մեկ · վերջինը՝ {b} օր առաջ', { a: x.gap, b: x.since })}
          </Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Պակասեցնել")} hitSlop={8} onPress={() => step(p, false)}>
          <Text style={{ fontSize: 20, color: colors.text }}>−</Text>
        </Pressable>
        <Text style={[styles.body, { minWidth: 56, textAlign: 'center' }]}>{formatQty(p, n)}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Ավելացնել")} hitSlop={8} onPress={() => step(p, true)}>
          <Text style={{ fontSize: 20, color: colors.text }}>+</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հանել")} hitSlop={8} onPress={() => setQ((q) => ({ ...q, [x.product_id]: 0 }))}>
          <Text style={{ color: colors.textMuted }}>✕</Text>
        </Pressable>
      </View>
    );
  };

  const byFirm = firms.filter((f) => items.some((x) => x.sure && x.firm_id === f.id));
  const maybe = items.filter((x) => !x.sure);

  return (
    <View style={box}>
      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ flex: 1 }}>{head}</View>
        {st.accuracy != null ? <Text style={[styles.muted, { fontSize: 12 }]}>{t('🎯 Ճշգրտություն՝ {n}%', { n: st.accuracy })}</Text> : null}
        <Text style={{ color: colors.textMuted }}>{open ? '▴' : '▾'}</Text>
      </Pressable>
      {!open ? null : items.length === 0 ? (
        <Text style={styles.muted}>{msg ?? t('Վաղվա համար առաջարկ չկա։ Կհավաքեմ, երբ ժամանակը գա։')}</Text>
      ) : (
        <>
          <Text style={styles.muted}>{t('Վաղվա զամբյուղը՝ ձեր սովորությամբ։ Ստուգեք և ավելացրեք։')}</Text>
          {byFirm.map((f) => (
            <View key={f.id} style={{ gap: 6, borderRadius: radius.md, padding: 8, backgroundColor: colors.greenSoft }}>
              <Text style={[styles.body, { fontWeight: '400' }]}>{f.name}</Text>
              {items.filter((x) => x.firm_id === f.id && x.sure).map(row)}
            </View>
          ))}
          {maybe.length ? (
            <View style={{ gap: 6 }}>
              <Text style={[styles.muted, { fontWeight: '400' }]}>{t('🤔 Գուցե նաև…')}</Text>
              {maybe.map(row)}
            </View>
          ) : null}
          {!moneyHidden ? <Text style={[styles.body, { fontWeight: '400' }]}>{t('Ընդամենը՝ {sum}', { sum: formatAmd(total) })}</Text> : null}
          <Button label={t("✓ Ավելացնել զամբյուղ")} disabled={!rows.length} onPress={() => void add()} />
        </>
      )}
      {open ? (
        <Pressable accessibilityRole="button" onPress={() => void toggle(false)}>
          <Text style={[styles.muted, { fontSize: 12, textAlign: 'center' }]}>{t('Անջատել օգնականը')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
