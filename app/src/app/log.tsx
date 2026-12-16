// 📒 Մատյան (SPEC §56). ով ինչ արեց և երբ։ Ոչինչ չի ջնջվում. ղեկավարը կարող է չեղարկել վերջին 48 ժամի գործարքը (SPEC §67)։
// Ամեն մեկը տեսնում է իրեն վերաբերողը. ղեկավար՝ ամբողջ ֆիրման, մենեջեր՝ իր սպառողները, վարորդ՝ իր առաքումները,
// սպառող՝ իրենը, բիզնեսի տնօրեն՝ բոլոր իր սպառողներն ու պահեստը (ֆիլտրումը՝ բազայում, activity_log)
import { Redirect, router, type Href } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { exportCsv } from '@/lib/export';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Chips, Screen, styles, Title } from '@/lib/ui';
import { PeriodPicker, presetRange, rangeBounds, type Range } from '@/components/period-picker';
import { HelpBox } from '@/components/guide';

type Kind = 'order' | 'pay' | 'issue' | 'archive' | 'staff';
type Row = { at: string; kind: Kind; icon: string; who: string | null; what: string; shop: string | null; firm: string | null; order_id: string | null };

const pad = (n: number) => String(n).padStart(2, '0');
const dayKey = (d: Date) => `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
const time = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
const KINDS: { value: Kind | 'all'; label: string }[] = [
  { value: 'all', label: 'Բոլորը' },
  { value: 'order', label: '🧾 Պատվեր' },
  { value: 'pay', label: '💳 Վճարում' },
  { value: 'issue', label: '⚠️ Խնդիր' },
  { value: 'archive', label: '🗄 Արխիվ' },
  { value: 'staff', label: '👥 Աշխատողներ' },
];

export default function Log() {
  const { session, employees } = useStore();
  const [range, setRange] = useState<Range>(presetRange('week'));
  const [kind, setKind] = useState<Kind | 'all'>('all');
  const [who, setWho] = useState('all');
  const [firm, setFirm] = useState('all');
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let off = false;
    const { since, until } = rangeBounds(range);
    supabase.rpc('activity_log', { p_from: since, p_to: until }).then(({ data, error }) => {
      if (off) return;
      setErr(error ? error.message : null);
      setRows((data ?? []) as Row[]);
    });
    return () => {
      off = true;
    };
  }, [range]);

  if (!session) return <Redirect href="/" />;
  const isShop = session.kind === 'shop';
  const isAdmin = session.kind === 'employee' && session.role === 'admin';
  // չեղարկել կարող է ղեկավարը, իսկ ղեկավար չունեցող ֆիրմայում՝ մենեջերը
  const me = session.kind === 'employee' ? employees.find((x) => x.id === session.employeeId) : undefined;
  const canUndo = isAdmin || (session.kind === 'employee' && session.role === 'manager' && !employees.some((x) => x.firmId === me?.firmId && x.role === 'admin'));
  const isDriver = session.kind === 'employee' && session.role === 'driver';

  const all = rows ?? [];
  // §164. ⏱՝ ինքնաշխատ (տեքստում արդեն կա), սպառողը՝ առանձին «🏪 Սպառողները» կոճակով, ոչ աշխատողների մեջ
  const auto = (r: Row) => r.who === '⏱';
  const byShop = (r: Row) => !!r.who && r.who === r.shop;
  const people = [...new Set(all.filter((r) => !auto(r) && !byShop(r)).map((r) => r.who).filter((w): w is string => !!w))].sort();
  const shopActs = all.some(byShop);
  const firms = [...new Set(all.map((r) => r.firm).filter((f): f is string => !!f))].sort();
  const needle = q.trim().toLowerCase();
  const list = all.filter((r) =>
    (kind === 'all' || r.kind === kind)
    && (who === 'all' || (who === '🏪' ? byShop(r) : r.who === who))
    && (firm === 'all' || r.firm === firm)
    && (!needle || [r.who, r.what, r.shop, r.firm].some((s) => s?.toLowerCase().includes(needle))));
  const groups: { day: string; items: Row[] }[] = [];
  for (const r of list) {
    const d = dayKey(new Date(r.at));
    if (groups[groups.length - 1]?.day !== d) groups.push({ day: d, items: [] });
    groups[groups.length - 1].items.push(r);
  }
  const today = dayKey(new Date());

  const open = (r: Row): Href | null => {
    if (!r.order_id || isDriver) return null;
    if (isShop) return `/shop/order/${r.order_id}` as Href;
    return `/firm/order/${r.order_id}` as Href;
  };
  const download = () =>
    exportCsv('matyan.csv', [
      ['Ամսաթիվ', 'Ժամ', 'Ով', 'Ինչ', 'Սպառող', 'Մատակարար'],
      ...list.map((r) => { const d = new Date(r.at); return [dayKey(d), time(d), r.who, r.what, r.shop, r.firm]; }),
    ]);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <View style={{ flex: 1 }}><Title sub={canUndo ? '🔒 Ոչինչ չի ջնջվում · ↺ չեղարկում՝ 48 ժամում' : '🔒 Միայն կարդալու'}>📒 Մատյան</Title></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Excel" onPress={download} disabled={!list.length}
          style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, opacity: list.length ? 1 : 0.5 }}>
          <Text style={{ color: colors.text, fontWeight: '700' }}>⬇️ Excel</Text>
        </Pressable>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        <HelpBox id="log" />
        <PeriodPicker value={range} onChange={setRange} />
        <Chips<Kind | 'all'> value={kind} onChange={setKind} options={isAdmin ? KINDS : KINDS.filter((k) => k.value !== 'staff')} />
        <TextInput accessibilityLabel="Որոնել մատյանում" value={q} onChangeText={setQ} placeholder="🔎 Որոնել՝ սպառող, անուն, պատվեր…" placeholderTextColor={colors.textMuted}
          style={{ borderWidth: 1, borderColor: colors.borderStrong, borderRadius: 12, backgroundColor: colors.card, color: colors.text, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 }} />
        {isAdmin && people.length + Number(shopActs) > 1 ? (
          <Chips value={who} onChange={setWho} options={[{ value: 'all', label: '👤 Բոլորը' }, ...(shopActs ? [{ value: '🏪', label: '🏪 Սպառողները' }] : []), ...people.map((p) => ({ value: p, label: p }))]} />
        ) : null}
        {isShop && firms.length > 1 ? (
          <Chips value={firm} onChange={setFirm} options={[{ value: 'all', label: '🏭 Բոլոր մատակարարները' }, ...firms.map((f) => ({ value: f, label: f }))]} />
        ) : null}

        {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
        {rows === null ? <Text style={styles.muted}>Բեռնվում է…</Text> : null}
        {all.length >= 1000 ? <Text style={{ color: colors.warnText }}>Ցույց է տրված միայն վերջին 1000 գրառումը (Excel-ում էլ)</Text> : null}
        {rows && !list.length ? <Text style={styles.muted}>Այս ժամանակահատվածում գրառում չկա</Text> : null}
        {groups.map((g) => (
          <View key={g.day} style={{ gap: 6 }}>
            <Text style={[styles.muted, { fontWeight: '700', marginTop: 4 }]}>{g.day === today ? `Այսօր · ${g.day}` : g.day}</Text>
            <View style={[styles.card, { padding: 0, overflow: 'hidden' }]}>
              {g.items.map((r, i) => {
                const href = open(r);
                const d = new Date(r.at);
                return (
                  <Pressable key={`${r.at}-${i}`} disabled={!href} onPress={() => href && router.push(href)} accessibilityRole={href ? 'button' : undefined}
                    style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                    <Text style={{ fontSize: 18, width: 24, textAlign: 'center' }}>{r.icon}</Text>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: colors.text }} numberOfLines={2}>
                        {r.who && !auto(r) ? <Text style={{ fontWeight: '700' }}>{r.who} </Text> : null}
                        {r.what}
                      </Text>
                      <Text style={[styles.muted, { fontSize: 12 }]} numberOfLines={1}>
                        {time(d)}{r.shop && !isShop ? ` · ${r.shop}` : ''}{r.firm && isShop ? ` · ${r.firm}` : ''}
                      </Text>
                    </View>
                    {href ? <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text> : null}
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </ScrollView>
    </Screen>
  );
}
