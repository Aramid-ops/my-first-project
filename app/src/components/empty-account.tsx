// SPEC §120. Դատարկ հաշիվ. «🏢 Բացել ֆիրմա» (գնորդ), §214 «💼 Աշխատանքային նույնականացում» (մատակարար) և մենեջերի «🏪 Իմ գնորդները»՝ պատմությունը մնում է մարդու մոտ
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { monthName } from '@/lib/stars';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { CategorySelect } from '@/components/category-select';
import { districts, regions } from '@/lib/districts';
import { useStore } from '@/lib/store';
import { shopKinds } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Chips, Field, MultiChips, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

/** §210. 🏢 Բացել գնորդի ֆիրմա (բացողը՝ տնօրեն) */
export function StartPlace() {
  const { reload } = useStore();
  const [shopKind, setShopKind] = useState('');
  const [name, setName] = useState('');
  const [where, setWhere] = useState<'yerevan' | 'region'>('yerevan');
  const [district, setDistrict] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('open_buyer_firm', { p_name: name.trim(), p_kind: shopKind, p_district: district });
    setBusy(false);
    if (error) return setErr(t(error.message));
    await reload();
    router.replace('/shop');
  };
  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <Text style={head()}>{t('🏢 Բացել ֆիրմա')}</Text>
      <Field label={t('Ցուցանակի անունը (օր.՝ «Կետ»)')} value={name} onChangeText={setName} />
      <Text style={styles.muted}>{t('Տեսակ')}</Text>
      <Chips green options={shopKinds.map((x) => ({ value: x, label: t(x) }))} value={shopKind} onChange={setShopKind} />
      <Text style={styles.muted}>{t('Որտե՞ղ է')}</Text>
      <Chips green options={[{ value: 'yerevan' as const, label: t('Երևան') }, { value: 'region' as const, label: t('Մարզ') }]} value={where}
        onChange={(v) => { setWhere(v); setDistrict(''); }} />
      <Chips green options={(where === 'yerevan' ? districts : regions).map((d) => ({ value: d, label: t(d) }))} value={district} onChange={setDistrict} />
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      <Button label={busy ? '…' : t('Բացել')} disabled={busy || !name.trim() || !shopKind || !district} onPress={start} />
    </Card>
  );
}

/** §214. Մատակարարի «💼 Աշխատանքային նույնականացում». ինչ է վաճառում և որտեղ → ինքնուրույն մենեջեր */
export function SupplierStart() {
  const { reload } = useStore();
  const [cats, setCats] = useState<string[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('start_supplier', { p_category: cats.join('; '), p_districts: areas });
    setBusy(false);
    if (error) return setErr(t(error.message));
    await reload();
    router.replace('/');
  };
  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <Text style={head()}>{t('💼 Աշխատանքային նույնականացում')}</Text>
      <Text style={styles.muted}>{t('Նշեք, թե ինչ եք վաճառում և որտեղ եք աշխատում. դրանից հետո կարող եք ավելացնել ապրանքներ, գնորդներ և ընդունել պատվերներ։')}</Text>
      <CategorySelect multi label={t('Ինչ եք վաճառում')} value={cats} onChange={setCats} />
      <Text style={styles.muted}>{t('Որտե՞ղ եք աշխատում (կարելի է մի քանիսը)')}</Text>
      <MultiChips options={[...districts, ...regions]} value={areas} onChange={setAreas} />
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      <Button label={busy ? '…' : t('Սկսել աշխատանքը')} disabled={busy || !cats.length || !areas.length} onPress={start} />
    </Card>
  );
}

type Row = { shop_id: string; name: string; code: string | null; district: string | null; firm_name: string; since: string; until: string | null };
const d = (s: string) => monthName(s);

/** Մենեջերի գնորդները (այժմյան և նախկին). միայն անուն, կոդ, թաղամաս */
export function ShopHistory() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    supabase.rpc('my_shop_history').then(({ data }) => setRows((data ?? []) as Row[]));
  }, []);
  if (!rows.length) return null;
  return (
    <Card style={{ ...thin(), gap: 8 }}>
      <Text style={head()}>{t('Իմ գնորդները ({a})', { a: rows.length })}</Text>
      <Text style={styles.muted}>{t('Ձեր աշխատած գնորդները մնում են ձեզ մոտ, նաև ֆիրմայից դուրս գալուց հետո')}</Text>
      {rows.map((r) => (
        <View key={`${r.shop_id}-${r.since}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.body}>{r.name}{r.code ? ` · ${r.code}` : ''}</Text>
            <Text style={styles.muted}>{[r.district, r.firm_name].filter(Boolean).join(' · ')}</Text>
          </View>
          <Text style={styles.muted}>{d(r.since)} – {r.until ? d(r.until) : t('հիմա')}</Text>
        </View>
      ))}
    </Card>
  );
}
