// §102, §103, §117, §118. 📋 «Իմ ապրանքները»՝ գնորդ և ամեն պահեստ (մատակարարի պահեստում՝ 📥 մուտքերից).
// 🤖 Ինքը (սովորական պարբերականությունը) կամ ֆիքսված օրեր; օր առաջ՝ ⏰ նարնջագույն, օրը եկավ / ուշանում է՝ 🔴 կարմիր.
// ինքն ավելացրածը՝ «📝 ՓՆՏՐՈՒՄ ԵՄ», Live շուկայում՝ «📣 · ✕ Հանել» (միայն գնորդ)
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatAmd } from '@/lib/rules';
import { agoText, staleOf, type Stale } from '@/lib/stale';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { linePrice } from '@/lib/types';
import { Button, Chips, Field, styles } from '@/lib/ui';

type Mine = { id: string; name: string; created_at: string };
type Row = { key: string; name: string; sub: string; price?: string; st: Stale; hint?: string; live?: () => void; onPress?: () => void; onDelete?: () => void };
const DAYS = [0, 1, 2, 7, 14, 20, 30];

/** shopId՝ գնորդ / գնորդի պահեստ (պատվերներից); firm՝ մատակարարի պահեստ (📥 մուտքերից) */
export function MyItems({ shopId, firm }: { shopId?: string; firm?: { id: string; canEdit: boolean; onPick: (productId: string) => void } }) {
  const { orders, products, firms, shops, patch } = useStore();
  const table = firm ? 'firm_items' : 'shop_items';
  const [mine, setMine] = useState<Mine[]>([]);
  const [ins, setIns] = useState<{ product_id: string; created_at: string }[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  const [share, setShare] = useState(true);
  const [hide, setHide] = useState(false);
  const [live, setLive] = useState<{ id: string; text: string }[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const firmId = firm?.id;
  const load = useCallback(() => {
    const q = supabase.from(firmId ? 'firm_items' : 'shop_items').select('id, name, created_at');
    (firmId ? q.eq('firm_id', firmId) : q.eq('shop_id', shopId ?? '')).order('name').then(({ data }) => setMine((data ?? []) as Mine[]));
    if (firmId) {
      supabase.from('stock_moves').select('product_id, created_at').eq('firm_id', firmId).eq('kind', 'in').is('undone_at', null).is('order_id', null)
        .gte('created_at', new Date(Date.now() - 180 * 86400000).toISOString()).then(({ data }) => setIns((data ?? []) as typeof ins));
    } else {
      supabase.from('supply_requests').select('id, text').eq('shop_id', shopId ?? '').eq('status', 'open').then(({ data }) => setLive((data ?? []) as { id: string; text: string }[]));
    }
  }, [shopId, firmId]);
  useEffect(load, [load]);

  const days = (firm ? firms.find((x) => x.id === firm.id)?.staleDays : shops.find((x) => x.id === shopId)?.staleDays) ?? 0;
  // ընտրածը՝ միանգամից, սերվերը՝ հետևում; չստացվեց՝ հինը հետ
  const setDays = async (d: number) => {
    const put = (v: number) => patch((x) => (firm ? { firms: x.firms.map((f) => (f.id === firm.id ? { ...f, staleDays: v } : f)) } : { shops: x.shops.map((s) => (s.id === shopId ? { ...s, staleDays: v } : s)) }));
    const old = days;
    put(d);
    const { error } = firm ? await supabase.rpc('set_firm_stale_days', { p_days: d }) : await supabase.from('shops').update({ stale_days: d }).eq('id', shopId ?? '');
    if (error) {
      put(old);
      setMsg(error.message);
    }
  };

  // ամեն ապրանքի օրերը. գնորդ՝ պատվերներից (վերադարձվածները՝ ոչ), պահեստ՝ մուտքերից
  const dates = new Map<string, string[]>();
  const last = new Map<string, { price: number; firmId: string }>();
  if (firm) {
    for (const m of ins) dates.set(m.product_id, [...(dates.get(m.product_id) ?? []), m.created_at]);
  } else {
    for (const o of orders) {
      if (o.shopId !== shopId || o.status === 'returned') continue;
      for (const i of o.items) {
        dates.set(i.productId, [...(dates.get(i.productId) ?? []), o.createdAt]);
        const at = dates.get(i.productId) ?? [];
        if (at.every((x) => x <= o.createdAt)) last.set(i.productId, { price: linePrice(i), firmId: o.firmId });
      }
    }
  }
  const usualText = (st: Stale) => (days ? '' : ` · ${t('սովորաբար՝')} ${st.usual === 1 ? t('ամեն օր') : t('{n} օրը մեկ', { n: st.usual })}`);
  const ordered: Row[] = [...dates].map(([pid, ds]) => {
    const st = staleOf(ds, days);
    const name = products.find((x) => x.id === pid)?.name ?? '';
    const l = last.get(pid);
    return firm
      ? { key: pid, name, st, price: '📥', sub: `${t('վերջին մուտքը՝ {d}', { d: agoText(st.since) })}${usualText(st)}`, hint: st.text || undefined, onPress: () => firm.onPick(pid) }
      : {
          key: pid, name, st, price: l ? formatAmd(l.price) : undefined, sub: `${firms.find((x) => x.id === l?.firmId)?.name ?? ''} · ${agoText(st.since)}${usualText(st)}`,
          hint: st.text ? `${st.text} › ${t('պատվիրել')}` : undefined, onPress: () => l && router.push(`/shop/supplier/${l.firmId}`),
        };
  });
  // ինքն ավելացրածը, որ արդեն պատվիրում է (անունը համընկնում է)՝ չենք կրկնում
  const low = ordered.map((r) => r.name.toLowerCase());
  const own: Row[] = mine
    .filter((m) => !low.some((n) => n.includes(m.name.toLowerCase())))
    .map((m) => {
      const req = live.find((r) => r.text.trim().toLowerCase() === m.name.trim().toLowerCase());
      const st = staleOf([m.created_at], days);
      return {
        key: m.id, name: m.name, st, sub: `${t('📝 ինքս ավելացրի {d}', { d: agoText(st.since) })} · ${firm ? t('դեռ մուտք չի եղել') : t('դեռ չեմ պատվիրել')}`,
        hint: st.text ? `${st.text}${firm ? '' : t(' › գտնել մատակարար')}` : undefined,
        live: req ? async () => { await supabase.from('supply_requests').update({ status: 'closed' }).eq('id', req.id); load(); } : undefined,
        onPress: firm ? undefined : () => router.push('/shop/search'),
        onDelete: firm && !firm.canEdit ? undefined : async () => { await supabase.from(table).delete().eq('id', m.id); load(); },
      };
    });
  const rows = [...ordered, ...own];
  const byName = (a: Row, b: Row) => a.name.localeCompare(b.name, 'hy');
  const late = rows.filter((r) => r.st.state === 'late').sort((a, b) => b.st.since - b.st.usual - (a.st.since - a.st.usual));
  const soon = rows.filter((r) => r.st.state === 'soon').sort(byName);
  const ok = ordered.filter((r) => r.st.state === 'ok').sort(byName);
  const looking = own.filter((r) => r.st.state === 'ok');

  const add = async () => {
    const name = (adding ?? '').trim();
    if (!name) return;
    const { error } = await supabase.from(table).insert(firm ? { firm_id: firm.id, name } : { shop_id: shopId, name });
    if (error) return setMsg(error.code === '23505' ? t('Արդեն ցուցակում է') : error.message);
    // գնորդն ինքն է որոշում՝ հայտնե՞լ մատակարարներին (Live շուկա), անունով թե առանց
    const shared = share && !firm;
    if (shared) await supabase.from('supply_requests').insert({ shop_id: shopId, text: name, hidden: hide });
    setShare(true);
    setHide(false);
    setMsg(shared ? t('✓ Ավելացվեց և հայտնվեց Live շուկայում') : t('✓ Ավելացվեց'));
    setAdding(null);
    load();
  };

  const tone = (r: Row) => (r.st.state === 'late' ? [colors.danger, colors.redSoft] : r.st.state === 'soon' ? [colors.accent, colors.warnBg] : [r.price ? colors.primary : colors.borderStrong, colors.card]);
  const item = (r: Row) => (
    <Pressable key={r.key} accessibilityRole="button" onPress={r.onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderLeftWidth: 5, borderLeftColor: tone(r)[0], backgroundColor: tone(r)[1] }}>
      <View style={{ flex: 1 }}>
        <Text style={styles.strong} numberOfLines={2}>{r.name}</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>{r.sub}</Text>
        {r.hint ? <Text style={{ color: r.st.state === 'late' ? colors.danger : colors.warnText, fontSize: 12, fontWeight: '400' }}>{r.hint}</Text> : null}
        {r.live ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Հանել Live շուկայից")} onPress={r.live} hitSlop={8}>
            <Text style={{ color: colors.primaryText, fontSize: 12, fontWeight: '400' }}>{t('📣 Live շուկայում · ✕ Հանել')}</Text>
          </Pressable>
        ) : null}
      </View>
      {r.price ? <Text style={[styles.strong, { fontSize: 15 }]}>{r.price}</Text> : null}
      {r.onDelete ? <Pressable accessibilityRole="button" accessibilityLabel={t("Հանել")} onPress={r.onDelete} hitSlop={10}><Text style={{ fontSize: 18, color: colors.textMuted }}>✕</Text></Pressable> : null}
    </Pressable>
  );
  const what = firm ? t('մուտքի') : t('պատվիրելու');

  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.card, { gap: 6 }]}>
        <Text style={[styles.muted, { fontSize: 12 }]}>{t('Ավելացրեք օրը 1–2 ապրանք։ Ծրագիրը օր առաջ կհիշեցնի ⏰, որ վաղը {w} օրն է (նաև push-ով)։ Օրը եկավ՝ 🔴 կարմիր', { w: what })}</Text>
        <Chips options={DAYS.map((d) => ({ value: String(d), label: d ? t('{n} օր', { n: d }) : t('🤖 Ինքը') }))} value={String(days)} onChange={(v) => void setDays(Number(v))} />
      </View>
      {/* §130. «+ Ավելացնել»՝ վերևում, կանաչ, որ երկար ցուցակում չկորի */}
      {firm && !firm.canEdit ? null : adding === null ? (
        <Button label={t("+ Ավելացնել ապրանք, որ օգտագործում եմ")} onPress={() => { setMsg(null); setAdding(''); }} />
      ) : (
        <View style={[styles.card, { gap: 8 }]}>
          <Text style={styles.muted}>{firm ? t('Գրեք այն, ինչ սպասում եք պահեստում։') : t('Գրեք այն, ինչ օգտագործում եք, բայց դեռ հավելվածով չեք պատվիրում։ Երբ պատվիրեք, գինն ինքը կհայտնվի։')}</Text>
          <Field label={t("Անվանում")} value={adding} onChangeText={setAdding} placeholder={t("օր.՝ Ձու, 10 հատ")} />
          {firm ? null : (
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: share }} onPress={() => setShare(!share)}>
              <Text style={styles.body}>{share ? '☑' : '☐'} {t('📣 Թող մատակարարները տեսնեն, որ սա փնտրում եմ (Live շուկա)')}</Text>
            </Pressable>
          )}
          {share && !firm ? (
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: hide }} onPress={() => setHide(!hide)} style={{ paddingLeft: 22 }}>
              <Text style={styles.body}>{hide ? '☑' : '☐'} {t('🙈 Առանց իմ անվան')}</Text>
            </Pressable>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="outline" label={t("Չեղարկել")} onPress={() => setAdding(null)} style={{ flex: 1 }} />
            <Button label={t("✓ Ավելացնել")} disabled={!adding.trim()} onPress={add} style={{ flex: 1 }} />
          </View>
        </View>
      )}
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
      {late.length ? <Text style={[styles.muted, { fontWeight: '400' }]}>{t('🔴 {w} ՕՐՆ Է', { w: what.toUpperCase() })} · {late.length}</Text> : null}
      {late.map(item)}
      {soon.length ? <Text style={[styles.muted, { fontWeight: '400' }]}>{t('⏰ ՎԱՂԸ')} · {soon.length}</Text> : null}
      {soon.map(item)}
      {ok.length ? <Text style={[styles.muted, { fontWeight: '400' }]}>✓ {firm ? t('ՄՈՒՏՔ ԵՂԵԼ Է') : t('ՊԱՏՎԻՐՈՒՄ ԵՄ')} · {ok.length}</Text> : null}
      {ok.map(item)}
      {looking.length ? <Text style={[styles.muted, { fontWeight: '400' }]}>{t('📝 ՓՆՏՐՈՒՄ ԵՄ')} · {looking.length}</Text> : null}
      {looking.map(item)}
      {!rows.length ? <Text style={styles.muted}>{firm ? t('Մուտք եղած ապրանքները կհայտնվեն այստեղ։') : t('Պատվիրած ապրանքները կհայտնվեն այստեղ՝ գնով։')} {t('Կարող եք ավելացնել նաև նրանք, որ օգտագործում եք։')}</Text> : null}
    </View>
  );
}
