// Գրանցում (SPEC §39–41). Քայլ 1՝ «Ո՞վ եք», քայլ 2՝ միայն նվազագույնը + մուտքի տվյալներ։
// ՀՎՀՀ, նկար, վարորդական կարգեր և այլն՝ հետո։ §209. գնորդ՝ միայն անձը, ֆիրման (խանութը) բացում է ներսում։ Հրավերի հղումով (?code=)՝ միանգամից քայլ 2։
//   🏪 Գնորդ — տեսակ (ֆիրմայի տվյալները՝ ներսում)
//   🏭 Մատակարար — §214. միայն անձը. աշխատանքը (ինչ, որտեղ)՝ ներսում (start_supplier)
//   👑 Տնօրեն — միայն տնօրենի կոդով (?dcode=)՝ ֆիրմայի տվյալներ (ՀՎՀՀ և այլն)
//   🚗 Վարորդ, 🧮 Հաշվետար — միայն անուն և հեռախոս
//   🔑 Ֆիրմայի աշխատող — հրավերի կոդ (48 ժամ)
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { authError, isValidPhone, normalizePhone } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { StatusBar } from 'expo-status-bar';
import { AuthTitle, GhostButton, LangPill, OrLine } from '@/components/auth-kit';
import { Button, Card, Field, Screen, styles, Title } from '@/lib/ui';
import { useStore } from '@/lib/store';

type Kind = 'shop' | 'supplier' | 'firm' | 'driver' | 'accountant' | 'employee';

const kinds = (): { value: Kind; icon: string; label: string; hint: string }[] => [
  { value: 'shop', icon: '🛒', label: t('Գնորդ'), hint: t('խանութ, սուպերմարկետ, ռեստորան, սրճարան, ճաշարան, ընկերություն և այլն') },
  { value: 'supplier', icon: '🏭', label: t('Մատակարար'), hint: t('մենեջեր կամ ֆիրմա. մնացածը՝ ներսում') },
  { value: 'driver', icon: '🚗', label: t('Վարորդ'), hint: t('աշխատավայրը՝ հետո') },
  { value: 'accountant', icon: '🧮', label: t('Հաշվետար'), hint: t('ազատ մասնագետ') },
  { value: 'employee', icon: '🔑', label: t('Ֆիրմայի աշխատող'), hint: t('հրավերի կոդով') },
];

const emailOk = (e: string) => /^\S+@\S+\.\S+$/.test(e);

