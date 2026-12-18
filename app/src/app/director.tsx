// SPEC §63. 👑 Տնօրենի հրավեր (/director?code=…)։ Առանց հաշվի՝ գրանցում «Ֆիրմա» կոդով,
// հաշվով՝ լրացնում է ֆիրմայի տվյալները → հայտ → մենք ստուգում ենք 24 ժամում։
// Եթե տնօրենն արդեն ունի ֆիրմա, այս ֆիրման նրա մոտ կդառնա նոր ճյուղ (⇄)։
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { isValidPhone, normalizePhone } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Field, Screen, styles } from '@/lib/ui';
import { thin } from '@/components/thin';

export default function Director() {
  const { code: param } = useLocalSearchParams<{ code?: string }>();
  const { ready, userEmail, employees, session } = useStore();
  const [code, setCode] = useState((param ?? '').toUpperCase());
  const [firm, setFirm] = useState<{ firm_id: string; name: string } | null | undefined>(undefined);
  const [f, setF] = useState({ firm_name: '', tax_id: '', address: '', firm_phone: '', name: '', phone: '' });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));

  useEffect(() => {
    if (code.length !== 8) return;
    let live = true;
    supabase.rpc('director_code_firm', { p_code: code }).then(({ data }) => {
      if (!live) return;
      const x = ((data ?? []) as { firm_id: string; name: string }[])[0] ?? null;
      setFirm(x);
      if (x) setF((y) => ({ ...y, firm_name: y.firm_name || x.name }));
    });
    return () => {
      live = false;
    };
  }, [code]);

  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const problem = f.firm_name.trim().length < 2 ? t('Գրեք ֆիրմայի անունը')
    : f.tax_id.length !== 8 ? t('ՀՎՀՀ-ն՝ 8 թիվ')
    : f.address.trim().length < 3 ? t('Գրեք ֆիրմայի հասցեն')
    : !isValidPhone(f.firm_phone) ? t('Գրեք ֆիրմային պատկանող հեռախոսը')
    : f.name.trim().length < 2 ? t('Գրեք ձեր անունը') : null;

  const send = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('claim_by_director_code', {
      p_code: code,
      p_data: { ...f, firm_phone: normalizePhone(f.firm_phone), phone: f.phone ? normalizePhone(f.phone) : '' },
    });
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: t('✓ Ուղարկված է։ Կստուգենք 24 ժամում, և ֆիրման կստանա «✓ Ստուգված» նշանը։') });
  };

  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <View style={{ gap: 2 }}>
          <Text style={styles.sub}>{firm ? `«${firm.name}»` : t('Մատակարար')}</Text>
          <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }}>{t('Տնօրենի հրավեր')}</Text>
        </View>
        <Card style={{ ...thin(), gap: 8 }}>
          <Text style={styles.body}>
            {t('Մենեջերը ձեզ հրավիրում է որպես ֆիրմայի տնօրեն կամ անմիջական ղեկավար։ Դուք կտեսնեք թիմի ամբողջ աշխատանքը՝ պատվերներ, գծեր, վարորդներ, վճարումներ, և կորոշեք գծերը, օրերը, ժամերը և ով որ գծում է։')}
          </Text>
          <Text style={styles.muted}>{t('Ստուգված ֆիրման գնորդների որոնման մեջ հայտնվում է վերևում։')}</Text>
        </Card>

        {!param ? <Field label={t("Տնօրենի կոդ (8 նշան)")} value={code} onChangeText={(v) => { setCode(v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8)); setFirm(undefined); }} /> : null}
        {firm === null ? <Text style={{ color: colors.warnText }}>{t('Կոդը սխալ է կամ ժամկետն անցել է. խնդրեք մենեջերից նորը')}</Text> : null}

        {firm && ready && !userEmail ? (
          <Card style={{ ...thin(), gap: 10 }}>
            <Button label={t("Գրանցվել որպես տնօրեն")} onPress={() => router.push(`/signup?dcode=${code}`)} />
            <Text style={styles.muted}>{t('Արդեն ունե՞ք հաշիվ. մուտք գործեք և նորից բացեք այս հղումը')}</Text>
            <Button kind="outline" label={t("Մուտք")} onPress={() => router.replace('/')} />
          </Card>
        ) : null}

        {firm && userEmail && !msg?.ok ? (
          <Card style={{ ...thin(), gap: 10 }}>
            {me ? <Text style={styles.muted}>{t('Դուք արդեն ֆիրմայում եք. հաստատելուց հետո «{a}»-ը ձեզ մոտ կլինի նոր ճյուղ (⇄)։', { a: firm.name })}</Text> : null}
            <Field label={t("Ֆիրմայի անունը")} value={f.firm_name} onChangeText={set('firm_name')} />
            <Field label={t("ՀՎՀՀ")} value={f.tax_id} onChangeText={(v) => set('tax_id')(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" />
            <Field label={t("Ֆիրմայի հասցեն")} value={f.address} onChangeText={set('address')} />
            <Field label={t("Ֆիրմային պատկանող հեռախոս")} value={f.firm_phone} onChangeText={set('firm_phone')} keyboardType="phone-pad" />
            <Field label={t("Ձեր անունը")} value={f.name} onChangeText={set('name')} />
            <Field label={t("Ձեր հեռախոսը (ըստ ցանկ.)")} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
            {problem && f.name ? <Text style={[styles.muted, { textAlign: 'center' }]}>{problem}</Text> : null}
            <Button label={busy ? t('Ուղարկվում է…') : t('Ուղարկել ստուգման')} disabled={busy || !!problem} onPress={send} />
          </Card>
        ) : null}
        {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText, textAlign: 'center' }}>{msg.text}</Text> : null}
        {msg?.ok ? <Button kind="outline" label={t("Գլխավոր")} onPress={() => router.replace('/')} /> : null}
      </ScrollView>
    </Screen>
  );
}
