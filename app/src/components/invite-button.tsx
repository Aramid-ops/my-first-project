// 🔑 Հրավերի կոդ (6 թիվ)՝ քարտ «Աշխատանք» էջում (SPEC §80). կոդով դառնում ես ֆիրմայի/բիզնեսի աշխատող
import { router } from 'expo-router';
import { useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';

export function InviteCodeCard() {
  const { acceptInvite } = useStore();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const join = async () => {
    setBusy(true);
    const r = await acceptInvite(code).catch(() => ({ error: 'Կապ չկա. փորձեք նորից', firm: undefined }));
    setBusy(false);
    if (r.error) return setMsg({ ok: false, text: r.error });
    setMsg({ ok: true, text: `Դուք այժմ «${r.firm}»-ի աշխատող եք ✓` });
    setTimeout(() => router.replace('/'), 1200);
  };
  return (
    <Card style={{ gap: 10 }}>
      <Text style={[styles.strong, { fontSize: 17 }]}>🔑 Հրավերի կոդ</Text>
      <Text style={styles.muted}>Ղեկավարը կամ մենեջերը ձեզ տվե՞լ է 6 թվանոց կոդ։ Գրեք այստեղ և սեղմեք «Միանալ»։ Կոդը մեկանգամյա է և գործում է 48 ժամ։</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput accessibilityLabel="Հրավերի կոդ" value={code} onChangeText={(v) => { setCode(v.replace(/\D/g, '').slice(0, 6)); setMsg(null); }}
          keyboardType="number-pad" placeholder="000000" placeholderTextColor={colors.textMuted} maxLength={6}
          style={{ flex: 1, minHeight: 52, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 24, fontWeight: '700', letterSpacing: 6, textAlign: 'center', color: colors.text, backgroundColor: colors.card }} />
        <Button label={busy ? '…' : 'Միանալ'} disabled={code.length !== 6 || busy} onPress={join} />
      </View>
      {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}
    </Card>
  );
}
