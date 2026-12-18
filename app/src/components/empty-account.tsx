// SPEC §120. Դատարկ հաշիվ. «➕ Բացել իմ ֆիրման / գնորդի հաշիվը» և մենեջերի «🏪 Իմ գնորդները»՝ պատմությունը մնում է մարդու մոտ
import { t } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Chips, Field, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

type Kind = 'firm' | 'shop';

export function StartPlace() {
  const { reload } = useStore();
  const [kind, setKind] = useState<Kind>('firm');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const start = async () => {
    setBusy(true);
    setErr(null);
    const { error } = await supabase.rpc('start_my_place', { p_kind: kind, p_name: name.trim() });
    setBusy(false);
    if (error) return setErr(error.message);
    await reload();
  };
  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <Text style={head()}>{t('Բացել իմ ֆիրման / գնորդի հաշիվը')}</Text>
      <Chips<Kind> options={[{ value: 'firm', label: t('🏭 Մատակարար (մենեջեր)') }, { value: 'shop', label: t('🛒 Գնորդ') }]} value={kind} onChange={setKind} />
      <Field label={kind === 'firm' ? t('Ֆիրմայի անունը') : t('Անունը (գնորդ, ռեստորան…)')} value={name} onChangeText={setName} />
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      <Button label={busy ? '…' : t('Բացել')} disabled={busy || !name.trim()} onPress={start} />
    </Card>
  );
}

type Row = { shop_id: string; name: string; code: string | null; district: string | null; firm_name: string; since: string; until: string | null };
const d = (s: string) => new Date(s).toLocaleDateString('hy-AM', { month: 'short', year: 'numeric' });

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
