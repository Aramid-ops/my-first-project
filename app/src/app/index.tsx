// Մուտք էլ. փոստով և գաղտնաբառով (Supabase Auth)
import { Image } from 'expo-image';
import { ActivationCard } from '@/components/activation-card';
import { Link, Redirect, router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';

import { BrandSplash } from '@/components/brand-splash';
import { CodeCard } from '@/components/code-card';
import { DangerZone, RestoreAccount } from '@/components/danger-zone';
import { InvitesInbox } from '@/components/invites-inbox';

import { resetLink } from '@/lib/links';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Field, Screen, styles } from '@/lib/ui';

export default function SignIn() {
  const { ready, session, signIn, signOut, userEmail, reload } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState(false);
  const [claim, setClaim] = useState<{ verification_code: string; paid_at: string | null } | null>(null);
  // եթե վերականգնման հղումը բացվել է գլխավոր էջով (#…type=recovery)՝ տեղափոխում ենք /reset (հասցեի #-ը պահելով)
  useEffect(() => {
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location.hash.includes('type=recovery')) window.location.replace(resetLink + window.location.hash);
  }, []);
  // մուտքից հետո, երբ տվյալները եկան՝ բրենդի էկրանը փակվում է
  useEffect(() => {
    if (session) setBusy(false);
  }, [session]);
  useEffect(() => {
    if (session?.kind !== 'none') return;
    supabase.from('firm_claims').select('verification_code, paid_at').eq('status', 'pending').maybeSingle().then(({ data }) => setClaim(data));
    // հարթակի ադմին → ստուգումների էջ
    supabase.from('platform_admins').select('user_id').maybeSingle().then(({ data }) => { if (data) router.replace('/platform'); });
  }, [session]);

  // բեռնվելիս և մուտք գործելիս՝ բրենդի էկրանը
  if (!ready || (busy && !forgot && !session)) return <BrandSplash />;
  if (session?.kind === 'shop') return <Redirect href="/shop" />;
  if (session?.kind === 'driverSelf') return <Redirect href="/me" />;
  if (session?.kind === 'biz') return <Redirect href="/business" />;
  if (session?.kind === 'free' || session?.kind === 'pending') return <Redirect href="/nowork" />;
  if (session?.kind === 'employee')
    return <Redirect href={session.role === 'driver' ? '/driver' : session.role === 'admin' ? '/admin' : '/manager'} />;

  return (
    <Screen bg={colors.dark}>
      {/* բորդո ֆոն (SPEC §50). ժամ/մարտկոց՝ սպիտակ */}
      <StatusBar style="light" />
      <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
        <View style={{ gap: 6, marginBottom: 8 }}>
          <Image
            // բորդո ֆոնի վրա՝ միայն «››» (առանց բորդո քառակուսու, SPEC §51)
            source={require('../../assets/images/splash-icon.png')}
            contentFit="contain"
            accessibilityLabel="Մատակարար"
            style={{ width: 96, height: 96, alignSelf: 'center', marginBottom: 12 }}
          />
          <Text style={{ textAlign: 'center', color: colors.onDarkMuted, fontSize: 15 }}>Մուտք գործեք ձեր հաշվով</Text>
        </View>

        {session?.kind === 'deleted' ? (
          <RestoreAccount until={session.until} />
        ) : session?.kind === 'none' ? (
          <Card style={{ gap: 12 }}>
            <Text style={styles.body}>
              {claim ? 'Ֆիրման ձեզ կփոխանցվի բանկային ստուգումից հետո։' : `${userEmail} հաշիվը դեռ կցված չէ որևէ խանութի կամ ֆիրմայի։`}
            </Text>
            {claim ? <ActivationCard code={claim.verification_code} paidAt={claim.paid_at} onPaid={() => setClaim({ ...claim, paid_at: new Date().toISOString() })} /> : null}
            {/* SPEC §84. դեռ դեր չունեցողը՝ նույնպես տեսնում է 📨 հրավերները և կարող է միանալ կոդով */}
            {claim ? null : <InvitesInbox />}
            {claim ? null : <CodeCard />}
            <Button label="Թարմացնել" onPress={reload} />
            <Button kind="outline" label="Դուրս գալ" onPress={signOut} />
            <DangerZone />
          </Card>
        ) : (
          <Card style={{ gap: 12 }}>
            <Field label="Էլ. փոստ" value={email} onChangeText={setEmail} keyboardType="email-address" />
            {forgot ? (
              <>
                <Text style={styles.body}>Գրեք ձեր էլ. փոստը. կուղարկենք հղում՝ նոր գաղտնաբառ դնելու համար։</Text>
                {sent ? <Text style={{ color: colors.primaryText }}>✓ Եթե այս փոստով հաշիվ կա, նամակը կգա մի քանի րոպեում (ստուգեք նաև Spam-ը)։</Text> : null}
                {error ? <Text style={{ color: colors.warnText }}>{error}</Text> : null}
                <Button
                  label={busy ? 'Ուղարկվում է…' : '📧 Ուղարկել հղումը'}
                  disabled={busy || !email.includes('@')}
                  onPress={async () => {
                    setBusy(true);
                    setError(null);
                    const { error: e } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: resetLink });
                    setBusy(false);
                    if (e) setError(e.status === 429 ? 'Շատ փորձեր. փորձեք մի քիչ ուշ' : e.message);
                    else setSent(true);
                  }}
                />
                <Pressable accessibilityRole="button" onPress={() => { setForgot(false); setSent(false); setError(null); }} hitSlop={8}>
                  <Text style={{ textAlign: 'center', color: colors.primaryText, fontWeight: '600', paddingVertical: 8 }}>‹ Վերադառնալ մուտքին</Text>
                </Pressable>
              </>
            ) : (
              <>
                <Field label="Գաղտնաբառ" value={password} onChangeText={setPassword} secure />
                {error ? <Text style={{ color: colors.warnText }}>{error}</Text> : null}
                <Button
                  label={busy ? 'Մուտք…' : 'Մուտք'}
                  disabled={busy || !email || !password}
                  onPress={async () => {
                    setBusy(true);
                    setError(null);
                    const err = await signIn(email, password);
                    if (err) {
                      setBusy(false);
                      setError('Սխալ էլ. փոստ կամ գաղտնաբառ');
                    }
                  }}
                />
                <Pressable accessibilityRole="button" onPress={() => { setForgot(true); setError(null); }} hitSlop={8}>
                  <Text style={{ textAlign: 'center', color: colors.textMuted, paddingVertical: 4 }}>Մոռացե՞լ եք գաղտնաբառը</Text>
                </Pressable>
              </>
            )}
            <Link href="/signup" style={{ textAlign: 'center', color: colors.primaryText, fontWeight: '600', paddingVertical: 8 }}>
              Չունեք հաշիվ. գրանցվել
            </Link>
          </Card>
        )}
      </View>
    </Screen>
  );
}

