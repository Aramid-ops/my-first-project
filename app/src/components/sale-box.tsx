// SPEC §145, §149. 🏷 Ապրանքի զեղչ բոլոր գնորդների համար. % կամ նոր գին + ժամկետ (կամ ♾)։ Դնել/մեծացնել՝ միշտ, հանել՝ միայն գների ժամերին
import { head } from '@/components/thin';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { FOREVER, offPct, saleNow, saleUntilText, usePriceHours } from '@/lib/prices';
import { formatAmd } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import type { Product } from '@/lib/types';
import { Button, Chips, Field, styles } from '@/lib/ui';

const DAYS = ['1', '3', '7', '15', '30', FOREVER];
const small = { fontSize: 12 };

export function SaleBox({ p, onDone }: { p: Product; onDone: (msg: string) => void }) {
  const hours = usePriceHours();
  const cur = saleNow(p);
  const [val, setVal] = useState('');
  const [mode, setMode] = useState<'pct' | 'amd'>('pct');
  const [days, setDays] = useState('7');
  const [busy, setBusy] = useState(false);
  const v = Number(val.replace(',', '.')) || 0;
  const salePrice = mode === 'pct' ? (v > 0 && v < 100 ? Math.round(p.price * (1 - v / 100)) : 0) : v;
  const ok = salePrice > 0 && salePrice < p.price && (!cur || salePrice <= cur);

  const save = async (price: number | null) => {
    setBusy(true);
    const until = !price ? null : days === FOREVER ? FOREVER : new Date(Date.now() + Number(days) * 86400_000).toISOString();
    const { error } = await supabase.from('products').update({ sale_price: price, sale_until: until }).eq('id', p.id);
    setBusy(false);
    if (error) return onDone(error.message);
    setVal('');
    onDone(price ? `🏷 Զեղչը դրված է՝ ${formatAmd(price)} (−${offPct(price, p.price)}%)` : 'Զեղչը հանված է');
  };

  return (
    <View style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={head()}>Զեղչ բոլոր գնորդների համար</Text>
      <Text style={[styles.muted, small]}>Գինը իջեցնել կարող եք ցանկացած ժամի, միանում է միանգամից։</Text>
      {cur ? (
        <Text style={[styles.body, { color: colors.danger }]}>
          Հիմա՝ {formatAmd(cur)} (−{offPct(cur, p.price)}%) · {saleUntilText(p.saleUntil!)}
        </Text>
      ) : null}
      <Chips options={[{ value: 'pct', label: '% զեղչ' }, { value: 'amd', label: '֏ նոր գին' }]} value={mode} onChange={(m) => { setMode(m); setVal(''); }} />
      <Text style={[styles.muted, small]}>{mode === 'pct' ? 'Օր.՝ 10 = գինը 10%-ով պակաս' : 'Գրեք նոր գինը, օր.՝ 590'}</Text>
      <Field label={mode === 'pct' ? 'Զեղչ՝ %' : 'Նոր գին՝ ֏'} value={val} onChangeText={(t) => setVal(t.replace(/[^\d.,]/g, ''))} keyboardType="number-pad" />
      {ok ? <Text style={styles.muted}>Գնորդները կտեսնեն {formatAmd(p.price)} → {formatAmd(salePrice)} (−{offPct(salePrice, p.price)}%)</Text> : null}
      <Chips options={DAYS.map((d) => ({ value: d, label: d === FOREVER ? '♾' : `${d} օր` }))} value={days} onChange={setDays} />
      <Text style={[styles.muted, small]}>
        {days === FOREVER ? 'Զեղչը կմնա, մինչև սեղմեք «Հանել զեղչը»' : `${days} օրից զեղչն ինքն իրեն կանջատվի, որ չմոռանաք`}
      </Text>
      <Button label={busy ? '…' : '🏷 Դնել զեղչը'} disabled={busy || !ok} onPress={() => save(salePrice)} />
      {cur ? (
        <>
          <Button kind="outline" label="Հանել զեղչը" disabled={busy || !hours.openNow} onPress={() => save(null)} />
          <Text style={[styles.muted, small]}>
            Հանելը գինը բարձրացնում է, ուստի կարելի է միայն {hours.open}:00–{hours.close}:00{hours.openNow ? '' : ' (հիմա՝ ոչ)'}։
          </Text>
        </>
      ) : null}
    </View>
  );
}
