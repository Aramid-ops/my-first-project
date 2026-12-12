// SPEC §120. Դատարկ հաշիվ. «➕ Բացել իմ ֆիրման / սպառողի հաշիվը» և մենեջերի «🏪 Իմ սպառողները»՝ պատմությունը մնում է մարդու մոտ
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Chips, Field, styles } from '@/lib/ui';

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
    <Card style={{ gap: 10 }}>
      <Text style={styles.strong}>➕ Բացել իմ ֆիրման / սպառողի հաշիվը</Text>
      <Chips<Kind> options={[{ value: 'firm', label: '🏭 Մատակարար (մենեջեր)' }, { value: 'shop', label: '🛒 Սպառող' }]} value={kind} onChange={setKind} />
      <Field label={kind === 'firm' ? 'Ֆիրմայի անունը' : 'Անունը (սպառող, ռեստորան…)'} value={name} onChangeText={setName} />
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      <Button label={busy ? '…' : 'Բացել'} disabled={busy || !name.trim()} onPress={start} />
    </Card>
  );
}

type Row = { shop_id: string; name: string; code: string | null; district: string | null; firm_name: string; since: string; until: string | null };
const d = (s: string) => new Date(s).toLocaleDateString('hy-AM', { month: 'short', year: 'numeric' });

/** Մենեջերի սպառողները (այժմյան և նախկին). միայն անուն, կոդ, թաղամաս */
export function ShopHistory() {
  const [rows, setRows] = useState<Row[]>([]);
  useEffect(() => {
    supabase.rpc('my_shop_history').then(({ data }) => setRows((data ?? []) as Row[]));
  }, []);
  if (!rows.length) return null;
  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.strong}>🏪 Իմ սպառողները ({rows.length})</Text>
      <Text style={styles.muted}>Ձեր աշխատած սպառողները մնում են ձեզ մոտ, նաև ֆիրմայից դուրս գալուց հետո</Text>
      {rows.map((r) => (
        <View key={`${r.shop_id}-${r.since}`} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={styles.body}>{r.name}{r.code ? ` · ${r.code}` : ''}</Text>
            <Text style={styles.muted}>{[r.district, r.firm_name].filter(Boolean).join(' · ')}</Text>
          </View>
          <Text style={styles.muted}>{d(r.since)} – {r.until ? d(r.until) : 'հիմա'}</Text>
        </View>
      ))}
    </Card>
  );
}
