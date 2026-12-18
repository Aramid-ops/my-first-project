// Աշխատավայր չունեցող (ազատ հաշվետար, դատարկ հաշիվ) կամ ղեկավարի հաստատմանը սպասող մենեջեր — SPEC §39, §41, §120
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { RoleStart } from '@/components/guide';
import { InviteCodeCard } from '@/components/invite-button';
import { InvitesCard } from '@/components/invites-card';
import { MyCodeCard, useMyCode } from '@/components/my-code';
import { RowCard } from '@/components/home-kit';
import { DataSheet } from '@/components/my-data';
import { ThemeSwitch } from '@/components/theme-switch';
import { useStore } from '@/lib/store';
import { DangerZone } from '@/components/danger-zone';
import { ShopHistory, StartPlace, SupplierStart } from '@/components/empty-account';
import { PersonalCard } from '@/components/personal-card';
import { supabase } from '@/lib/supabase';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';


export default function NoWork() {
  const { session, signOut, reload } = useStore();
  const code = useMyCode();
  const [waitFirm, setWaitFirm] = useState<string | null>(null);
  const [email, setEmail] = useState('');
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? '')); }, []);
  const load = useCallback(async () => {
    const { data: jr } = await supabase.rpc('my_join_request');
    setWaitFirm(((jr ?? []) as { firm_name: string }[])[0]?.firm_name ?? null);
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);
  if (session?.kind !== 'free' && session?.kind !== 'pending' && session?.kind !== 'none' && session?.kind !== 'sguest') return <Redirect href="/" />;
  const supplier = session.kind === 'sguest';
  const kind = session.kind === 'pending' ? t('Սպասում է հաստատման') : session.kind === 'free' ? t('Հաշվետար') : supplier ? t('Մատակարար') : t('Ֆիրմա դեռ չունեք');
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        {session.kind === 'pending' ? (
          <Title sub={t("Մենեջեր")}>{t('⏳ Սպասում է հաստատման')}</Title>
        ) : session.kind === 'none' || supplier ? (
          <Title sub={supplier ? t('Մատակարար') : t('Ֆիրմա դեռ չունեք')}>{t('👋 Բարի գալուստ')}</Title>
        ) : (
          <Title sub={t('Հաշվետար')}>{t('Դեռ աշխատավայր չունեք')}</Title>
        )}
        {/* §209. նորեկ. անձնական նույնականացում → §214 մատակարար՝ աշխատանքային նույնականացում, գնորդ՝ ֆիրմա, կամ միանալ կոդով */}
        {session.kind === 'none' || supplier ? (
          <>
            <PersonalCard />
            <SupplierStart />
            {supplier ? null : <StartPlace />}
            <InviteCodeCard />
          </>
        ) : null}
        {/* §194. «Իմ տվյալները»՝ մուտք և գաղտնաբառ */}
        <DataSheet title={t("Իմ տվյալները")} name={email || t('Իմ հաշիվը')} line={kind} login rows={[[t('Կարգավիճակ'), kind]]} />
        <Card style={{ gap: 12 }}>
          <Text style={styles.body}>
            {session.kind === 'pending'
              ? (waitFirm ? t('Ձեր հայտը ուղարկված է «{f}»-ի ղեկավարին։ Հաստատելուց հետո կբացվի ձեր էջը։', { f: waitFirm }) : t('Ձեր հայտը ուղարկված է ղեկավարին։ Հաստատելուց հետո կբացվի ձեր էջը։'))
              : t('Կամ ուղարկեք ձեր անձնական կոդը ղեկավարին, և նա կհրավիրի ձեզ։')}
          </Text>
          <MyCodeCard code={code} big />
        </Card>
        {/* §168. ազատ հաշվապահ՝ առաջին քայլերը (ֆիրմային միանալուն պես էջը փոխվում է) */}
        {session.kind === 'free' ? (
          <RoleStart who="free" steps={[
            { id: 'start:free-code', label: t('📤 Ուղարկեք վերևի կոդը գործատուին'), done: false, soft: true, onPress: () => {} },
            { label: t('🔑 Կամ գրեք նրա հրավերի կոդը ներքևում'), done: false, onPress: () => {} },
          ]} />
        ) : null}
        <InvitesCard />
        {session.kind !== 'none' && !supplier ? <InviteCodeCard /> : null}
        <ShopHistory />
        <Button kind="outline" label={t("Թարմացնել")} onPress={() => { load(); reload(); }} />
        <Card>
          <ThemeSwitch />
        </Card>
        <View style={{ marginTop: 12 }}><RowCard title={t("🚩 Բողոք / խնդիր")} sub={t("ապրանքի կամ ծրագրի մասին՝ ադմինին")} onPress={() => router.push('/complaints')} /></View>
        <DangerZone />
        <Button kind="outline" label={t("Դուրս գալ")} onPress={() => { signOut(); router.replace('/'); }} />
      </ScrollView>
    </Screen>
  );
}
