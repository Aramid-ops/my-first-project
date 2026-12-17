// Անկախ վարորդի էջը (ֆիրմայի աշխատող չէ)։ Այս էջը հետո կմշակենք (պատվերներ, փոխադրումներ)։
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { supabase } from '@/lib/supabase';

import { ChatButton } from '@/components/chat-button';
import { VerificationBanner } from '@/components/verification-banner';
import { RoleStart } from '@/components/guide';
import { InviteCodeCard } from '@/components/invite-button';
import { InvitesCard } from '@/components/invites-card';
import { WorkLink } from '@/components/work-link';
import { MyCodes } from '@/components/my-code';
import { ScoreCardView } from '@/components/score';
import { useStore } from '@/lib/store';
import { DangerZone } from '@/components/danger-zone';
import { RowCard } from '@/components/home-kit';
import { PasswordChange } from '@/components/password-change';
import { ThemeSwitch } from '@/components/theme-switch';
import { colors } from '@/lib/theme';
import { Card, Screen, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

const vehicleLabel: Record<string, string> = { car: 'Մարդատար', van: 'Ֆուրգոն', truck: 'Բեռնատար' };

export default function Me() {
  const { session, driverProfile: d, signOut } = useStore();
  const [looking, setLooking] = useState(true);
  const load = useCallback(async () => {
    const { data: prof } = await supabase.from('driver_profiles').select('looking_for_work').maybeSingle();
    if (prof) setLooking(!!prof.looking_for_work);
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);
  const setLook = async (v: boolean) => {
    setLooking(v);
    await supabase.from('driver_profiles').update({ looking_for_work: v }).eq('user_id', (await supabase.auth.getSession()).data.session?.user.id ?? '');
  };
  if (session?.kind !== 'driverSelf' || !d) return <Redirect href="/" />;
  const rows: [string, string | undefined][] = [
    ['Հեռախոս', d.phone],
    ['Հասցե', d.address],
    ['Վարորդական իրավունք', d.licenseCategories.join(', ') || undefined],
    ['Մեքենա', [d.vehicleType ? vehicleLabel[d.vehicleType] ?? d.vehicleType : undefined, d.vehicleModel].filter(Boolean).join(' · ') || undefined],
    ['Համարանիշ', d.plate],
    ['Բեռնատարողություն', d.capacityKg ? (d.capacityKg >= 1000 ? `${d.capacityKg / 1000} տ` : `${d.capacityKg} կգ`) : undefined],
    ['Սառնարանային', d.refrigerated ? 'Այո' : 'Ոչ'],
  ];
  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: colors.brandText }}>Մատակարար</Text>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <WorkLink />
          <ChatButton />
          <Pressable accessibilityRole="button" onPress={() => { signOut(); router.replace('/'); }} hitSlop={12}>
            <Text style={styles.muted}>Դուրս գալ</Text>
          </Pressable>
        </View>
      </View>
      <View style={{ gap: 2, marginBottom: 12 }}>
        <Text style={styles.sub}>{d.verificationStatus === 'approved' ? 'Վարորդ · ✅ նույնականացված' : 'Վարորդ'}</Text>
        <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }}>{d.name}</Text>
      </View>
      <VerificationBanner />
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        {/* §168. անկախ վարորդ՝ առաջին քայլերը (ֆիրմային միանալուն պես էջը փոխվում է) */}
        <RoleStart who="driverSelf" steps={[
          { label: '🔎 Միացրեք «Փնտրում եմ աշխատանք»', sub: 'ֆիրմաները կտեսնեն ձեզ', done: looking, soft: true, onPress: () => setLook(true) },
          { label: '🔑 Ստացել եք հրավերի կոդ՝ գրեք ներքևում', done: false, onPress: () => {} },
        ]} />
        <ScoreCardView kind="user" />
        <Card style={{ ...thin(), gap: 10 }}>
          {rows.map(([k, v]) =>
            v ? (
              <View key={k} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Text style={styles.muted}>{k}</Text>
                <Text style={[styles.body, { flexShrink: 1, textAlign: 'right' }]}>{v}</Text>
              </View>
            ) : null,
          )}
        </Card>
        <InvitesCard />
        <Card style={{ ...thin(), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={head()}>Փնտրում եմ աշխատանք</Text>
            <Text style={styles.muted}>Միացված լինելու դեպքում ֆիրմաները կտեսնեն ձեզ և կարող են հրավիրել</Text>
          </View>
          <Switch
            value={looking}
            onValueChange={setLook}
          />
        </Card>
        <InviteCodeCard />
        <MyCodes />
        <Card style={thin()}>
          <ThemeSwitch />
        </Card>
        <View style={{ marginTop: 12 }}><PasswordChange /></View>
        <View style={{ marginTop: 12 }}><RowCard thin title="🚩 Բողոք / խնդիր" sub="ապրանքի կամ ծրագրի մասին՝ ադմինին" onPress={() => router.push('/complaints')} /></View>
        <DangerZone />
      </ScrollView>
    </Screen>
  );
}
