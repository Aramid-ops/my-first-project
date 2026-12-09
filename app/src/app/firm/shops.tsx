// 🕵️ Հետախույզ օգնական (SPEC §86, §88). բոլոր խանութները (ռեստորաններ, սրճարաններ...)՝ մատակարարի համար. գտնել, զանգել, առաջարկել
import { BadgeLine } from '@/components/score';
import { useBadges } from '@/lib/scores';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { placeLine } from '@/lib/rules';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { districts } from '@/lib/districts';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Pill, Screen, ShopLogo, styles, Title } from '@/lib/ui';

type Row = { id: string; name: string; district: string | null; address: string | null; phone: string | null; contact_person: string | null; distance_km: number | null; is_client: boolean; logo_url?: string | null };
/** «Ով է գնում»՝ ծավալը միայն միջակայքով, առանց մատակարարի և գնի */
type Demand = Row & { qty_band: string | null; unit: string | null; last_band: string | null; price_status: 'none' | 'mine' | 'cheaper' | 'pricier' | 'same' | null };
// Համեմատությունը՝ ձեր գնի հետ (ուրիշի գինը չի երևում)
const statusLabel = {
  none: { text: '🔴 Չի գնում', color: colors.danger },
  cheaper: { text: '🟢 Գնում է ձեր գնից էժան', color: '#228E5C' },
  pricier: { text: '🟡 Գնում է ձեր գնից թանկ. արժի առաջարկել', color: '#D99A1E' },
  same: { text: '⚪ Գնում է մոտավորապես ձեր գնով', color: '#8A918D' },
  mine: { text: '✓ Գնում է ձեզանից', color: '#228E5C' },
};

type Filter = 'all' | 'near' | 'many' | 'pricier' | 'cheaper' | 'none';
/** ամսական ծավալի միջակայքի կարգը (shop_demand) */
const bands = ['մինչև 10', '10–50', '50–100', '100–300', '300–500', '500–1000', '1000+'];
const bandRank = (b: string | null | undefined) => (b ? bands.indexOf(b) : -1);

/** մեկ անգամում՝ առավելագույնը (որ սպամ չլինի) */
const MAX_OFFER = 8;

/** Ֆիլտրի կոճակ (մեկ շարքում՝ թաղամաս, մոտիկից, գին) */
function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={{ minHeight: 38, paddingHorizontal: 12, borderRadius: 999, justifyContent: 'center', borderWidth: 1, borderColor: on ? colors.dark : colors.borderStrong, backgroundColor: on ? colors.dark : colors.card }}>
      <Text style={{ color: on ? '#FFFFFF' : colors.text, fontWeight: on ? '700' : '400' }}>{label}</Text>
    </Pressable>
  );
}
const rowStyle = { flexGrow: 0, flexShrink: 0, minHeight: 44 } as const;
const rowContent = { gap: 8, alignItems: 'center', paddingVertical: 2 } as const;

