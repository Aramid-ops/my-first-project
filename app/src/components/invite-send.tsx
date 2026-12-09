// Կոդը՝ SMS / WhatsApp / Viber-ով, պատրաստի տեքստով (ավտոմատ SMS՝ հետո, SMS ծառայությամբ)
// + 📨 ուղղակի՝ մարդու P- կոդով (SPEC §84.3)
import { useState } from 'react';
import { Linking, Platform, Text, TextInput, View } from 'react-native';

import { inviteLink } from '@/lib/links';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, styles } from '@/lib/ui';

/** Ուղարկվող տեքստը (SPEC §84.6). հղում + ինչպես մուտքագրել ձեռքով */
export const inviteText = (who: string, code: string) =>
  `Բարև։ ${who}-ը հրավիրում է ձեզ «Մատակարար» հավելված։ Սեղմեք հղումը (գործում է 48 ժամ)՝ ${inviteLink(code)}\n` +
  `Արդեն գրանցվա՞ծ եք. «💼 Աշխատանք» → «🔑 Կոդ» → ${code}`;

export function InviteSend({ code, phone, firm, text }: { code: string; phone: string; firm: string; text?: string }) {
  const body = text ?? inviteText(firm, code);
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
      💡 Մարդն արդեն գրանցվա՞ծ է «Մատակարար»-ում։ Նա կոդը կգրի «💼 Աշխատանք» → «🔑 Կոդ», կամ կոդը ստանալուց հետո ուղարկեք անմիջապես՝ նրա P- կոդով։
    </Text>
  );
}

/** 📨 Ուղարկել հրավերը անմիջապես մարդուն՝ իր P- կոդով (նա կտեսնի «📨 Հրավերներ» քարտը և push) */
export function SendToPerson({ code, onSent }: { code: string; onSent?: () => void }) {
  const [p, setP] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const send = async () => {
    setBusy(true);
    const { data, error } = await supabase.rpc('send_code_invite', { p_person: p.trim(), p_code: code });
    setBusy(false);
    setMsg(error ? { ok: false, text: error.message } : { ok: true, text: `✓ Ուղարկված է՝ ${data}. նա կտեսնի «📨 Հրավերներ»-ում` });
    if (!error) { setP(''); onSent?.(); }
  };
  return (
    <View style={{ gap: 6 }}>
      <Text style={styles.muted}>📨 Կամ ուղարկեք անմիջապես հավելվածում՝ նրա կոդով (P-…)</Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput accessibilityLabel="Մարդու կոդ" value={p} onChangeText={(v) => { setP(v.toUpperCase()); setMsg(null); }} placeholder="P-48213" autoCapitalize="characters"
          autoCorrect={false} placeholderTextColor={colors.textMuted} importantForAutofill="no"
          style={{ flex: 1, minHeight: 46, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, fontSize: 16, color: colors.text, backgroundColor: colors.card }} />
        <Button label={busy ? '…' : '📨 Ուղարկել'} disabled={busy || p.trim().length < 3} onPress={send} />
      </View>
      {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.danger, fontWeight: '600' }}>{msg.ok ? '' : '⚠ '}{msg.text}</Text> : null}
    </View>
  );
}
