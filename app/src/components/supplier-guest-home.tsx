// §215. Մատակարար՝ դեռ առանց աշխատանքային նույնականացման. մենեջերի գլխավորը (դատարկ թվերով), գործողությունները՝ «💼 1 քայլ» (/nowork)
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { DHeader, Tiles } from '@/components/d-home';
import { MonthRing } from '@/components/hero-card';
import { RefreshScroll } from '@/components/refresh-scroll';
import { colors } from '@/lib/theme';
import { Screen, styles } from '@/lib/ui';

/** Գործողություն, որ աշխատանքային նույնականացում է պահանջում → «👤 Ես» (/nowork) */
export const needWork = () => router.push('/nowork');

export function SupplierGuestHome() {
  return (
    <Screen>
      <DHeader />
      <RefreshScroll contentContainerStyle={{ gap: 6, paddingBottom: 12 }}>
        <MonthRing tone="firm" title={t('Վաճառք')} stats={{ amount: 0, count: 0, prev: 0, prevCount: 0 }} goldLabel={t('Ոսկե մատակարար')} subject={{ kind: 'user' }}
          today={[
            { color: '#2E9E5B', value: 0, label: t('առաքված'), onPress: needWork },
            { color: '#2F6FD6', value: 0, label: t('ճանապարհին'), onPress: needWork },
            { color: '#E08A1E', value: 0, label: t('նոր պատվեր'), onPress: needWork },
          ]}
          chips={[
            { value: 0, label: t('պատվեր'), onPress: needWork },
            { value: 0, label: t('գնորդ'), onPress: needWork },
          ]}
          onPress={needWork}
        />
        <Tiles items={[
          { icon: '🛒', title: t('Ապրանքներ'), sub: t('ավելացնել →'), onPress: needWork },
          { icon: '🏪', title: t('Գնորդներ'), sub: t('հրավիրել →'), onPress: needWork },
          { icon: '🛣', title: t('Գծեր'), sub: t('առաքման օրեր →'), onPress: needWork },
          { icon: '🟢', title: t('Live շուկա'), sub: t('գնորդների պահանջներ'), onPress: () => router.push('/market') },
        ]} />
        <Pressable accessibilityRole="button" accessibilityLabel={t('Շարունակել')} onPress={needWork}
          style={{ borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft, borderRadius: 24, borderCurve: 'continuous', padding: 18, gap: 8, marginTop: 8 }}>
          <Text style={{ fontSize: 19, fontWeight: '500', color: colors.text }}>{t('🎯 Ձեզ մնացել է 1 քայլ')}</Text>
          <Text style={styles.body}>{t('Նշեք, թե ինչ եք վաճառում և որտեղ եք աշխատում, և կօգտվեք բոլոր հնարավորություններից։')}</Text>
          <View style={{ alignSelf: 'flex-start', backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16, marginTop: 4 }}>
            <Text style={{ color: '#fff', fontWeight: '600' }}>{t('Շարունակել ›')}</Text>
          </View>
        </Pressable>
      </RefreshScroll>
    </Screen>
  );
}
