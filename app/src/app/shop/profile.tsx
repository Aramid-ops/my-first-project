// Իմ տվյալները. այն, ինչ մատակարարը տեսնում է միանալու հայտում և «Բոլոր գնորդները» ցուցակում
// §209. վերևում՝ անձնական նույնականացում, ներքևում՝ ֆիրմայի (✅ ամեն լրացված դաշտի կողքին, «Պահել»՝ երբ բոլորը լրացված են)
// §210. գնորդ՝ առանց ֆիրմայի. «1 քայլ»՝ ինչու է պետք ֆիրման + բացել կամ միանալ կոդով
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, Switch, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { RowCard } from '@/components/home-kit';
import { DangerZone } from '@/components/danger-zone';
import { MyCodes } from '@/components/my-code';
import { DataSheet } from '@/components/my-data';
import { ThemeSwitch } from '@/components/theme-switch';
import { PersonalCard } from '@/components/personal-card';
import { firmDone, ShopForm } from '@/components/firm-identity';
import { StartPlace } from '@/components/empty-account';
import { InviteCodeCard } from '@/components/invite-button';
import { colors } from '@/lib/theme';
import { Button, Card, Screen, ShopLogo, styles } from '@/lib/ui';
import { head, PageHead, thin } from '@/components/thin';

export default function ShopProfile() {
  const { session, shops, updateShop, signOut } = useStore();
  const shop = session?.kind === 'shop' ? shops.find((s) => s.id === session.shopId) : undefined;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [firmOpen, setFirmOpen] = useState(false);
  if (session?.kind === 'guest') return <GuestMe />;
  if (!shop) return <Redirect href="/" />;

  return (
    <Screen>
      <PageHead title={t("Ես")} />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <PersonalCard />
        {/* §209. ֆիրմայի նույնականացում. չլրացվածը՝ միանգամից բաց ձև, լրացվածը՝ փոքր քարտ («✏️ Փոխել») */}
        {firmDone({ tax_id: shop.taxId ?? '', legal_name: shop.legalName ?? '', address: shop.address ?? '', phone: shop.phone ?? '', email: shop.email ?? '' }) ? (
          <DataSheet title={t("🏢 Ֆիրմայի նույնականացում ✅")} name={shop.name} login
            line={[shop.district, shop.address, shop.phone].filter(Boolean).join(' · ')}
            avatar={<ShopLogo name={shop.name} uri={shop.logoUrl} size={48} />}
            rows={[
              [t('Ցուցանակի անուն'), shop.name],
              [t('Իրավաբանական անվանում'), shop.legalName],
              [t('ՀՎՀՀ'), shop.taxId],
              [t('Թաղամաս'), shop.district],
              [t('Հասցե'), shop.address],
              [t('Տեղը'), shop.addrCheckedAt ? t('📍 ստուգված է առաքմամբ ✓') : shop.lat != null ? t('📍 նշված է ✓') : null],
              [t('Ֆիրմայի հեռախոս'), shop.phone],
              [t('Ֆիրմայի էլ. փոստ'), shop.email],
            ]}
            edit={(done) => <ShopForm onDone={done} onCancel={done} />} />
        ) : firmOpen ? (
          <>
            <Text style={[head(), { marginTop: 4 }]}>{t('🏢 Ֆիրմայի տվյալներ')}</Text>
            <ShopForm onDone={() => setFirmOpen(false)} onCancel={() => setFirmOpen(false)} />
          </>
        ) : (
          <RowCard title={t('🏢 Ֆիրմայի տվյալներ՝ լրացված չէ')} sub={t('ՀՎՀՀ, իրավ. անվանում, հասցե. պետք է մատակարարին միանալու համար')} onPress={() => setFirmOpen(true)} />
        )}
        <MyCodes />
        <Card style={{ ...thin(), flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={head()}>{t('Երևալ մատակարարներին')}</Text>
            <Text style={styles.muted}>{t('Մատակարարները կտեսնեն ձեզ «Բոլոր գնորդները» ցուցակում և կարող են զանգել առաջարկով')}</Text>
          </View>
          <Switch
            value={shop.listed !== false}
            onValueChange={async (v) => {
              const err = await updateShop({ listed: v });
              if (err) setMsg({ ok: false, text: err });
            }}
          />
        </Card>
        {msg ? <Text style={{ color: colors.warnText, textAlign: 'center' }}>{msg.text}</Text> : null}
        <Card style={thin()}>
          <ThemeSwitch />
        </Card>
        <View style={{ marginTop: 12 }}><RowCard title={t("🚩 Բողոք / խնդիր")} sub={t("ապրանքի կամ ծրագրի մասին՝ ադմինին")} onPress={() => router.push('/complaints')} /></View>
        <View style={{ marginTop: 12 }}><RowCard title={t("💲 Գների փոփոխություններ")} sub={t("ձեր գնած ապրանքների գները և զեղչերը")} onPress={() => router.push('/shop/prices')} /></View>
        <View style={{ marginTop: 12 }}><RowCard title={t("🗄 Արխիվ")} sub={t("թաքցվածը՝ վերականգնել կամ ջնջել")} onPress={() => router.push('/archive')} /></View>
        <DangerZone />
        <Button kind="outline" label={t("Դուրս գալ")} onPress={() => { signOut(); router.replace('/'); }} />
      </ScrollView>
    </Screen>
  );
}

function GuestMe() {
  const { signOut } = useStore();
  return (
    <Screen>
      <PageHead title={t('Ես')} />
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <PersonalCard />
        <Card style={{ ...thin(), gap: 6 }}>
          <Text style={head()}>{t('🎯 Մնացել է 1 քայլ՝ ֆիրմա')}</Text>
          <Text style={styles.body}>{t('Ֆիրման պետք է, որ՝')}</Text>
          <Text style={styles.body}>{t('• պատվիրեք մատակարարներից և ստանաք ֆակտուրա')}</Text>
          <Text style={styles.body}>{t('• միանաք մատակարարներին և տեսնեք ձեր գները')}</Text>
          <Text style={styles.body}>{t('• հետևեք պարտքերին, վճարումներին և հաշվետվությանը')}</Text>
          <Text style={styles.body}>{t('• աշխատեք թիմով՝ աշխատակիցներ, մի քանի կետ')}</Text>
          <Text style={styles.muted}>{t('Ձեր ֆիրման արդեն հավելվածում է՝ միացեք կոդով։ Չկա՝ բացեք նորը (դուք կլինեք տնօրենը, հետո կարող եք հրավիրել ուրիշին)։')}</Text>
        </Card>
        <StartPlace buyer />
        <InviteCodeCard />
        <Card style={thin()}>
          <ThemeSwitch />
        </Card>
        <View style={{ marginTop: 12 }}><RowCard title={t('🚩 Բողոք / խնդիր')} sub={t('ապրանքի կամ ծրագրի մասին՝ ադմինին')} onPress={() => router.push('/complaints')} /></View>
        <DangerZone />
        <Button kind="outline" label={t('Դուրս գալ')} onPress={() => { signOut(); router.replace('/'); }} />
      </ScrollView>
    </Screen>
  );
}
