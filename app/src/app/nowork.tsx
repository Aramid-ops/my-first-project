// Աշխատավայր չունեցող (ազատ հաշվետար) կամ ղեկավարի հաստատմանը սպասող մենեջեր — SPEC §39, §41
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ScrollView, Text, View } from 'react-native';

import { InviteButton } from '@/components/invite-button';
import { MyCodeCard, useMyCode } from '@/components/my-code';
import { PasswordChange } from '@/components/password-change';
import { ThemeSwitch } from '@/components/theme-switch';
import { useStore } from '@/lib/store';
import { DangerZone } from '@/components/danger-zone';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';

const roleName: Record<string, string> = { manager: 'Մենեջեր', staff: 'Աշխատող', driver: 'Վարորդ' };

export default function NoWork() {
  const { session, signOut, reload } = useStore();
  const code = useMyCode();
  const [offers, setOffers] = useState<{ id: string; firm: string; role: string; department: string | null }[]>([]);
  const [waitFirm, setWaitFirm] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [{ data: inv }, { data: jr }] = await Promise.all([
      supabase.from('job_invites').select('id, role, department, firms(name)').eq('status', 'pending'),
      supabase.rpc('my_join_request'),
    ]);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    setOffers((inv ?? []).map((x: any) => ({ id: x.id, role: x.role, department: x.department, firm: x.firms?.name ?? '' })));
    setWaitFirm(((jr ?? []) as { firm_name: string }[])[0]?.firm_name ?? null);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (session?.kind !== 'free' && session?.kind !== 'pending') return <Redirect href="/" />;
  const answer = async (id: string, accept: boolean) => {
    const { error } = await supabase.rpc('answer_job_invite', { p_invite: id, p_accept: accept });
    if (error) setMsg(error.message);
    else if (accept) {
      await reload();
      router.replace('/');
    } else load();
  };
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
        {offers.length ? <Text style={styles.strong}>Առաջարկներ</Text> : null}
        {offers.map((o) => (
          <View key={o.id} style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 16, gap: 6 }}>
            <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '800' }}>💼 ԱՌԱՋԱՐԿ ԱՇԽԱՏԱՆՔ</Text>
            <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '800' }}>{o.firm} · {o.department ?? roleName[o.role] ?? o.role}</Text>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <Button kind="outline" label="✕ Մերժել" onPress={() => answer(o.id, false)} style={{ flex: 1 }} />
              <Button label="✓ Ընդունել" onPress={() => answer(o.id, true)} style={{ flex: 1 }} />
            </View>
          </View>
        ))}
        {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center', justifyContent: 'center' }}>
          <InviteButton />
          <Text style={styles.muted}>Ունեք հրավերի կոդ (6 նիշ)՝ գրեք այստեղ</Text>
        </View>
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
