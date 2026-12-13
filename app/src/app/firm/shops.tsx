// Բոլոր սպառողները (ռեստորաններ, սրճարաններ...)՝ մատակարարի համար. գտնել, զանգել, առաջարկել
import { RefreshScroll } from '@/components/refresh-scroll';
import { BadgeLine } from '@/components/score';
import { useBadges } from '@/lib/scores';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { firmHasAdmin, placeLine } from '@/lib/rules';
import { useEffect, useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { districts } from '@/lib/districts';
import { CategorySelect } from '@/components/category-select';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Pill, Screen, ShopLogo, styles, Title } from '@/lib/ui';
import { HelpBox } from '@/components/guide';

type Row = { id: string; name: string; district: string | null; address: string | null; phone: string | null; contact_person: string | null; distance_km: number | null; is_client: boolean; logo_url?: string | null };
/** «Հետախույզ օգնական»՝ ծավալը միայն միջակայքով, առանց մատակարարի և գնի */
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

export default function AllShops() {
  const { session, perms, offerPartnership, links, shops, employees, firms, sync, products } = useStore();
  const { demand: fromHome } = useLocalSearchParams<{ demand?: string }>();
  // լռելյայն՝ «Բոլորը», մենեջերի թաղամասերի սպառողները՝ վերևում ⭐-ով (SPEC §86)
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const myDistricts = me?.role === 'manager' ? (me.districts ?? []) : [];
  // §125. Հետախույզ՝ միայն տնօրեն ունեցող ֆիրմային (բազան էլ է փակում)
  const locked = !!me && !firmHasAdmin(employees, firms.find((f) => f.id === me.firmId));
  // §136. Փնտրել կարելի է միայն իր ապրանքները (բազան էլ է փակում)
  const own = products.filter((p) => p.firmId === me?.firmId && !p.archived);
  const ownCats = [...new Set(own.map((p) => p.category).filter((c): c is string => !!c))];
  const [sent, setSent] = useState<Record<string, string>>({});
  // «Առաջարկել ընտրվածներին» (SPEC §79)
  const [pick, setPick] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [district, setDistrict] = useState('all');
  // մեկ ֆիլտր (SPEC §61). մոտիկից/շատ է գնում՝ դասավորում են, մյուսները՝ ըստ ձեր գնի համեմատության
  const [filter, setFilter] = useState<Filter>('all');
  const [product, setProduct] = useState('');
  const typed = product.trim().toLowerCase();
  const hints = typed.length >= 2 ? own.filter((p) => p.name.toLowerCase().includes(typed) && p.name.toLowerCase() !== typed).slice(0, 6) : [];
  const [demand, setDemand] = useState<Demand[] | null>(null);
  const loadDirectory = () => supabase.rpc('shop_directory').then(({ data }) => setRows((data ?? []) as Row[]));
  useEffect(() => {
    loadDirectory();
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
  const mine = (r: Row) => myDistricts.includes(r.district ?? '');
  const base = ((demand ?? rows ?? []) as (Row & Partial<Demand>)[]).filter((r) => f === 'all' || f === 'near' || f === 'many' ? true : r.price_status === f);
  // թաղամասերը՝ սպառողների թվով (SPEC §88.8), շատը՝ առաջինը
  const byDistrict = [...base.reduce((m, r) => (r.district ? m.set(r.district, (m.get(r.district) ?? 0) + 1) : m), new Map<string, number>())]
    .filter(([d]) => districts.includes(d)).sort((a, b) => b[1] - a[1]);
  const list = base
    .filter((r) => district === 'all' || (district === 'mine' ? mine(r) : r.district === district))
    .sort((a, b) => Number(mine(b)) - Number(mine(a)) ||
      (f === 'near' ? (a.distance_km ?? 1e9) - (b.distance_km ?? 1e9)
      : f === 'many' ? bandRank(b.qty_band) - bandRank(a.qty_band)
      : demand ? 0 : lvl(b.id) - lvl(a.id) || a.name.localeCompare(b.name, 'hy')));   // SPEC §72. բարձր դիրքը՝ առաջինը

  const canOffer = (r: Row) => !r.is_client && perms.includes('shops_new') && !links.some((l) => l.shopId === r.id) && !sent[r.id];
  const offerable = list.filter(canOffer);
  const picked = pick.filter((id) => offerable.some((r) => r.id === id));
  const toggle = (id: string) => setPick(pick.includes(id) ? pick.filter((x) => x !== id) : [...pick, id]);
  // ինչու միայն N (SPEC §88.7)
  const clients = list.filter((r) => r.is_client).length;
  const waiting = list.filter((r) => !r.is_client && (links.some((l) => l.shopId === r.id) || sent[r.id])).length;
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
    sync();
  };

  if (locked) {
    return (
      <Screen>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        {/* §150. փակ էջում՝ միայն բացատրությունը, քայլերը՝ բացվելուց հետո */}
        <HelpBox id="scout" brief />
        <Card style={{ gap: 8, alignItems: 'center', paddingVertical: 24 }}>
          <Text style={{ fontSize: 40 }}>🔒</Text>
          <Text style={[styles.strong, { fontSize: 18, textAlign: 'center' }]}>Հետախույզը՝ թիմով ընկերությունների համար</Text>
          <Text style={[styles.muted, { textAlign: 'center' }]}>Հրավիրեք ընկերության տնօրենին, և Հետախույզը կբացվի ձեր բոլոր մենեջերների մոտ։</Text>
          {/* §134. տնօրենի կոդը՝ «Իմ թիմը»-ում */}
          <Button label="👑 Հրավիրել տնօրենին" onPress={() => router.push('/manager/team')} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={rows ? `${rows.length} սպառող (սպառող, ռեստորան, սրճարան…)` : undefined}>🕵️ Հետախույզ օգնական</Title>
      </View>
      <TextInput placeholderTextColor={colors.textMuted}
        importantForAutofill="no"
        value={product}
        onChangeText={setProduct}
        placeholder="🔎 Ո՞վ է գնում ձեր ապրանքը… (օր.՝ ձեթ)"
        autoFocus={fromHome === '1'}
        accessibilityLabel="Ով է գնում ապրանքը"
        autoCorrect={false}
        style={{ minHeight: 46, borderWidth: 1, borderColor: colors.dark, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, color: colors.text, marginBottom: 8 }}
      />
      {!product.trim() ? (
        <View style={{ marginBottom: 8 }}>
          <CategorySelect value={[]} onChange={(v) => setProduct(v[0] ?? '')} only={ownCats} label="Կամ ընտրեք ձեր ապրանքների կատեգորիան" />
        </View>
      ) : null}
      {hints.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
          {hints.map((h) => (
            <Pressable key={h.id} accessibilityRole="button" onPress={() => setProduct(h.name)}
              style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: radius.md, backgroundColor: colors.primarySoft }}>
              <Text style={{ color: colors.primaryText, fontWeight: '600' }}>{h.name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      {demand && demand.length === 0 ? (
        <Card style={{ gap: 8, marginBottom: 8, borderColor: '#D99A1E', borderWidth: 1 }}>
          <Text style={styles.body}>⚠️ «{product.trim()}» ապրանքը դուք չեք վաճառում, դրա համար չենք կարող ցույց տալ, թե ով է այն գնում։ Ավելացրեք այն «Իմ ապրանքներ»-ում, և Հետախույզը կաշխատի։</Text>
          <Button label="+ Ավելացնել ապրանք" onPress={() => router.push('/firm/products')} />
        </Card>
      ) : null}
      {demand && demand.length ? (
        <Text style={[styles.muted, { marginBottom: 8 }]}>
          {demand.filter((d) => d.qty_band).length} կետ գնում է «{product.trim()}», {demand.filter((d) => d.price_status === 'none').length}-ը՝ ոչ (վերջին 3 ամիս, հավելվածի պատվերներով)։ Ծավալը՝ մոտավոր, ամսական։
        </Text>
      ) : null}
      {/* §152. ամեն ֆիլտր՝ մեկ սահող շարքում (ոչ 3 շարք) */}
      <View style={{ gap: 8, marginBottom: 10 }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Chips<Filter>
          options={[
            { value: 'all', label: 'Բոլորը' },
            { value: 'near', label: '📍 Մոտիկից' },
            ...(demand ? ([
              { value: 'many', label: '📦 Շատ է գնում' },
              { value: 'pricier', label: '🟡 Թանկ' },
              { value: 'cheaper', label: '🟢 Էժան' },
              { value: 'none', label: '🔴 Չի գնում' },
            ] as const) : []),
          ]}
          value={f}
          onChange={setFilter}
        />
        </ScrollView>
        {/* թաղամասեր՝ մեկ շարքում, թվով (SPEC §86, §88.8) */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <Chips
          options={[
            { value: 'all', label: `Բոլորը · ${base.length}` },
            ...(base.some(mine) ? [{ value: 'mine', label: `⭐ Իմ թաղամասերը · ${base.filter(mine).length}` }] : []),
            ...byDistrict.map(([d, n]) => ({ value: d, label: `${myDistricts.includes(d) ? '⭐ ' : ''}${d} · ${n}` })),
          ]}
          value={district}
          onChange={setDistrict}
        />
        </ScrollView>
      </View>
      <RefreshScroll onRefresh={loadDirectory} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {/* §159. առանց 1–4 քայլերի; 💡 «հրավիրեք տնօրենին»՝ միայն մենեջերին */}
        <HelpBox id="scout" noSteps brief={me?.role === 'admin'} />
        {rows && list.length === 0 && !(demand && !demand.length) ? <Text style={styles.muted}>Ոչինչ չգտնվեց</Text> : null}
        {/* §152. ամփոփումը՝ վերևում (ներքևում կտրվում էր) */}
        {list.length > 0 && perms.includes('shops_new') ? (
          <Text style={styles.muted}>
            {offerable.length}-ին կարող եք առաջարկել{clients ? ` · ${clients}-ը ձեր հաճախորդն է` : ''}{waiting ? ` · ${waiting}-ին արդեն առաջարկել եք` : ''}
          </Text>
        ) : null}
        {offerable.length > 1 ? (
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: allOn }} onPress={() => setPick(allOn ? [] : offerable.slice(0, MAX_OFFER).map((r) => r.id))}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={{ fontSize: 20, color: colors.primaryText }}>{allOn ? '☑' : '☐'}</Text>
            <Text style={styles.body}>{offerable.length > MAX_OFFER ? `Ընտրել առաջին ${MAX_OFFER}-ը (մեկ անգամում՝ մինչև ${MAX_OFFER})` : `Ընտրել բոլորը (${offerable.length})`}</Text>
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
                <Text style={styles.strong}>{mine(r) ? '⭐ ' : ''}{r.name}</Text>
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
      </RefreshScroll>
      {picked.length ? (
        <Button label={busy ? 'Ուղարկվում է…' : `🤝 Առաջարկել ընտրվածներին (${Math.min(picked.length, MAX_OFFER)})`} disabled={busy} onPress={sendMany} style={{ marginTop: 8 }} />
      ) : null}
    </Screen>
  );
}
