// SPEC §120. Դատարկ հաշիվ. «➕ Բացել իմ ֆիրման / գնորդի հաշիվը» և մենեջերի «🏪 Իմ գնորդները»՝ պատմությունը մնում է մարդու մոտ
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { monthName } from '@/lib/stars';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { districts, regions } from '@/lib/districts';
import { useStore } from '@/lib/store';
import { shopKinds } from '@/lib/types';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Chips, Field, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

type Kind = 'firm' | 'shop';

/** §210. 🏢 Բացել ֆիրմա. գնորդի ֆիրմա (բացողը՝ տնօրեն) կամ մատակարարի ֆիրմա. buyer՝ միայն գնորդի (կանաչ) */
export function StartPlace({ buyer }: { buyer?: boolean }) {
  const { reload } = useStore();
  const [kind, setKind] = useState<Kind>('shop');
  const [shopKind, setShopKind] = useState('');
  const [name, setName] = useState('');
  const [where, setWhere] = useState<'yerevan' | 'region'>('yerevan');
  const [district, setDistrict] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const ready = name.trim() && (kind === 'firm' || (shopKind && district));
  const start = async () => {
    setBusy(true);
    setErr(null);
    const { error } = kind === 'firm'
      ? await supabase.rpc('start_my_place', { p_kind: 'firm', p_name: name.trim() })
      : await supabase.rpc('open_buyer_firm', { p_name: name.trim(), p_kind: shopKind, p_district: district });
    setBusy(false);
    if (error) return setErr(t(error.message));
    await reload();
    if (buyer) router.replace('/shop');
  };
  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <Text style={head()}>{t('🏢 Բացել ֆիրմա')}</Text>
      {buyer ? null : <Chips<Kind> options={[{ value: 'shop', label: t('🛒 Գնորդ') }, { value: 'firm', label: t('🏭 Մատակարար') }]} value={kind} onChange={setKind} />}
      {kind === 'shop' ? (
        <>
          <Field label={t('Ցուցանակի անունը (օր.՝ «Կետ»)')} value={name} onChangeText={setName} />
          <Text style={styles.muted}>{t('Տեսակ')}</Text>
          <Chips green options={shopKinds.map((x) => ({ value: x, label: t(x) }))} value={shopKind} onChange={setShopKind} />
          <Text style={styles.muted}>{t('Որտե՞ղ է')}</Text>
          <Chips green options={[{ value: 'yerevan' as const, label: t('Երևան') }, { value: 'region' as const, label: t('Մարզ') }]} value={where}
            onChange={(v) => { setWhere(v); setDistrict(''); }} />
          <Chips green options={(where === 'yerevan' ? districts : regions).map((d) => ({ value: d, label: t(d) }))} value={district} onChange={setDistrict} />
        </>
      ) : (
        <Field label={t('Ֆիրմայի անունը')} value={name} onChangeText={setName} />
      )}
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      <Button label={busy ? '…' : t('Բացել')} disabled={busy || !ready} onPress={start} />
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
