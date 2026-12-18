// §209. Նորեկի գլխավոր էջ. կանաչ հրավեր՝ անցնել նույնականացում (կարմիր «🔒»-ի փոխարեն),
// և ֆիրմա բացողի մոտ՝ «⏳ Սպասում ենք տնօրենին» (տնօրենի հրավերի կոդը)։
import { t } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { head, thin } from '@/components/thin';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Card, styles } from '@/lib/ui';

export function IdentifyCard({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('Անցնել նույնականացում')} onPress={onPress}
      style={{ borderWidth: 1.5, borderColor: colors.primary, backgroundColor: colors.primarySoft, borderRadius: 24, borderCurve: 'continuous', padding: 18, gap: 8, marginTop: 8 }}>
      <Text style={{ fontSize: 19, fontWeight: '500', color: colors.text }}>{t('🪪 Եկեք նույնականացնենք ձեզ')}</Text>
      <Text style={styles.body}>{text}</Text>
      <View style={{ alignSelf: 'flex-start', backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16, marginTop: 4 }}>
        <Text style={{ color: '#fff', fontWeight: '600' }}>{t('Անցնել նույնականացում ›')}</Text>
      </View>
    </Pressable>
  );
}

export function DirectorWait({ businessId }: { businessId?: string | null }) {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    if (!businessId) return;
    supabase.rpc('director_code', { p_business: businessId }).then(({ data }) => setCode((data as string) ?? null));
  }, [businessId]);
  if (!code) return null;
  return (
    <Card style={{ ...thin(), gap: 6, borderColor: colors.primary, borderWidth: 1 }}>
      <Text style={head()}>{t('⏳ Սպասում ենք տնօրենին')}</Text>
      <Text style={styles.muted}>{t('Տվեք կոդը տնօրենին. գրանցվելիս թող ընտրի «🔑 Ֆիրմայի աշխատող» և գրի այն։ Գործում է 48 ժամ։')}</Text>
      <Pressable accessibilityRole="button" onPress={() => Share.share({ message: t('«Մատակարար» հավելվածի տնօրենի կոդը՝ {c}', { c: code }) })}>
        <Text selectable style={{ fontSize: 28, letterSpacing: 6, textAlign: 'center', color: colors.text }}>{code}</Text>
        <Text style={{ textAlign: 'center', color: colors.primaryText }}>{t('📤 Ուղարկել')}</Text>
      </Pressable>
    </Card>
  );
}
