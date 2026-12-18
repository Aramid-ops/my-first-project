// §210. «Իմ բիզնեսը». ֆիրմա բացողը հրավիրում է իսկական տնօրենին կոդով (48 ժամ)։
// Կոդով եկողը դառնում է տնօրեն, բացողը՝ աշխատող (accept_invite)
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Pressable, Share, Text } from 'react-native';

import { head, thin } from '@/components/thin';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';

export function DirectorInvite({ businessId }: { businessId: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const get = async () => {
    const { data, error } = await supabase.rpc('director_code', { p_business: businessId });
    if (error) setErr(t(error.message)); else setCode(data as string);
  };
  return (
    <Card style={{ ...thin(), gap: 8 }}>
      <Text style={head()}>{t('👑 Տնօրենը ուրի՞շն է')}</Text>
      <Text style={styles.muted}>{t('Տվեք կոդը տնօրենին. գրանցվելիս թող ընտրի «Ֆիրմայի աշխատող» և գրի այն։ Նա կդառնա տնօրեն, դուք՝ աշխատող։ Գործում է 48 ժամ։')}</Text>
      {code ? (
        <Pressable accessibilityRole="button" onPress={() => Share.share({ message: t('«Մատակարար» հավելվածի տնօրենի կոդը՝ {c}', { c: code }) })}>
          <Text selectable style={{ fontSize: 28, letterSpacing: 6, textAlign: 'center', color: colors.text }}>{code}</Text>
          <Text style={{ textAlign: 'center', color: colors.primaryText }}>{t('📤 Ուղարկել')}</Text>
        </Pressable>
      ) : (
        <Button kind="outline" label={t('👑 Տնօրենին հրավիրել կոդով')} onPress={get} />
      )}
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
    </Card>
  );
}
