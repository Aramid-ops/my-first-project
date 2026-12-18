// SPEC §145, §149. 🏷 Ապրանքի զեղչ բոլոր գնորդների համար. % կամ նոր գին + ժամկետ (կամ ♾)։ Դնել/մեծացնել՝ միշտ, հանել՝ միայն գների ժամերին
import { t } from '@/lib/i18n';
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
    onDone(price ? t('🏷 Զեղչը դրված է՝ {a} (−{b}%)', { a: formatAmd(price), b: offPct(price, p.price) }) : t('Զեղչը հանված է'));
  };

  return (
    <View style={{ gap: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
      <Text style={head()}>{t('Զեղչ բոլոր գնորդների համար')}</Text>
      <Text style={[styles.muted, small]}>{t('Գինը իջեցնել կարող եք ցանկացած ժամի, միանում է միանգամից։')}</Text>
      {cur ? (
        <Text style={[styles.body, { color: colors.danger }]}>
          {t('Հիմա՝ {a} (−{b}%)', { a: formatAmd(cur), b: offPct(cur, p.price) })} · {saleUntilText(p.saleUntil!)}
        </Text>
      ) : null}
      <Chips options={[{ value: 'pct', label: t('% զեղչ') }, { value: 'amd', label: t('֏ նոր գին') }]} value={mode} onChange={(m) => { setMode(m); setVal(''); }} />
      <Text style={[styles.muted, small]}>{mode === 'pct' ? t('Օր.՝ 10 = գինը 10%-ով պակաս') : t('Գրեք նոր գինը, օր.՝ 590')}</Text>
      <Field label={mode === 'pct' ? t('Զեղչ՝ %') : t('Նոր գին՝ ֏')} value={val} onChangeText={(t) => setVal(t.replace(/[^\d.,]/g, ''))} keyboardType="number-pad" />
      {ok ? <Text style={styles.muted}>{t('Գնորդները կտեսնեն {a} → {b} (−{c}%)', { a: formatAmd(p.price), b: formatAmd(salePrice), c: offPct(salePrice, p.price) })}</Text> : null}
      <Chips options={DAYS.map((d) => ({ value: d, label: d === FOREVER ? '♾' : t('{d} օր', { d }) }))} value={days} onChange={setDays} />
      <Text style={[styles.muted, small]}>
        {days === FOREVER ? t('Զեղչը կմնա, մինչև սեղմեք «Հանել զեղչը»') : t('{days} օրից զեղչն ինքն իրեն կանջատվի, որ չմոռանաք', { days })}
      </Text>
      <Button label={busy ? '…' : t('🏷 Դնել զեղչը')} disabled={busy || !ok} onPress={() => save(salePrice)} />
      {cur ? (
        <>
          <Button kind="outline" label={t("Հանել զեղչը")} disabled={busy || !hours.openNow} onPress={() => save(null)} />
          <Text style={[styles.muted, small]}>
            {t('Հանելը գինը բարձրացնում է, ուստի կարելի է միայն {a}:00–{b}:00', { a: hours.open, b: hours.close })}{hours.openNow ? '' : t(' (հիմա՝ ոչ)')}.
          </Text>
        </>
      ) : null}
    </View>
  );
}
