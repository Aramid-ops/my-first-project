// §209. 👤 Անձնական նույնականացում. էլ. փոստ, անուն, հեռախոս (հաշվի տվյալներում, ոչ ֆիրմայի)։
// Մարդը կարող է աշխատել ցանկացած ֆիրմայում. ֆիրմայից դուրս գալիս սրանք մնում են իր մոտ։
import { t } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { head, thin } from '@/components/thin';
import { isValidPhone, normalizePhone } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Field, styles } from '@/lib/ui';

const ok = (b: boolean) => (b ? ' ✅' : '');

export function PersonalCard() {
  const [me, setMe] = useState<{ email: string; name: string; phone: string } | null>(null);
  const [f, setF] = useState({ name: '', phone: '' });
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      const u = data.user;
      const m = (u?.user_metadata ?? {}) as { name?: string; phone?: string };
      setMe({ email: u?.email ?? '', name: m.name ?? '', phone: m.phone ?? '' });
      setF({ name: m.name ?? '', phone: m.phone ?? '' });
    });
  }, []);
  if (!me) return null;
  const nameOk = f.name.trim().length > 1;
  const phoneOk = isValidPhone(f.phone);
  const changed = f.name.trim() !== me.name || normalizePhone(f.phone) !== me.phone;
  const save = async () => {
    const data = { name: f.name.trim(), phone: normalizePhone(f.phone) };
    const { error } = await supabase.auth.updateUser({ data });
    if (error) return setMsg(error.message);
    setMe({ ...me, ...data });
    setMsg(t('Պահված է ✓'));
  };
  return (
    <Card style={{ ...thin(), gap: 10, borderColor: colors.primary, borderWidth: 1 }}>
      <Text style={head()}>{t('👤 Անձնական նույնականացում')}</Text>
      <Text style={styles.muted}>{t('Սա ձեր անձնական հաշիվն է։ Դրանով կարող եք աշխատել ցանկացած ֆիրմայում, իսկ դուրս գալիս այն մնում է ձեզ մոտ։')}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={styles.body}>{t('Էլ. փոստ')}</Text>
        <Text style={[styles.body, { flexShrink: 1 }]} numberOfLines={1}>{me.email} ✅</Text>
      </View>
      <Field label={t('Անուն, ազգանուն') + ok(nameOk)} value={f.name} onChangeText={(v) => { setMsg(null); setF({ ...f, name: v }); }} autoComplete="name" />
      <Field label={t('Հեռախոս') + ok(phoneOk)} value={f.phone} onChangeText={(v) => { setMsg(null); setF({ ...f, phone: v }); }} keyboardType="phone-pad" />
      {changed ? <Button label={t('Պահել')} disabled={!nameOk || !phoneOk} onPress={save} /> : null}
      {msg ? <Text style={{ color: msg.endsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
    </Card>
  );
}
