// SPEC §145. 🏷 Ապրանքի զեղչ բոլոր սպառողների համար. % կամ նոր գին + ժամկետ։ Դնել/մեծացնել՝ միշտ, հանել՝ միայն գների ժամերին
import { useState } from 'react';
import { Text, View } from 'react-native';

import { offPct, saleNow, usePriceHours } from '@/lib/prices';
import { formatAmd } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import type { Product } from '@/lib/types';
import { Button, Chips, Field, styles } from '@/lib/ui';

const DAYS = [1, 3, 7, 14, 30];

export function SaleBox({ p, onDone }: { p: Product; onDone: (msg: string) => void }) {
  const hours = usePriceHours();
  const cur = saleNow(p);
  const [val, setVal] = useState('');
  const [mode, setMode] = useState<'pct' | 'amd'>('pct');
  const [days, setDays] = useState(7);
  const [busy, setBusy] = useState(false);
  const v = Number(val.replace(',', '.')) || 0;
  const salePrice = mode === 'pct' ? (v > 0 && v < 100 ? Math.round(p.price * (1 - v / 100)) : 0) : v;
  const ok = salePrice > 0 && salePrice < p.price && (!cur || salePrice <= cur);

  const save = async (price: number | null) => {
    setBusy(true);
    const until = price ? new Date(Date.now() + days * 86400_000).toISOString() : null;
    const { error } = await supabase.from('products').update({ sale_price: price, sale_until: until }).eq('id', p.id);
    setBusy(false);
    if (error) return onDone(error.message);
    setVal('');
    onDone(price ? `🏷 Զեղչը դրված է՝ ${formatAmd(price)} (−${offPct(price, p.price)}%)` : 'Զեղչը հանված է');
  };

  return (
    <View style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={styles.strong}>🏷 Զեղչ բոլոր սպառողների համար</Text>
      {cur ? (
        <Text style={[styles.body, { color: colors.danger }]}>
          Հիմա՝ {formatAmd(cur)} (−{offPct(cur, p.price)}%) · մինչև {new Date(p.saleUntil!).toLocaleDateString('hy-AM')}
        </Text>
      ) : null}
      <Chips options={[{ value: 'pct', label: '% զեղչ' }, { value: 'amd', label: '֏ նոր գին' }]} value={mode} onChange={(m) => { setMode(m as 'pct' | 'amd'); setVal(''); }} />
      <Field label={mode === 'pct' ? 'Զեղչ՝ % (օր.՝ 10)' : 'Նոր գին՝ ֏ (օր.՝ 590)'} value={val} onChangeText={(t) => setVal(t.replace(/[^\d.,]/g, ''))} keyboardType="number-pad" />
      {ok ? <Text style={styles.muted}>Սպառողները կտեսնեն {formatAmd(p.price)} → {formatAmd(salePrice)} (−{offPct(salePrice, p.price)}%)</Text> : null}
      <Chips options={DAYS.map((d) => ({ value: String(d), label: `${d} օր` }))} value={String(days)} onChange={(d) => setDays(Number(d))} />
      <Button label={busy ? '…' : '🏷 Դնել զեղչը'} disabled={busy || !ok} onPress={() => save(salePrice)} />
      {cur ? (
        <Button kind="outline" label="Հանել զեղչը" disabled={busy || !hours.openNow} onPress={() => save(null)} />
      ) : null}
      <Text style={styles.muted}>
        Զեղչը երևում է միանգամից։ Հանել կարելի է միայն {hours.open}:00–{hours.close}:00{cur && !hours.openNow ? ' (հիմա՝ ոչ)' : ''}, կամ այն կավարտվի ինքը։
      </Text>
    </View>
  );
}
