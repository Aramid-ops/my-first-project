// 👤 Ես (աշխատող). իմ տվյալները, 🔑 հրավերի կոդ, 🛡 հարթակ (եթե ադմին եմ), դուրս գալ
import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { PlatformLink } from '@/components/chat-button';
import { RowCard } from '@/components/home-kit';
import { InviteButton } from '@/components/invite-button';
import { ThemeSwitch } from '@/components/theme-switch';
import { MyCodeCard, useMyCode } from '@/components/my-code';
import { ScoreCardView } from '@/components/score';
import { useStore } from '@/lib/store';
import { DangerZone } from '@/components/danger-zone';
import { colors } from '@/lib/theme';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';

const roleName: Record<string, string> = { admin: 'ղեկավար', manager: 'մենեջեր', staff: 'ներքին աշխատող', driver: 'վարորդ' };

export default function Account() {
  const { session, employees, firms, signOut, perms } = useStore();
  const myCode = useMyCode();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  if (!me) return <Redirect href="/" />;
  const firm = firms.find((f) => f.id === me.firmId);
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={`${firm?.name ?? ''} · ${me.department ?? roleName[me.role]}`}>👤 {me.name}</Title>
      </View>
      {/* էջը թերթվում է (ներքևի գոտին ոչինչ չի փակում, SPEC §54) */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 32 }}>
      <Card style={{ gap: 12 }}>
        {me.phone ? <Text style={styles.body}>📞 {me.phone}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          <InviteButton />
          <Text style={styles.muted}>Եթե ուրիշ ֆիրմա ձեզ հրավիրել է՝ գրեք նրա կոդը</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <PlatformLink />
        </View>
      </Card>
      <View style={{ marginTop: 12 }}>
        {me.role === 'admin' ? <ScoreCardView kind="firm" id={me.firmId} /> : me.role === 'staff' ? null : <ScoreCardView kind="user" />}
      </View>
      <Card style={{ marginTop: 12, gap: 12 }}>
        <MyCodeCard code={myCode} label="Ձեր կոդը" />
        <MyCodeCard code={firm?.code} label="Ֆիրմայի կոդը" />
      </Card>
      {/* ⚙️ Կարգավորումներ՝ գլխավոր էջից տեղափոխված (SPEC §54) */}
      {perms.includes('products') || perms.includes('lines') || me.role === 'manager' || me.role === 'admin' ? (
        <View style={{ marginTop: 12, gap: 8 }}>
          <Text style={styles.strong}>⚙️ Կարգավորումներ</Text>
          {me.role === 'manager' ? <RowCard title="🛣 Իմ գիծը" sub="թաղամասեր, խանութների գծեր" onPress={() => router.push('/manager?tab=line')} /> : null}
          {perms.includes('products') ? <RowCard title="🛒 Ապրանքներ և գներ" onPress={() => router.push('/firm/products')} /> : null}
          {me.role === 'manager' || me.role === 'admin' ? <RowCard title="🔍 Գտնել վարորդ" onPress={() => router.push('/firm/drivers')} /> : null}
          {perms.includes('lines') ? <RowCard title="🚚 Գծեր և առաքման օրեր" onPress={() => router.push('/firm/lines')} /> : null}
        </View>
      ) : null}
      <Card style={{ marginTop: 12 }}>
        <ThemeSwitch />
      </Card>
      <View style={{ marginTop: 12 }}><RowCard title="📒 Մատյան" sub="ով ինչ արեց և երբ" onPress={() => router.push('/log')} /><View style={{ height: 8 }} /><RowCard title="🗄 Արխիվ" sub="թաքցվածը՝ վերականգնել կամ ջնջել" onPress={() => router.push('/archive')} /></View>
        <DangerZone />
        <Button kind="outline" label="Դուրս գալ" onPress={() => { signOut(); router.replace('/'); }} style={{ marginTop: 16 }} />
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 8, color: colors.textMuted }]}>Մատակարար</Text>
      </ScrollView>
    </Screen>
  );
}
