// «Վճարել եմ» ձև (գումար, եղանակ, նշում, չեկ)՝ գնորդի «Հաշիվներ» և բիզնեսի հաշվետարի էջերում (§212)
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { pickPrivateDoc } from '@/lib/media';
import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { paymentMethodLabel, type PaymentMethod } from '@/lib/types';
import { Button, Chips, Field, styles } from '@/lib/ui';

export function PayForm({ shopId, firmId, firmName, max, onDone, onCancel }: {
  shopId: string; firmId: string; firmName: string; max: number; onDone: (msg: string, ok: boolean) => void; onCancel: () => void;
}) {
  const { markPaid } = useStore();
  const [amount, setAmount] = useState(String(max));
  const [method, setMethod] = useState<PaymentMethod>('transfer');
  const [note, setNote] = useState('');
  const [receipt, setReceipt] = useState<string>();
  const [busy, setBusy] = useState(false);
  return (
    <View style={{ gap: 10 }}>
      <Field label={t('Գումար (առավելագույնը՝ {sum})', { sum: formatAmd(max) })} value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ''))} keyboardType="number-pad" />
      <Text style={styles.muted}>{t('Ինչպես եք վճարել')}</Text>
      <Chips options={(Object.keys(paymentMethodLabel) as PaymentMethod[]).filter((m) => m !== 'admin').map((m) => ({ value: m, label: paymentMethodLabel[m] }))}
        value={method} onChange={setMethod} />
      <Field label={t('Նշում (օր.՝ ում եք տվել)')} value={note} onChangeText={setNote} autoComplete="off" />
      <Button kind="outline" label={receipt ? t('📎 Չեկը կցված է ✓') : t('📎 Կցել չեկ / սքրինշոթ')}
        onPress={async () => {
          const r = await pickPrivateDoc(shopId, 'receipt', 'library', 'receipts');
          if (r.path) setReceipt(r.path);
          if (r.error) onDone(r.error, false);
        }} />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="outline" label={t('Չեղարկել')} onPress={onCancel} style={{ flex: 1 }} />
        <Button label={busy ? t('Ուղարկվում է…') : t('Ուղարկել')} disabled={busy || !Number(amount) || Number(amount) > max} style={{ flex: 1 }}
          onPress={async () => {
            setBusy(true);
            const err = await markPaid(firmId, Number(amount), note.trim(), method, receipt, shopId);
            setBusy(false);
            onDone(err ?? t('✓ Ուղարկված է {sum}։ {name}-ը կհաստատի, երբ գումարը ստանա։', { sum: formatAmd(Number(amount)), name: firmName }), !err);
          }} />
      </View>
    </View>
  );
}