export default function SignUp() {
  useStore(); // §205. թեմա/լեզու փոխելիս՝ վերանկարվի
  // §154. mgr՝ մենեջերի հրավերի հղումից (գնորդը գրանցվելիս՝ միանալու հայտ այդ մենեջերին)
  const { code: linkCode, dcode, mgr } = useLocalSearchParams<{ code?: string; dcode?: string; mgr?: string }>();
  // 👑 Տնօրենի կոդով (§63)՝ միանգամից «Ֆիրմա», մենեջերի ֆիրման ընտրված
  const [kind, setKind] = useState<Kind | null>(linkCode ? 'employee' : dcode ? 'firm' : mgr ? 'shop' : null);
  const [dFirm, setDFirm] = useState<{ firm_id: string; name: string } | null | undefined>(dcode ? undefined : null);
  const [f, setF] = useState({
    name: '', phone: '', email: '', password: '',
    firm_id: '', firm_name: '', category: '', tax_id: '', firm_address: '', firm_phone: '', code: (linkCode ?? '').replace(/\D/g, '').slice(0, 6),
  });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [sentTo, setSentTo] = useState('');
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  // §131. կոդով՝ «Բարև, Անի». անունը (և հեռախոսը) հրավերից, նորից չենք հարցնում
  const [invite, setInvite] = useState<{ name: string; firm: string; role: string; has_phone: boolean } | null>(null);
  useEffect(() => {
    if (kind !== 'employee' || f.code.length !== 6) return;
    let on = true;
    supabase.rpc('invite_preview', { p_code: f.code }).then(({ data }) => { if (on) setInvite((data as typeof invite) ?? null); });
    return () => { on = false; };
  }, [kind, f.code]);
  const inv = kind === 'employee' && f.code.length === 6 ? invite : null;

  useEffect(() => {
    if (!dcode) return;
    supabase.rpc('director_code_firm', { p_code: dcode }).then(({ data }) => {
      const x = ((data ?? []) as { firm_id: string; name: string }[])[0] ?? null;
      setDFirm(x);
      if (x) setF((y) => ({ ...y, firm_id: x.firm_id, firm_name: x.name }));
    });
  }, [dcode]);

  const account = !inv && !f.name.trim() ? t('Լրացրեք ձեր անունը') : !inv?.has_phone && !isValidPhone(f.phone) ? t('Հեռախոսը սխալ է (օր.՝ +374 77 123456)') : !emailOk(f.email) ? t('Լրացրեք էլ. փոստը') : f.password.length < 8 ? t('Գաղտնաբառը՝ առնվազն 8 նիշ') : null;
  const problem = !kind
    ? t('Ընտրեք, թե ով եք')
    : kind === 'employee' ? (f.code.length !== 6 ? t('Գրեք 6-նիշ կոդը') : account)
    : kind === 'firm' ? (!dFirm ? t('Տնօրենի կոդը սխալ է') : !f.firm_name.trim() ? t('Լրացրեք ֆիրմայի անունը')
      : f.tax_id.replace(/\D/g, '').length !== 8 ? t('ՀՎՀՀ-ն՝ 8 թիվ') : f.firm_address.trim().length < 3 ? t('Գրեք ֆիրմայի հասցեն') : !isValidPhone(f.firm_phone) ? t('Գրեք ֆիրմային պատկանող հեռախոսը') : account)
    : account;

  const metadata = () => {
    const phone = normalizePhone(f.phone);
    switch (kind) {
      // §210. գնորդ՝ միայն անձը. ֆիրման՝ ներսից, «1 քայլ» (open_buyer_firm)
      case 'shop':
        return { kind: 'buyer', name: f.name, phone, mgr: mgr ?? null };
      // §214. տնօրենի կոդով՝ ֆիրմայի տվյալներով (մենեջերի ֆիրման վերցնում է)
      case 'firm':
        return { kind, name: f.name, phone, firm_id: dFirm?.firm_id, firm_name: f.firm_name.trim(), legal_name: f.firm_name.trim(), tax_id: f.tax_id.replace(/\D/g, ''),
          address: f.firm_address.trim(), firm_phone: normalizePhone(f.firm_phone), via: 'director_code' };
      case 'employee':
        return { kind, code: f.code, name: inv ? '' : f.name, phone: inv?.has_phone ? '' : phone };
      default:
        return { kind, name: f.name, phone };
    }
  };

  // ── Քայլ 1. Ո՞վ եք ── (§196. բորդո, ինչպես մուտքը)
  if (!kind) {
    return (
      <Screen bg={colors.dark}>
        <StatusBar style="light" />
        <ScrollView contentContainerStyle={{ gap: 14, paddingVertical: 24 }}>
          <LangPill />
          <AuthTitle title={t("Ո՞վ եք")} sub={t("Քայլ 1 / 2 · մնացածը կլրացնեք հետո")} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {kinds().map((k) => (
              <Pressable key={k.value} accessibilityRole="button" accessibilityLabel={k.label} onPress={() => { setKind(k.value); setMsg(null); }}
                style={({ pressed }) => ({ width: '48%', flexGrow: 1, minHeight: 104, borderWidth: 1, borderColor: 'rgba(255,255,255,0.22)', borderRadius: 22, padding: 14, gap: 4, opacity: pressed ? 0.7 : 1 })}>
                <Text style={{ fontSize: 24 }}>{k.icon}</Text>
                <Text style={{ color: '#FFFFFF', fontSize: 16 }}>{k.label}</Text>
                <Text style={{ color: 'rgba(255,255,255,0.65)', fontSize: 13, fontWeight: '300' }}>{k.hint}</Text>
              </Pressable>
            ))}
          </View>
          <OrLine />
          <GhostButton label={t("Արդեն ունեմ հաշիվ · Մուտք")} onPress={() => router.replace('/')} />
        </ScrollView>
      </Screen>
    );
  }

  const k = kind === 'firm' ? { icon: '👑', label: t('Տնօրեն') } : kinds().find((x) => x.value === kind)!;
  return (
    <Screen>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {!linkCode && !dcode ? (
            <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => setKind(null)} hitSlop={12}>
              <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
            </Pressable>
          ) : null}
          <Title sub={t("Քայլ 2 / 2 · միայն նվազագույնը")}>{`${k.icon} ${k.label}`}</Title>
        </View>

        {kind === 'employee' ? (
          <Card style={{ gap: 12 }}>
            <Text style={styles.muted}>{t('Կոդը (կամ հղումը) տալիս է ձեր ղեկավարը. այն որոշում է ֆիրման և ձեր բաժինը։ Գործում է 48 ժամ։')}</Text>
            <Field label={t("Հրավերի կոդ")} value={f.code} onChangeText={(v) => set('code')(v.replace(/\D/g, '').slice(0, 6))} keyboardType="number-pad" placeholder={t("6 նիշ")} />
            {inv ? (
              <View style={{ backgroundColor: colors.primarySoft, borderRadius: 14, padding: 12 }}>
                <Text style={[styles.strong, { fontSize: 17 }]}>👋 Բարև, {inv.name}</Text>
                <Text style={styles.muted}>{inv.firm} · {inv.role}</Text>
                <Text style={styles.muted}>{inv.has_phone ? t('Անունը և հեռախոսը՝ հրավերից') : t('Անունը՝ հրավերից')}</Text>
              </View>
            ) : null}
          </Card>
        ) : null}


        {dcode ? (
          <Card style={{ gap: 12 }}>
            {dFirm === undefined ? <Text style={styles.muted}>{t('Ստուգում ենք կոդը…')}</Text> : null}
            {dFirm === null ? <Text style={{ color: colors.warnText }}>{t('Տնօրենի կոդը սխալ է կամ ժամկետն անցել է. խնդրեք մենեջերից նորը')}</Text> : null}
            {dFirm ? (
              <>
                <Text style={styles.strong}>👑 Տնօրեն՝ «{dFirm.name}»</Text>
                <Text style={styles.muted}>{t('Լրացրեք ֆիրմայի տվյալները. մենք կստուգենք 24 ժամում, և ֆիրման կստանա «✓ Ստուգված» նշանը։')}</Text>
                <Field label={t("Ֆիրմայի անունը")} value={f.firm_name} onChangeText={set('firm_name')} />
                <Field label={t("ՀՎՀՀ")} value={f.tax_id} onChangeText={(v) => set('tax_id')(v.replace(/\D/g, '').slice(0, 8))} keyboardType="number-pad" />
                <Field label={t("Ֆիրմայի հասցեն")} value={f.firm_address} onChangeText={set('firm_address')} />
                <Field label={t("Ֆիրմային պատկանող հեռախոս")} value={f.firm_phone} onChangeText={set('firm_phone')} keyboardType="phone-pad" />
              </>
            ) : null}
          </Card>
        ) : null}

        {kind === 'supplier' ? <Text style={styles.muted}>{t('Միայն ձեր անձնական տվյալները. ինչ եք վաճառում և որտեղ՝ ներսում, երբ ցանկանաք սկսել։')}</Text> : null}
        <Card style={{ gap: 12 }}>
          {inv ? null : <Field label={kind === 'shop' ? t('Ձեր անունը (կոնտակտային անձ)') : t('Ձեր անունը')} value={f.name} onChangeText={set('name')} autoComplete="name" placeholder={t("օր.՝ Անի")} />}
          {inv?.has_phone ? null : <Field label={t("Հեռախոս")} value={f.phone} onChangeText={set('phone')} keyboardType="phone-pad" />}
          <Field label={t("Էլ. փոստ (մուտքի համար)")} value={f.email} onChangeText={set('email')} keyboardType="email-address" />
          <Field label={t("Գաղտնաբառ")} value={f.password} onChangeText={set('password')} secure autoComplete="new-password" placeholder={t("առնվազն 8 նիշ")} />
        </Card>

        {msg ? <Text style={{ color: msg.ok ? colors.primary : colors.warnText, textAlign: 'center' }}>{msg.text}</Text> : null}
        {sentTo ? (
          <Pressable accessibilityRole="button" disabled={busy} hitSlop={8} onPress={async () => {
            setBusy(true);
            const { error } = await supabase.auth.resend({ type: 'signup', email: sentTo });
            setBusy(false);
            setMsg(error ? { ok: false, text: authError(error) } : { ok: true, text: `✓ Նամակը կրկին ուղարկվեց՝ ${sentTo}` });
          }}>
            <Text style={{ textAlign: 'center', color: colors.primaryText, fontWeight: '400', paddingVertical: 8 }}>{t('📩 Նամակը չե՞կավ. ուղարկել կրկին')}</Text>
          </Pressable>
        ) : null}
        {problem && (f.email || f.name) ? <Text style={[styles.muted, { textAlign: 'center' }]}>{problem}</Text> : null}
        <Button
          label={busy ? t('Գրանցում…') : t('Ավարտել գրանցումը')}
          disabled={busy || !!problem}
          onPress={async () => {
            setBusy(true);
            if (kind === 'employee') {
              const { data: ok } = await supabase.rpc('check_invite_code', { p_code: f.code });
              if (!ok) {
                setBusy(false);
                setMsg({ ok: false, text: t('Կոդը սխալ է կամ ժամկետն անցել է (48 ժամ). խնդրեք ղեկավարից նորը') });
                return;
              }
            }
            const { data: res, error } = await supabase.auth.signUp({ email: f.email.trim(), password: f.password, options: { data: metadata() } });
            setBusy(false);
            if (error) setMsg({ ok: false, text: authError(error) });
            // §169. հաստատումը միացված լինելիս Supabase-ը զբաղված փոստի դեպքում սխալ չի տալիս, այլ դատարկ identities
            else if (res.user && !res.user.identities?.length) setMsg({ ok: false, text: authError({ message: 'already registered' }) });
            else if (!res.session) { setSentTo(f.email.trim()); setMsg({ ok: true, text: t('📩 Գրեթե պատրաստ է. բացեք նամակը և հաստատեք փոստը (ստուգեք նաև Spam-ը), հետո մուտք գործեք') }); }
            else {
              // §209. բիզնեսի աշխատողի/տնօրենի կոդ՝ միանում է մուտքից հետո (ֆիրմայինը՝ արդեն գրանցվելիս)
              if (kind === 'employee') await supabase.rpc('accept_invite', { p_code: f.code });
              router.replace('/');
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}
