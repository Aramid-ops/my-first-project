// Անկախ վարորդի էջը (ֆիրմայի աշխատող չէ)։ Այս էջը հետո կմշակենք (պատվերներ, փոխադրումներ)։
import { t } from '@/lib/i18n';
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
import { DataSheet } from '@/components/my-data';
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
    [t('Հեռախոս'), d.phone],
    [t('Հասցե'), d.address],
    [t('Վարորդական իրավունք'), d.licenseCategories.join(', ') || undefined],
    [t('Մեքենա'), [d.vehicleType ? t(vehicleLabel[d.vehicleType] ?? d.vehicleType) : undefined, d.vehicleModel].filter(Boolean).join(' · ') || undefined],
    [t('Համարանիշ'), d.plate],
    [t('Բեռնատարողություն'), d.capacityKg ? (d.capacityKg >= 1000 ? t('{a} տ', { a: d.capacityKg / 1000 }) : t('{a} կգ', { a: d.capacityKg })) : undefined],
    [t('Սառնարանային'), d.refrigerated ? t('Այո') : t('Ոչ')],
  ];
  return (
    <Screen>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <Text style={{ fontSize: 15, fontWeight: '400', color: colors.brandText }}>{t('Մատակարար')}</Text>
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <WorkLink />
          <ChatButton />
          <Pressable accessibilityRole="button" onPress={() => { signOut(); router.replace('/'); }} hitSlop={12}>
            <Text style={styles.muted}>{t('Դուրս գալ')}</Text>
          </Pressable>
        </View>
      </View>
      <View style={{ gap: 2, marginBottom: 12 }}>
        <Text style={styles.sub}>{d.verificationStatus === 'approved' ? t('Վարորդ · ✅ նույնականացված') : t('Վարորդ')}</Text>
        <Text style={{ fontSize: 24, fontWeight: '300', color: colors.text }}>{d.name}</Text>
      </View>
      <VerificationBanner />
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        {/* §168. անկախ վարորդ՝ առաջին քայլերը (ֆիրմային միանալուն պես էջը փոխվում է) */}
        <RoleStart who="driverSelf" steps={[
          { label: t('🔎 Միացրեք «Փնտրում եմ աշխատանք»'), sub: t('ֆիրմաները կտեսնեն ձեզ'), done: looking, soft: true, onPress: () => setLook(true) },
          { label: t('🔑 Ստացել եք հրավերի կոդ՝ գրեք ներքևում'), done: false, onPress: () => {} },
        ]} />
        <ScoreCardView kind="user" />
        {/* §194 */}
        <DataSheet title={t("Իմ տվյալները")} name={d.name} login line={[d.phone, d.plate].filter(Boolean).join(' · ')} rows={[[t('Անուն'), d.name], ...rows]} />
        <InvitesCard />
        <Card style={{ ...thin(), flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={head()}>{t('Փնտրում եմ աշխատանք')}</Text>
            <Text style={styles.muted}>{t('Միացված լինելու դեպքում ֆիրմաները կտեսնեն ձեզ և կարող են հրավիրել')}</Text>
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
        <View style={{ marginTop: 12 }}><RowCard title={t("🚩 Բողոք / խնդիր")} sub={t("ապրանքի կամ ծրագրի մասին՝ ադմինին")} onPress={() => router.push('/complaints')} /></View>
        <DangerZone />
      </ScrollView>
    </Screen>
  );
}
