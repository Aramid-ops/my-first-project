// Մուտք էլ. փոստով և գաղտնաբառով (Supabase Auth)
import { t } from '@/lib/i18n';
import { ActivationCard } from '@/components/activation-card';
import { Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, Text } from 'react-native';

import { ArrowGo, AuthField, LangPill, AuthLink, AuthTitle, authErr, authOk, GhostButton, GlassCard, OrLine } from '@/components/auth-kit';
import { BrandSplash, playSplash } from '@/components/brand-splash';
import { DangerZone, RestoreAccount } from '@/components/danger-zone';

import { resetLink } from '@/lib/links';
import { useStore } from '@/lib/store';
import { authError } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Screen, styles } from '@/lib/ui';

export default function SignIn() {
  const { ready, session, signIn, signOut, userEmail, reload } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);
  const [claim, setClaim] = useState<{ verification_code: string; paid_at: string | null } | null>(null);
  const [noneChecked, setNoneChecked] = useState(false);
  // եթե վերականգնման հղումը բացվել է գլխավոր էջով (#…type=recovery)՝ տեղափոխում ենք /reset (հասցեի #-ը պահելով)
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) window.location.replace(resetLink + window.location.hash);
  }, []);
  // մուտքից հետո, երբ տվյալները եկան՝ բրենդի էկրանը փակվում է
  const [was, setWas] = useState(session);
  if (was !== session) {
    setWas(session);
    if (session) setBusy(false);
  }
  // §196. մուտքից հետո՝ սլաքների թռիչքը (նույն բացման էկրանը)
  const loggingIn = useRef(false);
  useEffect(() => {
    if (!session || !loggingIn.current) return;
    loggingIn.current = false;
    playSplash();
  }, [session]);
  useEffect(() => {
    if (session?.kind !== 'none') return;
    // ֆիրմայի փոխանցում՝ այստեղ; մնացածը՝ դատարկ հաշվի էջ (/nowork)
    supabase.from('firm_claims').select('verification_code, paid_at').eq('status', 'pending').maybeSingle().then((c) => {
      setClaim(c.data);
      setNoneChecked(true);
    });
  }, [session]);

  // բեռնվելիս և մուտք գործելիս՝ բրենդի էկրանը
  if (!ready || (busy && !forgot && !session)) return <BrandSplash />;
  if (session?.kind === 'shop' || session?.kind === 'guest') return <Redirect href="/shop" />;
  if (session?.kind === 'driverSelf') return <Redirect href="/me" />;
  if (session?.kind === 'sguest') return <Redirect href="/manager" />;
  if (session?.kind === 'biz') return <Redirect href="/business" />;
  if (session?.kind === 'free' || session?.kind === 'pending' || (session?.kind === 'none' && noneChecked && !claim)) return <Redirect href="/nowork" />;
  if (session?.kind === 'employee')
    return <Redirect href={session.role === 'driver' ? '/driver' : session.role === 'admin' ? '/admin' : '/manager'} />;

  const go = async () => {
    loggingIn.current = true;
    setBusy(true);
    setError(null);
    const err = await signIn(email, password);
    if (err) {
      loggingIn.current = false;
      setBusy(false);
      setError(t('Սխալ էլ. փոստ կամ գաղտնաբառ'));
    }
  };
  return (
    <Screen bg={colors.dark}>
      {/* բորդո ֆոն (SPEC §50) բոլոր թեմաներում; ձևը՝ §196 (Գ տարբերակ) */}
      <StatusBar style="light" />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: 20, paddingVertical: 24 }}>
        <LangPill />
        <AuthTitle title={forgot ? t('Նոր գաղտնաբառ') : 'Մատակարար'} sub={forgot ? t('Կուղարկենք հղում ձեր էլ. փոստին') : t('Մուտք գործեք ձեր հաշվով')} />

        {session?.kind === 'deleted' ? (
          <RestoreAccount until={session.until} />
        ) : session?.kind === 'none' ? (
          <Card style={{ gap: 12 }}>
            <Text style={styles.body}>{claim ? t('Ֆիրման ձեզ կփոխանցվի բանկային ստուգումից հետո։') : `${userEmail}`}</Text>
            {claim ? <ActivationCard code={claim.verification_code} paidAt={claim.paid_at} onPaid={() => setClaim({ ...claim, paid_at: new Date().toISOString() })} /> : null}
            <Button label={t("Թարմացնել")} onPress={reload} />
            <Button kind="outline" label={t("Դուրս գալ")} onPress={signOut} />
            <DangerZone />
          </Card>
        ) : forgot ? (
          <GlassCard>
            <AuthField label={t("Էլ. փոստ")} value={email} onChangeText={setEmail} keyboardType="email-address" />
            {sent ? <Text style={authOk}>{t('✓ Եթե այս փոստով հաշիվ կա, նամակը կգա մի քանի րոպեում (ստուգեք նաև Spam-ը)։')}</Text> : null}
            {error ? <Text style={authErr}>{error}</Text> : null}
            <GhostButton
              label={busy ? t('Ուղարկվում է…') : t('Ուղարկել հղումը')}
              disabled={busy || !email.includes('@')}
              onPress={async () => {
                setBusy(true);
                setError(null);
                const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: resetLink });
                setBusy(false);
                if (e) setError(authError(e));
                else setSent(true);
              }}
            />
            <AuthLink label={t("‹ Վերադառնալ մուտքին")} onPress={() => { setForgot(false); setSent(false); setError(null); }} />
          </GlassCard>
        ) : (
          <>
            <GlassCard>
              <AuthField label={t("Էլ. փոստ")} value={email} onChangeText={setEmail} keyboardType="email-address" />
              <AuthField label={t("Գաղտնաբառ")} value={password} onChangeText={setPassword} secure />
              {error ? <Text style={authErr}>{error}</Text> : null}
              <ArrowGo on={!busy && !!email && !!password} label={t("Մուտք")} onPress={go} />
              <AuthLink label={t("Մոռացե՞լ եք գաղտնաբառը")} onPress={() => { setForgot(true); setError(null); }} />
            </GlassCard>
            <OrLine />
            <GhostButton label={t("Ստեղծել նոր հաշիվ")} onPress={() => router.push('/signup')} />
          </>
        )}
      </ScrollView>
    </Screen>
  );
}
