// SPEC §120. Դատարկ հաշիվ. «➕ Բացել իմ ֆիրման / գնորդի հաշիվը» և մենեջերի «🏪 Իմ գնորդները»՝ պատմությունը մնում է մարդու մոտ
import { t } from '@/lib/i18n';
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

/** §209. 🏢 Բացել ֆիրմա. գնորդի ֆիրմա (տնօրենը՝ «Ես» կամ հրավեր կոդով) կամ մատակարարի ֆիրմա */
export function StartPlace() {
  const { reload } = useStore();
  const [kind, setKind] = useState<Kind>('shop');
  const [shopKind, setShopKind] = useState('');
  const [name, setName] = useState('');
  const [district, setDistrict] = useState('');
  const [director, setDirector] = useState<'me' | 'invite' | ''>('');
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // գրանցվելիս ընտրած տեսակը (օր.՝ «Ճաշարան»)՝ արդեն նշված
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setShopKind((x) => x || ((data.user?.user_metadata?.shop_kind as string) ?? '')));
  }, []);
  const ready = name.trim() && (kind === 'firm' || (shopKind && district && director));
  const start = async () => {
    setBusy(true);
    setErr(null);
    const { data, error } = kind === 'firm'
      ? await supabase.rpc('start_my_place', { p_kind: 'firm', p_name: name.trim() })
      : await supabase.rpc('open_buyer_firm', { p_name: name.trim(), p_kind: shopKind, p_district: district, p_director: director === 'me' });
    setBusy(false);
    if (error) return setErr(t(error.message));
    if (typeof data === 'string' && data) return setCode(data);
    await reload();
  };
  if (code) {
    return (
      <Card style={{ ...thin(), gap: 10, borderColor: colors.primary, borderWidth: 1 }}>
        <Text style={head()}>{t('✓ Ֆիրման բացված է')}</Text>
        <Text style={styles.body}>{t('Տվեք այս կոդը ֆիրմայի տնօրենին. թող գրանցվի, ընտրի «🔑 Ֆիրմայի աշխատող» և գրի կոդը։ Նա կդառնա տնօրեն, դուք՝ աշխատող։ Կոդը գործում է 48 ժամ։')}</Text>
        <Text selectable style={{ fontSize: 34, letterSpacing: 6, textAlign: 'center', color: colors.text }}>{code}</Text>
        <Button label={t('Շարունակել ›')} onPress={reload} />
      </Card>
    );
  }
  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <Text style={head()}>{t('🏢 Բացել ֆիրմա')}</Text>
      <Chips<Kind> options={[{ value: 'shop', label: t('🛒 Գնորդ') }, { value: 'firm', label: t('🏭 Մատակարար') }]} value={kind} onChange={setKind} />
      {kind === 'shop' ? (
        <>
          <Chips options={shopKinds.map((x) => ({ value: x, label: t(x) }))} value={shopKind} onChange={setShopKind} />
          <Field label={t('Ցուցանակի անունը (օր.՝ «Կետ»)')} value={name} onChangeText={setName} />
          <Text style={styles.muted}>{t('Թաղամաս / մարզ')}</Text>
          <Chips options={[...districts, ...regions].map((d) => ({ value: d, label: t(d) }))} value={district} onChange={setDistrict} />
          <Text style={styles.muted}>{t('Ո՞վ է ֆիրմայի տնօրենը')}</Text>
          <Chips<'me' | 'invite'> options={[{ value: 'me', label: t('👑 Ես եմ') }, { value: 'invite', label: t('📨 Հրավիրել տնօրենին կոդով') }]} value={director || null} onChange={setDirector} />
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
