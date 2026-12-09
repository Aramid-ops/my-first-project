// Աշխատավայր չունեցող (ազատ հաշվետար) կամ ղեկավարի հաստատմանը սպասող մենեջեր — SPEC §39, §41
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { InviteCodeCard } from '@/components/invite-button';
import { InvitesCard } from '@/components/invites-card';
import { MyCodeCard, useMyCode } from '@/components/my-code';
import { PasswordChange } from '@/components/password-change';
import { ThemeSwitch } from '@/components/theme-switch';
import { useStore } from '@/lib/store';
import { DangerZone } from '@/components/danger-zone';
import { supabase } from '@/lib/supabase';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';


export default function NoWork() {
  const { session, signOut, reload } = useStore();
  const code = useMyCode();
  const [waitFirm, setWaitFirm] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data: jr } = await supabase.rpc('my_join_request');
    setWaitFirm(((jr ?? []) as { firm_name: string }[])[0]?.firm_name ?? null);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (session?.kind !== 'free' && session?.kind !== 'pending') return <Redirect href="/" />;
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        {session.kind === 'pending' ? (
          <Title sub="Մենեջեր">⏳ Սպասում է հաստատման</Title>
        ) : (
          <Title sub="Հաշվետար">Դեռ աշխատավայր չունեք</Title>
        )}
        <Card style={{ gap: 12 }}>
          <Text style={styles.body}>
            {session.kind === 'pending'
              ? `Ձեր հայտը ուղարկված է${waitFirm ? ` «${waitFirm}»-ի` : ''} ղեկավարին։ Հաստատելուց հետո կբացվի ձեր էջը։`
              : 'Ուղարկեք ձեր կոդը գործատուին։ Նա կգտնի ձեզ «💼 Աշխատանք» բաժնում և կառաջարկի աշխատանք չաթում։'}
          </Text>
          <MyCodeCard code={code} big />
        </Card>
        <InvitesCard />
        <InviteCodeCard />
        <Button kind="outline" label="Թարմացնել" onPress={() => { load(); reload(); }} />
        <Card>
          <ThemeSwitch />
        </Card>
        <View style={{ marginTop: 12 }}><PasswordChange /></View>
        <DangerZone />
        <Button kind="outline" label="Դուրս գալ" onPress={() => { signOut(); router.replace('/'); }} />
      </ScrollView>
    </Screen>
  );
}
