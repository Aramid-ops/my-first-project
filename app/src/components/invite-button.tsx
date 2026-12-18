// 🔑 Հրավերի կոդ (6 թիվ)՝ քարտ «Աշխատանք» էջում (SPEC §80). կոդով դառնում ես ֆիրմայի/բիզնեսի աշխատող
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';

/** value՝ կոդն արդեն գրված է ուրիշ դաշտում («💼 Աշխատանք»-ի մեկ «🔑 Կոդ» դաշտը, SPEC §98)՝ միայն «Միանալ» կոճակ */
export function InviteCodeCard({ value }: { value?: string } = {}) {
  const { acceptInvite } = useStore();
  // հղումով (?invite=123456)՝ ինքնաբերաբար (SPEC §94)
  const { invite } = useLocalSearchParams<{ invite?: string | string[] }>();
  const fromLink = String((Array.isArray(invite) ? invite[0] : invite) ?? '').replace(/\D/g, '').slice(0, 6);
  const [code, setCode] = useState(fromLink);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const join = async (c = code) => {
    setBusy(true);
    const r = await acceptInvite(c).catch(() => ({ error: t('Կապ չկա. փորձեք նորից'), firm: undefined }));
    setBusy(false);
    if (r.error) return setMsg({ ok: false, text: `✕ ${r.error}` });
    setMsg({ ok: true, text: t('✓ Միացաք «{a}»-ին · բացում ենք…', { a: r.firm }) });
    setTimeout(() => router.replace('/'), 1200);
  };
  useEffect(() => {
    if (fromLink.length !== 6) return;
    const t = setTimeout(() => join(fromLink), 0);
    return () => clearTimeout(t);
    // միայն մեկ անգամ՝ հղումով բացելիս
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromLink]);
  if (value !== undefined) {
    return (
      <Card style={{ gap: 8 }}>
        <Button label={busy ? '…' : t('🔑 Միանալ կոդով {value}', { value })} disabled={busy} onPress={() => join(value)} />
        {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.danger, fontWeight: '400' }}>{msg.text}</Text> : null}
      </Card>
    );
  }
  return (
    <Card style={{ gap: 10 }}>
      <Text style={[styles.strong, { fontSize: 17 }]}>{t('🔑 Աշխատել այլ ֆիրմայում')}</Text>
      <Text style={styles.muted}>{t('Ղեկավարը կամ մենեջերը ձեզ տվե՞լ է 6 թվանոց կոդ։ Գրեք այստեղ և սեղմեք «Միանալ»։ Կոդը մեկանգամյա է և գործում է 48 ժամ։')}</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput accessibilityLabel={t("Հրավերի կոդ")} value={code} onChangeText={(v) => { setCode(v.replace(/\D/g, '').slice(0, 6)); setMsg(null); }}
          keyboardType="number-pad" placeholder="000000" placeholderTextColor={colors.textMuted} maxLength={6}
          style={{ flex: 1, minHeight: 52, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 24, fontWeight: '400', letterSpacing: 6, textAlign: 'center', color: colors.text, backgroundColor: colors.card }} />
        <Button label={busy ? '…' : t('Միանալ')} disabled={code.length !== 6 || busy} onPress={() => join()} />
      </View>
      {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.danger, fontWeight: '400' }}>{msg.text}</Text> : null}
    </Card>
  );
}
