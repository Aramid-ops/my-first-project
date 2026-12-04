// Կոդը՝ SMS / WhatsApp / Viber-ով, պատրաստի տեքստով (ավտոմատ SMS՝ հետո, SMS ծառայությամբ)
import { Linking, Platform, Text, View } from 'react-native';

import { inviteLink } from '@/lib/links';
import { Button, styles } from '@/lib/ui';

export function InviteSend({ code, phone, firm, text }: { code: string; phone: string; firm: string; text?: string }) {
  const body = text ?? `Բարև։ ${firm}-ը հրավիրում է ձեզ «Մատակարար» հավելված։ Գրանցվեք այս հղումով (գործում է 48 ժամ)՝ ${inviteLink(code)}`;
  const t = encodeURIComponent(body);
  const digits = phone.replace(/\D/g, '');
  const has = digits.length > 4;
  const open = (url: string) => Linking.openURL(url).catch(() => {});
  return (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      <Button label="SMS" onPress={() => open(`sms:${has ? `+${digits}` : ''}${Platform.OS === 'ios' ? '&' : '?'}body=${t}`)} style={{ flex: 1 }} />
      <Button label="WhatsApp" onPress={() => open(has ? `https://wa.me/${digits}?text=${t}` : `https://wa.me/?text=${t}`)} style={{ flex: 1 }} />
      <Button label="Viber" onPress={() => open(`viber://forward?text=${t}`)} style={{ flex: 1 }} />
    </View>
  );
}

/** SPEC §74. Հուշում. արդեն գրանցված մարդուն էլ կարելի է հրավիրել */
export function InviteHint() {
  return (
    <Text style={styles.muted}>
      💡 Մարդն արդեն գրանցվա՞ծ է «Մատակարար»-ում։ Նույն կոդը նա կգրի իր հավելվածում՝ «🔑 Հրավերի կոդ»։ Կամ խնդրեք նրա կոդը (P-…) և գտեք նրան «💼 Աշխատանք»-ում։
    </Text>
  );
}
