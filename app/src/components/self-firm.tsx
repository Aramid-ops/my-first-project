// §217. «🏢 Ստեղծել ֆիրմա (ես եմ տնօրենը)»՝ ինքնուրույն մենեջերը ուղարկում է ֆիրմայի տվյալները → ստուգում 24 ժամում → տնօրեն
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Text } from 'react-native';

import { head } from '@/components/thin';
import { isValidPhone, normalizePhone } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Field, styles } from '@/lib/ui';

export function SelfFirmCard({ onSent }: { onSent: () => void }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ firm_name: '', tax_id: '', address: '', firm_phone: '' });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const problem = f.firm_name.trim().length < 2 ? t('Գրեք ֆիրմայի անունը')
    : f.tax_id.length !== 8 ? t('ՀՎՀՀ-ն՝ 8 թիվ')
    : f.address.trim().length < 3 ? t('Գրեք ֆիրմայի հասցեն')
    : !isValidPhone(f.firm_phone) ? t('Գրեք ֆիրմային պատկանող հեռախոսը') : null;
  const send = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('claim_my_firm', { p_data: { ...f, firm_phone: normalizePhone(f.firm_phone) } });
    setBusy(false);
    if (error) return setErr(t(error.message));
    setOpen(false);
    onSent();
  };
  return (
    <Card style={{ gap: 10 }}>
      <Text style={head()}>{t('🏢 Ստեղծել ֆիրմա (ես եմ տնօրենը)')}</Text>
      <Text style={styles.muted}>{t('Եթե տնօրենը դուք եք, լրացրեք ֆիրմայի տվյալները։ Մենք ստուգում ենք 24 ժամում → դուք դառնում եք տնօրեն, և բացվում են ֆիրմայի բոլոր գործառույթները։')}</Text>
      {open ? (
        <>
          <Field label={t('Ֆիրմայի անունը')} value={f.firm_name} onChangeText={set('firm_name')} />
          <Field label={t('ՀՎՀՀ')} value={f.tax_id} onChangeText={(v) => set('tax_id')(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" />
          <Field label={t('Ֆիրմայի հասցեն')} value={f.address} onChangeText={set('address')} />
          <Field label={t('Ֆիրմային պատկանող հեռախոս')} value={f.firm_phone} onChangeText={set('firm_phone')} keyboardType="phone-pad" />
          {problem && f.firm_name ? <Text style={[styles.muted, { textAlign: 'center' }]}>{problem}</Text> : null}
          {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
          <Button label={busy ? t('Ուղարկվում է…') : t('Ուղարկել ստուգման')} disabled={busy || !!problem} onPress={send} />
        </>
      ) : (
        <Button kind="dark" label={t('🏢 Ստեղծել ֆիրմա')} onPress={() => setOpen(true)} />
      )}
    </Card>
  );
}
