// Աշխատավայր չունեցող (ազատ հաշվետար, դատարկ հաշիվ) կամ ղեկավարի հաստատմանը սպասող մենեջեր — SPEC §39, §41, §120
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
import { ShopHistory, StartPlace } from '@/components/empty-account';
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
  if (session?.kind !== 'free' && session?.kind !== 'pending' && session?.kind !== 'none') return <Redirect href="/" />;
  const kind = session.kind === 'pending' ? 'Սպասում է հաստատման' : session.kind === 'free' ? 'Հաշվետար' : 'Դատարկ հաշիվ';
  return (
    <Screen>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        {session.kind === 'pending' ? (
          <Title sub="Մենեջեր">⏳ Սպասում է հաստատման</Title>
        ) : (
          <Title sub={session.kind === 'free' ? 'Հաշվետար' : 'Դատարկ հաշիվ'}>Դեռ աշխատավայր չունեք</Title>
        )}
        {/* §194. «Իմ տվյալները»՝ մուտք և գաղտնաբառ */}
        <DataSheet title="Իմ տվյալները" name={email || 'Իմ հաշիվը'} line={kind} login rows={[['Կարգավիճակ', kind]]} />
        <Card style={{ gap: 12 }}>
          <Text style={styles.body}>
            {session.kind === 'pending'
              ? `Ձեր հայտը ուղարկված է${waitFirm ? ` «${waitFirm}»-ի` : ''} ղեկավարին։ Հաստատելուց հետո կբացվի ձեր էջը։`
              : 'Ուղարկեք ձեր կոդը գործատուին կամ գրեք հրավերի կոդը։ Կարող եք նաև բացել ձեր ֆիրման կամ գնորդը։'}
          </Text>
          <MyCodeCard code={code} big />
        </Card>
        {/* §168. ազատ հաշվապահ՝ առաջին քայլերը (ֆիրմային միանալուն պես էջը փոխվում է) */}
        {session.kind === 'free' ? (
          <RoleStart who="free" steps={[
            { id: 'start:free-code', label: '📤 Ուղարկեք վերևի կոդը գործատուին', done: false, soft: true, onPress: () => {} },
            { label: '🔑 Կամ գրեք նրա հրավերի կոդը ներքևում', done: false, onPress: () => {} },
          ]} />
        ) : null}
        <InvitesCard />
        <InviteCodeCard />
        {session.kind === 'none' ? <StartPlace /> : null}
        <ShopHistory />
        <Button kind="outline" label="Թարմացնել" onPress={() => { load(); reload(); }} />
        <Card>
          <ThemeSwitch />
        </Card>
        <View style={{ marginTop: 12 }}><RowCard title="🚩 Բողոք / խնդիր" sub="ապրանքի կամ ծրագրի մասին՝ ադմինին" onPress={() => router.push('/complaints')} /></View>
        <DangerZone />
        <Button kind="outline" label="Դուրս գալ" onPress={() => { signOut(); router.replace('/'); }} />
      </ScrollView>
    </Screen>
  );
}
