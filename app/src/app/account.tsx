// 👤 Ես (աշխատող). իմ տվյալները, 🔑 հրավերի կոդ, դուրս գալ
import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { RowCard } from '@/components/home-kit';
import { PasswordChange } from '@/components/password-change';
import { ThemeSwitch } from '@/components/theme-switch';
import { MyCodes } from '@/components/my-code';
import { RewardFrame } from '@/components/reward';
import { ScoreCardView } from '@/components/score';
import { firmHasAdmin } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { DangerZone } from '@/components/danger-zone';
import { ShopHistory } from '@/components/empty-account';
import { colors } from '@/lib/theme';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';

const roleName: Record<string, string> = { admin: 'ղեկավար', manager: 'մենեջեր', staff: 'ներքին աշխատող', driver: 'վարորդ' };

export default function Account() {
  const { session, employees, firms, signOut } = useStore();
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
      </Card>
      <View style={{ marginTop: 12 }}>
        <RewardFrame>{me.role === 'admin' ? <ScoreCardView kind="firm" id={me.firmId} /> : <ScoreCardView kind="user" />}</RewardFrame>
      </View>
      <View style={{ marginTop: 12 }}><MyCodes /></View>
      {me.role === 'manager' ? <View style={{ marginTop: 12 }}><ShopHistory /></View> : null}
      <Card style={{ marginTop: 12 }}>
        <ThemeSwitch />
      </Card>
      <View style={{ marginTop: 12 }}><PasswordChange /></View>
      {/* §101. ղեկավարին և ինքնուրույն մենեջերին՝ «Իմ թիմը» / «Իրավունքներ» էջում */}
      {me.role === 'manager' && firmHasAdmin(employees, firms.find((f) => f.id === me.firmId)) ? <View style={{ marginTop: 12 }}><RowCard title="📥 Ով է ստանում ընդունված պատվերը" sub="ձեր պատվերները՝ «Ընդունել»-ից հետո" onPress={() => router.push('/firm/recipients')} /></View> : null}
      {/* §130 */}
      {me.role === 'admin' || me.role === 'manager' ? <View style={{ marginTop: 12 }}><RowCard title="🧭 Ուղեցույց" sub="ինչ կարող եք անել և ինչպես" onPress={() => router.push('/guide')} /></View> : null}
      {/* §171. տնօրենը՝ «Ֆիրմա» էջից և գլխավորից */}
      {me.role === 'manager' && !firmHasAdmin(employees, firms.find((f) => f.id === me.firmId)) ? <View style={{ marginTop: 12 }}><RowCard title="📣 Գովազդ" sub="միավորներ, ցուցադրում, ծանուցում" onPress={() => router.push('/firm/ads')} /><RowCard title="⭐ Առաջադրել լավագույնին" sub="աշխատող կամ սպառող՝ ադմինին" onPress={() => router.push('/firm/nominate')} /></View> : null}
      {/* 📒 Մատյան՝ ներքևի գոտում; վարորդը այնտեղ չունի */}
      <View style={{ marginTop: 12, gap: 8 }}>{me.role === 'driver' ? <RowCard title="📒 Մատյան" sub="ով ինչ արեց և երբ" onPress={() => router.push('/log')} /> : null}<RowCard title="🗄 Արխիվ" sub="թաքցվածը՝ վերականգնել կամ ջնջել" onPress={() => router.push('/archive')} /></View>
      {/* §105. 🎯 պլանը՝ ներքևում (ոչ Հաշվետվությունում) */}
      {me.role === 'admin' || me.role === 'manager' ? <View style={{ marginTop: 12 }}><RowCard title="🎯 Ամսվա պլան" sub={me.role === 'admin' ? 'մենեջերների պլանը և կատարվածը' : 'իմ պլանը և կատարվածը'} onPress={() => router.push('/firm/plan')} /></View> : null}
      <View style={{ marginTop: 12 }}><RowCard title="🚩 Բողոք / խնդիր" sub="ծրագրի մասին՝ ադմինին" onPress={() => router.push('/complaints')} /></View>
        <DangerZone />
        <Button kind="outline" label="Դուրս գալ" onPress={() => { signOut(); router.replace('/'); }} style={{ marginTop: 16 }} />
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 8, color: colors.textMuted }]}>Մատակարար</Text>
      </ScrollView>
    </Screen>
  );
}