export default function AllShops() {
  const { session, perms, offerPartnership, links, categories, shops, employees, reload } = useStore();
  const { demand: fromHome } = useLocalSearchParams<{ demand?: string }>();
  // լռելյայն՝ «Բոլորը» (SPEC §86). մենեջերի թաղամասերի խանութները՝ վերևում, ⭐-ով
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const myDistricts = me?.role === 'manager' ? (me.districts ?? []) : [];
  const [sent, setSent] = useState<Record<string, string>>({});
  // «Առաջարկել ընտրվածներին» (SPEC §79)
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [district, setDistrict] = useState('all');
  // մեկ ֆիլտր (SPEC §61). մոտիկից/շատ է գնում՝ դասավորում են, մյուսները՝ ըստ ձեր գնի համեմատության
  const [filter, setFilter] = useState<Filter>('all');
  const [product, setProduct] = useState('');
  const [demand, setDemand] = useState<Demand[] | null>(null);
  useEffect(() => {
    supabase.rpc('shop_directory').then(({ data }) => setRows((data ?? []) as Row[]));
  }, []);
  // «Ով է գնում ձու». փոքր դադարով
  useEffect(() => {
    const t = product.trim();
    if (t.length < 2) return setDemand(null);
    const timer = setTimeout(() => supabase.rpc('shop_demand', { q: t }).then(({ data }) => setDemand((data ?? []) as Demand[])), 300);
    return () => clearTimeout(timer);
  }, [product]);
  const badge = useBadges('shop', ((demand ?? rows ?? []) as { id: string }[]).map((r) => r.id));
  if (session?.kind !== 'employee') return <Redirect href="/" />;

  // առանց ապրանքի՝ գնի ֆիլտրերը իմաստ չունեն
  const f: Filter = !demand && filter !== 'near' ? 'all' : filter;
  const lvl = (id: string) => badge(id)?.level ?? 1;
  const isMine = (r: Row) => (myDistricts.includes(r.district ?? '') ? 1 : 0);
  const base = ((demand ?? rows ?? []) as (Row & Partial<Demand>)[]).filter((r) => (f === 'all' || f === 'near' || f === 'many' ? true : r.price_status === f));
  // թաղամասերը՝ խանութների թվով (SPEC §88.8), միայն որտեղ կա
  const byDistrict = districts.map((d) => ({ d, n: base.filter((r) => r.district === d).length })).filter((x) => x.n > 0);
  const list = base
    .filter((r) => district === 'all' || (district === 'mine' ? isMine(r) : r.district === district))
    .sort((a, b) =>
      isMine(b) - isMine(a) ||
      (f === 'near' ? (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9)
      : f === 'many' ? bandRank(b.qty_band) - bandRank(a.qty_band)
      : demand ? 0 : lvl(b.id) - lvl(a.id) || a.name.localeCompare(b.name, 'hy')));   // SPEC §72. բարձր դիրքը՝ առաջինը

  const canOffer = (r: Row) => !r.is_client && perms.includes('shops_new') && !links.some((l) => l.shopId === r.id) && !sent[r.id];
  const offerable = list.filter(canOffer);
  const picked = pick.filter((id) => offerable.some((r) => r.id === id));
  const toggle = (id: string) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  // SPEC §88.7. ինչու՝ միայն N
  const already = list.filter((r) => !r.is_client && (links.some((l) => l.shopId === r.id) || sent[r.id])).length;
  const clients = list.filter((r) => r.is_client).length;
  const why = [
    `${offerable.length}-ին կարող եք առաջարկել`,
    clients ? `${clients}-ը ձեր հաճախորդն է` : '',
    already ? `${already}-ին արդեն առաջարկել եք` : '',
    offerable.length > MAX_OFFER ? `մեկ անգամում՝ առավելագույնը ${MAX_OFFER}` : '',
  ].filter(Boolean).join(' · ');
  const allOn = offerable.length > 0 && offerable.slice(0, MAX_OFFER).every((r) => pick.includes(r.id));
  const sendMany = async () => {
    setBusy(true);
    const res: Record<string, string> = {};
    for (const id of picked.slice(0, MAX_OFFER)) {
      const { error } = await supabase.rpc('offer_partnership', { p_shop: id });
      res[id] = error ? error.message : '✓ Առաջարկը ուղարկված է';
    }
    setSent({ ...sent, ...res });
    setPick([]);
    setBusy(false);
    await reload();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={rows ? `${rows.length} խանութ, ռեստորան, սրճարան` : undefined}>Հետախույզ օգնական</Title>
      </View>
      {/* SPEC §89 */}
      {perms.includes('shops_new') ? <Button kind="outline" label="🕵️ AI Հետախույզ" onPress={() => router.push('/firm/ai-scout')} style={{ marginBottom: 8 }} /> : null}
      <TextInput placeholderTextColor={colors.textMuted}
        importantForAutofill="no"
        value={product}
        onChangeText={setProduct}
        placeholder="🕵️ Ո՞վ է գնում… (օր.՝ ձու, միս, ձեթ)"
        autoFocus={fromHome === '1'}
        accessibilityLabel="Հետախույզ օգնական. ով է գնում ապրանքը"
        autoCorrect={false}
        style={{ minHeight: 46, borderWidth: 1, borderColor: colors.dark, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, color: colors.text, marginBottom: 8 }}
      />
      {!product.trim() ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0, minHeight: 48, marginBottom: 8 }} contentContainerStyle={{ gap: 8, alignItems: 'center', paddingVertical: 2 }}>
          {categories.filter((c) => c !== 'Այլ').map((c) => (
            <Pressable key={c} accessibilityRole="button" onPress={() => setProduct(c)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card }}>
              <Text style={styles.body}>{c}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {demand ? (
        <Text style={[styles.muted, { marginBottom: 8 }]}>
          {demand.filter((d) => d.qty_band).length} կետ գնում է «{product.trim()}», {demand.filter((d) => d.price_status === 'none').length}-ը՝ ոչ (վերջին 3 ամիս, հավելվածի պատվերներով)։ Ծավալը՝ մոտավոր, ամսական։
        </Text>
      ) : null}
      {/* SPEC §86. մեկ շարք՝ Բոլորը · ⭐ Իմ թաղամասերը · 📍 Մոտիկից…, երկրորդը՝ թաղամասերը թվով (§88.8) */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={rowStyle} contentContainerStyle={rowContent}>
        <Chip label="Բոլորը" on={district === 'all' && f === 'all'} onPress={() => { setDistrict('all'); setFilter('all'); }} />
        {myDistricts.length ? <Chip label="⭐ Իմ թաղամասերը" on={district === 'mine'} onPress={() => setDistrict(district === 'mine' ? 'all' : 'mine')} /> : null}
        {([
          { value: 'near', label: '📍 Մոտիկից' },
          ...(demand ? ([
            { value: 'many', label: '📦 Շատ է գնում' },
            { value: 'pricier', label: '🟡 Թանկ' },
            { value: 'cheaper', label: '🟢 Էժան' },
            { value: 'none', label: '🔴 Չի գնում' },
          ] as const) : []),
        ] as { value: Filter; label: string }[]).map((o) => (
          <Chip key={o.value} label={o.label} on={f === o.value} onPress={() => setFilter(f === o.value ? 'all' : o.value)} />
        ))}
      </ScrollView>
      {byDistrict.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[rowStyle, { marginBottom: 8 }]} contentContainerStyle={rowContent}>
          {byDistrict.map(({ d, n }) => (
            <Chip key={d} label={`${myDistricts.includes(d) ? '⭐ ' : ''}${d} · ${n}`} on={district === d} onPress={() => setDistrict(district === d ? 'all' : d)} />
          ))}
        </ScrollView>
      ) : <View style={{ height: 8 }} />}
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {rows && list.length === 0 ? <Text style={styles.muted}>Ոչինչ չգտնվեց</Text> : null}
        {perms.includes('shops_new') && list.length ? <Text style={styles.muted}>{why}</Text> : null}
        {offerable.length > 1 ? (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: allOn }} onPress={() => setPick(allOn ? [] : offerable.slice(0, MAX_OFFER).map((r) => r.id))}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 20, color: colors.primaryText }}>{allOn ? '☑' : '☐'}</Text>
            <Text style={styles.body}>Ընտրել բոլորը ցանկում ({Math.min(offerable.length, MAX_OFFER)}{offerable.length > MAX_OFFER ? `, առավելագույնը ${MAX_OFFER}` : ''})</Text>
          </Pressable>
        ) : null}
        {list.map((r) => (
          <View key={r.id} style={[styles.card, { gap: 4 }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
              {canOffer(r) ? (
                <Pressable accessibilityRole="checkbox" accessibilityLabel={`Ընտրել՝ ${r.name}`} accessibilityState={{ checked: pick.includes(r.id) }} onPress={() => toggle(r.id)} hitSlop={8} style={{ justifyContent: 'center' }}>
                  <Text style={{ fontSize: 22, color: colors.primaryText }}>{pick.includes(r.id) ? '☑' : '☐'}</Text>
                </Pressable>
              ) : null}
              <ShopLogo name={r.name} uri={r.logo_url ?? shops.find((x) => x.id === r.id)?.logoUrl} />
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{isMine(r) ? '⭐ ' : ''}{r.name}</Text>
                <BadgeLine kind="shop" id={r.id} />
              </View>
              {r.is_client ? <Pill text="Ձեր հաճախորդն է" /> : null}
            </View>
            <Text style={styles.muted}>
              {placeLine(r.district, r.address)}
              {r.distance_km != null ? ` · 📍 ${r.distance_km} կմ` : ''}
            </Text>
            {r.price_status && statusLabel[r.price_status] ? (
              <Text style={{ color: statusLabel[r.price_status].color, fontWeight: '600' }}>{statusLabel[r.price_status].text}</Text>
            ) : null}
            {r.qty_band ? (
              <Text style={styles.body}>
                ≈ {r.qty_band} {r.unit}/ամիս · վերջինը՝ {r.last_band}
              </Text>
            ) : null}
            {r.contact_person ? <Text style={styles.body}>{r.contact_person}</Text> : null}
            {r.phone ? (
              <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${r.phone}`)} hitSlop={8}>
                <Text style={{ color: colors.primaryText, fontWeight: '600' }}>📞 {r.phone}</Text>
              </Pressable>
            ) : null}
            {!r.is_client && perms.includes('shops_new') ? (
              links.some((l) => l.shopId === r.id) || sent[r.id] ? (
                <Text style={styles.muted}>{sent[r.id] ?? 'Առաջարկը / հայտը սպասում է'}</Text>
              ) : (
                <Button
                  kind="outline"
                  label="🤝 Առաջարկել համագործակցություն"
                  onPress={async () => setSent({ ...sent, [r.id]: (await offerPartnership(r.id)) ?? '✓ Առաջարկը ուղարկված է' })}
                />
              )
            ) : null}
          </View>
        ))}
      </ScrollView>
      {picked.length ? (
        <Button label={busy ? 'Ուղարկվում է…' : `🤝 Առաջարկել ընտրվածներին (${Math.min(picked.length, MAX_OFFER)})`} disabled={busy} onPress={sendMany} style={{ marginTop: 8 }} />
      ) : null}
    </Screen>
  );
}
