// §102, §103. 📋 Խանութի «Իմ ապրանքները». պատվիրածները (գնով, փոխել չի կարող) + ինքն ավելացրածները; N օր չպատվիրված՝ կարմիր,
// նոր ավելացրածը՝ մոխրագույն «📝 ՓՆՏՐՈՒՄ ԵՄ» (կարմիր՝ N օր անց), Live շուկայում՝ «📣 · ✕ Հանել»
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { linePrice } from '@/lib/types';
import { Button, Chips, Field, styles } from '@/lib/ui';

type Mine = { id: string; name: string; created_at: string };
type Row = { key: string; name: string; sub: string; price?: string; red: boolean; hint?: string; live?: () => void; onPress?: () => void; onDelete?: () => void };
const DAY = 86400000;
const ago = (iso: string) => {
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / DAY);
  return d === 0 ? 'այսօր' : d === 1 ? 'երեկ' : `${d} օր առաջ`;
};

export function MyItems({ shopId }: { shopId: string }) {
  const { orders, products, firms, shops, updateShop } = useStore();
  const [mine, setMine] = useState<Mine[]>([]);
  const [adding, setAdding] = useState<string | null>(null);
  const [share, setShare] = useState(true);
  const [hide, setHide] = useState(false);
  const [live, setLive] = useState<{ id: string; text: string }[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    supabase.from('shop_items').select('id, name, created_at').eq('shop_id', shopId).order('name').then(({ data }) => setMine((data ?? []) as Mine[]));
    supabase.from('supply_requests').select('id, text').eq('shop_id', shopId).eq('status', 'open').then(({ data }) => setLive((data ?? []) as { id: string; text: string }[]));
  }, [shopId]);
  useEffect(load, [load]);

  const days = shops.find((x) => x.id === shopId)?.staleDays ?? 20;
  const nowMs = Date.now();
  // ամեն ապրանքի վերջին պատվերը (վերադարձվածները՝ ոչ)
  const last = new Map<string, { at: string; price: number; firmId: string }>();
  for (const o of orders) {
    if (o.shopId !== shopId || o.status === 'returned') continue;
    for (const i of o.items) {
      const prev = last.get(i.productId);
      if (!prev || prev.at < o.createdAt) last.set(i.productId, { at: o.createdAt, price: linePrice(i), firmId: o.firmId });
    }
  }
  const ordered: Row[] = [...last].map(([pid, l]) => {
    const name = products.find((x) => x.id === pid)?.name ?? '';
    const red = nowMs - new Date(l.at).getTime() > days * DAY;
    return {
      key: pid, name, red, price: formatAmd(l.price), sub: `${firms.find((x) => x.id === l.firmId)?.name ?? ''} · ${ago(l.at)}`,
      hint: red ? `վերջինը՝ ${ago(l.at)} › պատվիրել` : undefined, onPress: () => router.push(`/shop/supplier/${l.firmId}`),
    };
  });
  // ինքն ավելացրածը, որ արդեն պատվիրում է (անունը համընկնում է)՝ չենք կրկնում
  const low = ordered.map((r) => r.name.toLowerCase());
  const own: Row[] = mine
    .filter((m) => !low.some((n) => n.includes(m.name.toLowerCase())))
    .map((m) => {
      const req = live.find((r) => r.text.trim().toLowerCase() === m.name.trim().toLowerCase());
      const red = nowMs - new Date(m.created_at).getTime() > days * DAY;
      return {
      key: m.id, name: m.name, red, sub: `📝 ինքս ավելացրի ${ago(m.created_at)} · դեռ չեմ պատվիրել`, hint: red ? 'գտնել մատակարար ›' : undefined,
      live: req ? async () => { await supabase.from('supply_requests').update({ status: 'closed' }).eq('id', req.id); load(); } : undefined,
      onPress: () => router.push('/shop/search'),
      onDelete: async () => { await supabase.from('shop_items').delete().eq('id', m.id); load(); },
      };
    });
  const rows = [...ordered, ...own];
  const red = rows.filter((r) => r.red);
  const ok = ordered.filter((r) => !r.red).sort((a, b) => a.name.localeCompare(b.name, 'hy'));
  const looking = own.filter((r) => !r.red);

  const add = async () => {
    const name = (adding ?? '').trim();
    if (!name) return;
    const { error } = await supabase.from('shop_items').insert({ shop_id: shopId, name });
    if (error) return setMsg(error.code === '23505' ? 'Արդեն ցուցակում է' : error.message);
    // խանութն ինքն է որոշում՝ հայտնե՞լ մատակարարներին (Live շուկա), անունով թե առանց
    if (share) await supabase.from('supply_requests').insert({ shop_id: shopId, text: name, hidden: hide });
    setShare(true);
    setHide(false);
    setMsg(share ? '✓ Ավելացվեց և հայտնվեց Live շուկայում' : '✓ Ավելացվեց');
    setAdding(null);
    load();
  };

  const item = (r: Row) => (
    <Pressable key={r.key} accessibilityRole="button" onPress={r.onPress}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, borderLeftWidth: 5, borderLeftColor: r.red ? colors.danger : r.price ? colors.primary : colors.borderStrong, backgroundColor: r.red ? colors.redSoft : colors.card }}>
      <View style={{ flex: 1 }}>
        <Text style={styles.strong} numberOfLines={2}>{r.name}</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>{r.sub}</Text>
        {r.hint ? <Text style={{ color: colors.danger, fontSize: 12, fontWeight: '700' }}>{r.hint}</Text> : null}
        {r.live ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Հանել Live շուկայից" onPress={r.live} hitSlop={8}>
            <Text style={{ color: colors.primaryText, fontSize: 12, fontWeight: '700' }}>📣 Live շուկայում · ✕ Հանել</Text>
          </Pressable>
        ) : null}
      </View>
      {r.price ? <Text style={[styles.strong, { fontSize: 15 }]}>{r.price}</Text> : null}
      {r.onDelete ? <Pressable accessibilityRole="button" accessibilityLabel="Հանել" onPress={r.onDelete} hitSlop={10}><Text style={{ fontSize: 18, color: colors.textMuted }}>✕</Text></Pressable> : null}
    </Pressable>
  );

  return (
    <View style={{ gap: 8 }}>
      <View style={[styles.card, { gap: 6 }]}>
        <Text style={[styles.muted, { fontSize: 12 }]}>Ավելացրեք օրը 1–2 ապրանք։ Այստեղ կտեսնեք՝ որ ապրանքը քանի օր չեք պատվիրել, և մոտավոր կիմանաք պահեստի մնացորդը։ Այդքան օր չպատվիրվածը՝ կարմիր</Text>
        <Text style={styles.body}>🔴 Կարմիր, եթե չեմ պատվիրել</Text>
        <Chips options={[7, 14, 20, 30].map((d) => ({ value: String(d), label: `${d} օր` }))} value={String(days)} onChange={(v) => updateShop({ stale_days: Number(v) })} />
      </View>
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
      {red.length ? <Text style={[styles.muted, { fontWeight: '800' }]}>🔴 ՎԱՂՈՒՑ ՉԵՔ ՊԱՏՎԻՐԵԼ · {red.length}</Text> : null}
      {red.map(item)}
      {ok.length ? <Text style={[styles.muted, { fontWeight: '800' }]}>✓ ՊԱՏՎԻՐՈՒՄ ԵՄ · {ok.length}</Text> : null}
      {ok.map(item)}
      {looking.length ? <Text style={[styles.muted, { fontWeight: '800' }]}>📝 ՓՆՏՐՈՒՄ ԵՄ · {looking.length}</Text> : null}
      {looking.map(item)}
      {!rows.length ? <Text style={styles.muted}>Պատվիրած ապրանքները կհայտնվեն այստեղ՝ գնով։ Կարող եք ավելացնել նաև նրանք, որ օգտագործում եք։</Text> : null}
      {adding === null ? (
        <Button kind="outline" label="+ Ավելացնել ապրանք, որ օգտագործում եմ" onPress={() => { setMsg(null); setAdding(''); }} />
      ) : (
        <View style={[styles.card, { gap: 8 }]}>
          <Text style={styles.muted}>Գրեք այն, ինչ օգտագործում եք, բայց դեռ հավելվածով չեք պատվիրում։ Երբ պատվիրեք, գինն ինքը կհայտնվի։</Text>
          <Field label="Անվանում" value={adding} onChangeText={setAdding} placeholder="օր.՝ Ձու, 10 հատ" />
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: share }} onPress={() => setShare(!share)}>
            <Text style={styles.body}>{share ? '☑' : '☐'} 📣 Թող մատակարարները տեսնեն, որ սա փնտրում եմ (Live շուկա)</Text>
          </Pressable>
          {share ? (
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: hide }} onPress={() => setHide(!hide)} style={{ paddingLeft: 22 }}>
              <Text style={styles.body}>{hide ? '☑' : '☐'} 🙈 Առանց իմ խանութի անվան</Text>
            </Pressable>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="outline" label="Չեղարկել" onPress={() => setAdding(null)} style={{ flex: 1 }} />
            <Button label="✓ Ավելացնել" disabled={!adding.trim()} onPress={add} style={{ flex: 1 }} />
          </View>
        </View>
      )}
    </View>
  );
}
