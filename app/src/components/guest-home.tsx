// §210. Գնորդ՝ դեռ առանց ֆիրմայի. սովորական գլխավոր էջը (դատարկ թվերով) և «Ձեզ մնացել է 1 քայլ» քարտը
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { DHeader, Tiles, useMonthStats } from '@/components/d-home';
import { MonthRing } from '@/components/hero-card';
import { RefreshScroll } from '@/components/refresh-scroll';
import { colors, radius } from '@/lib/theme';
import { Screen, styles } from '@/lib/ui';

/** Գործողություն, որ ֆիրմա է պահանջում → «👤 Ես» էջ (բացել ֆիրմա կամ միանալ կոդով) */
export const needFirm = () => router.push('/shop/profile');

export function OneStepCard() {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Շարունակել')} onPress={needFirm}
      style={{ borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft, borderRadius: 24, borderCurve: 'continuous', padding: 18, gap: 8, marginTop: 8 }}>
      <Text style={{ fontSize: 19, fontWeight: '500', color: colors.text }}>{t('🎯 Ձեզ մնացել է 1 քայլ')}</Text>
      <Text style={styles.body}>{t('Միացեք ձեր ֆիրմային կամ բացեք նորը, և կօգտվեք հավելվածի բոլոր հնարավորություններից։')}</Text>
      <View style={{ alignSelf: 'flex-start', backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16, marginTop: 4 }}>
        <Text style={{ color: '#fff', fontWeight: '600' }}>{t('Շարունակել ›')}</Text>
      </View>
    </Pressable>
  );
}

export function GuestHome() {
  const month = useMonthStats();
  return (
    <Screen>
      <DHeader />
      <RefreshScroll contentContainerStyle={{ gap: 6, paddingBottom: 12 }}>
        <Pressable accessibilityRole="search" accessibilityLabel={t('Որոնում')} onPress={needFirm}
          style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 14, borderRadius: radius.lg }]}>
          <Text style={{ fontSize: 16 }}>🔍</Text>
          <Text style={[styles.muted, { fontSize: 15 }]} numberOfLines={1}>{t('Ի՞նչ եք փնտրում (օր.՝ ձու, կաթ)')}</Text>
        </Pressable>
        <MonthRing tone="shop" title={t('Գնումներ')} stats={month} goldLabel={t('Ոսկե գնորդ')} subject={{ kind: 'shop' }}
          today={[
            { color: '#2E9E5B', value: 0, label: t('առաքված'), onPress: needFirm },
            { color: '#2F6FD6', value: 0, label: t('ճանապարհին'), onPress: needFirm },
            { color: '#E08A1E', value: 0, label: t('սպասում են'), onPress: needFirm },
          ]}
          chips={[
            { value: 0, label: t('պատվեր'), onPress: needFirm },
            { value: 0, label: t('մատակարար'), onPress: needFirm },
          ]}
          onPress={() => router.push('/reports')}
        />
        <Tiles items={[
          { icon: '🏭', title: t('Մատակարարներ'), sub: t('Գտեք և միացեք →'), onPress: needFirm },
          { icon: '🟢', title: t('Live շուկա'), sub: t('թարմ առաջարկներ'), onPress: () => router.push('/market') },
        ]} />
        <OneStepCard />
      </RefreshScroll>
    </Screen>
  );
}
