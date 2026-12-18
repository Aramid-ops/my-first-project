// Կոդը՝ SMS / WhatsApp / Viber-ով, պատրաստի տեքստով (ավտոմատ SMS՝ հետո, SMS ծառայությամբ)
import { t } from '@/lib/i18n';
import { Linking, Platform, Text, View } from 'react-native';

import { inviteText } from '@/lib/links';
import { Button, styles } from '@/lib/ui';

export function InviteSend({ code, phone, firm, text }: { code: string; phone: string; firm: string; text?: string }) {
  const body = text ?? `${t('Բարև։')} ${inviteText(t('{f}-ը հրավիրում է ձեզ', { f: firm }), code)}`;
  const enc = encodeURIComponent(body);
  const digits = phone.replace(/\D/g, '');
  const has = digits.length > 4;
  const open = (url: string) => Linking.openURL(url).catch(() => {});
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      <Button label="SMS" onPress={() => open(`sms:${has ? `+${digits}` : ''}${Platform.OS === 'ios' ? '&' : '?'}body=${enc}`)} style={{ flex: 1 }} />
      <Button label="WhatsApp" onPress={() => open(has ? `https://wa.me/${digits}?text=${enc}` : `https://wa.me/?text=${enc}`)} style={{ flex: 1 }} />
      <Button label="Viber" onPress={() => open(`viber://forward?text=${t}`)} style={{ flex: 1 }} />
    </View>
  );
}

/** SPEC §74. Հուշում. արդեն գրանցված մարդուն էլ կարելի է հրավիրել */
export function InviteHint() {
  return (
    <Text style={styles.muted}>
      {t('💡 Մարդն արդեն գրանցվա՞ծ է «Մատակարար»-ում։ Նույն կոդը նա կգրի իր հավելվածում՝ «🔑 Հրավերի կոդ»։ Կամ խնդրեք նրա կոդը (P-…) և գտեք նրան «💼 Աշխատանք»-ում։')}
    </Text>
  );
}
