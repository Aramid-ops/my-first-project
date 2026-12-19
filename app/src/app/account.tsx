// 👤 Ես (աշխատող). իմ տվյալները, 🔑 հրավերի կոդ, դուրս գալ
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { ScrollView, Text, View } from 'react-native';

import { RowCard } from '@/components/home-kit';
import { DataSheet } from '@/components/my-data';
import { FirmDataSheet } from '@/components/firm-data';
import { ThemeSwitch } from '@/components/theme-switch';
import { MyCodes } from '@/components/my-code';
import { ScoreCardView } from '@/components/score';
import { firmHasAdmin } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { DangerZone } from '@/components/danger-zone';
import { ShopHistory } from '@/components/empty-account';
import { colors } from '@/lib/theme';
import { Button, Card, Screen, styles } from '@/lib/ui';
import { PageHead, thin } from '@/components/thin';

const roleName: Record<string, string> = { admin: 'ղեկավար', manager: 'մենեջեր', staff: 'ներքին աշխատող', driver: 'վարորդ' };

export default function Account() {
  const { session, employees, firms, signOut } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  if (!me) return <Redirect href="/" />;
  const firm = firms.find((f) => f.id === me.firmId);
  return (
    <Screen>
      <PageHead title={me.name} sub={`${firm?.name ?? ''} · ${(me.department ? t(me.department) : t(roleName[me.role]))}`} />
      {/* էջը թերթվում է (ներքևի գոտին ոչինչ չի փակում, SPEC §54) */}
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 32 }}>
      {/* §194. «Իմ տվյալները» (և ղեկավարին՝ «Ֆիրմայի տվյալները»)՝ քարտ → պատուհան */}
      <DataSheet title={t("Իմ տվյալները")} name={me.name} login line={[me.phone, (me.department ? t(me.department) : t(roleName[me.role]))].filter(Boolean).join(' · ')}
        rows={[[t('Անուն'), me.name], [t('Հեռախոս'), me.phone], [t('Դեր'), (me.department ? t(me.department) : t(roleName[me.role]))], [t('Ֆիրմա'), firm?.name]]} />
      {me.role === 'admin' && firm ? <View style={{ marginTop: 12 }}><FirmDataSheet firm={firm} /></View> : null}
      <View style={{ marginTop: 12 }}>
        {me.role === 'admin' ? <ScoreCardView kind="firm" id={me.firmId} /> : <ScoreCardView kind="user" />}
      </View>
      <View style={{ marginTop: 12 }}><MyCodes /></View>
      {me.role === 'manager' ? <View style={{ marginTop: 12 }}><ShopHistory /></View> : null}
      <Card style={{ ...thin(), marginTop: 12 }}>
        <ThemeSwitch />
      </Card>
      {/* §101. ղեկավարին և ինքնուրույն մենեջերին՝ «Իմ թիմը» / «Իրավունքներ» էջում */}
      {me.role === 'manager' && firmHasAdmin(employees, firms.find((f) => f.id === me.firmId)) ? <View style={{ marginTop: 12 }}><RowCard title={t("📥 Ով է ստանում ընդունված պատվերը")} sub={t("ձեր պատվերները՝ «Ընդունել»-ից հետո")} onPress={() => router.push('/firm/recipients')} /></View> : null}
      {/* §130 */}
      {me.role === 'admin' || me.role === 'manager' ? <View style={{ marginTop: 12 }}><RowCard title={t("🧭 Ուղեցույց")} sub={t("ինչ կարող եք անել և ինչպես")} onPress={() => router.push('/guide')} /></View> : null}
      {/* §222. ֆիրման գրանցել / թիմ՝ ինքնուրույն մենեջերին («Փակել ֆիրման»-ի կողքին՝ նաև բացելը) */}
      {me.role === 'manager' && !firmHasAdmin(employees, firms.find((f) => f.id === me.firmId)) ? <View style={{ marginTop: 12 }}><RowCard title={t('🏢 Ֆիրմա և թիմ')} sub={t('գրանցել ֆիրման, հրավիրել տնօրենին, թիմ')} onPress={() => router.push('/manager/team')} /></View> : null}
      {/* §171. տնօրենը՝ «Ֆիրմա» էջից և գլխավորից */}
      {me.role === 'manager' && !firmHasAdmin(employees, firms.find((f) => f.id === me.firmId)) ? <View style={{ marginTop: 12 }}><RowCard title={t("📣 Գովազդ")} sub={t("միավորներ, ցուցադրում, ծանուցում")} onPress={() => router.push('/firm/ads')} /><RowCard title={t("⭐ Առաջադրել լավագույնին")} sub={t("աշխատող կամ գնորդ՝ ադմինին")} onPress={() => router.push('/firm/nominate')} /></View> : null}
      {/* 📒 Մատյան՝ ներքևի գոտում; վարորդը այնտեղ չունի */}
      <View style={{ marginTop: 12, gap: 8 }}>{me.role === 'driver' ? <RowCard title={t("📒 Մատյան")} sub={t("ով ինչ արեց և երբ")} onPress={() => router.push('/log')} /> : null}<RowCard title={t("🗄 Արխիվ")} sub={t("թաքցվածը՝ վերականգնել կամ ջնջել")} onPress={() => router.push('/archive')} /></View>
      {/* §105. 🎯 պլանը՝ ներքևում (ոչ Հաշվետվությունում) */}
      {me.role === 'admin' || me.role === 'manager' ? <View style={{ marginTop: 12 }}><RowCard title={t("🎯 Ամսվա պլան")} sub={me.role === 'admin' ? t('մենեջերների պլանը և կատարվածը') : t('իմ պլանը և կատարվածը')} onPress={() => router.push('/firm/plan')} /></View> : null}
      <View style={{ marginTop: 12 }}><RowCard title={t("🚩 Բողոք / խնդիր")} sub={t("ծրագրի մասին՝ ադմինին")} onPress={() => router.push('/complaints')} /></View>
        <DangerZone />
        <Button kind="outline" label={t("Դուրս գալ")} onPress={() => { signOut(); router.replace('/'); }} style={{ marginTop: 16 }} />
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 8, color: colors.textMuted }]}>{t('Մատակարար')}</Text>
      </ScrollView>
    </Screen>
  );
}
