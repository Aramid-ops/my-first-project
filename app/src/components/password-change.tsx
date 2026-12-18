// 🔑 Փոխել գաղտնաբառը (SPEC §59). հին → նոր → կրկնել; հինը ստուգվում է մուտքով
import { t } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { RowCard } from '@/components/home-kit';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Field } from '@/lib/ui';
import { head, thin } from '@/components/thin';

export function PasswordChange() {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ old: '', pw: '', pw2: '' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState('');
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ''));
  }, []);
  const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

  if (!open)
    return (
      <View style={{ gap: 6 }}>
        <RowCard title={t("🔑 Փոխել գաղտնաբառը")} sub={email ? `✉️ ${email}` : undefined} onPress={() => { setOpen(true); setMsg(null); }} />
        {msg?.ok ? <Text style={{ color: colors.primaryText }}>{msg.text}</Text> : null}
      </View>
    );

  const save = async () => {
    if (f.pw.length < 8) return setMsg({ ok: false, text: t('Նոր գաղտնաբառը՝ առնվազն 8 նիշ') });
    if (f.pw !== f.pw2) return setMsg({ ok: false, text: t('Նոր գաղտնաբառերը չեն համընկնում') });
    if (f.pw === f.old) return setMsg({ ok: false, text: t('Նոր գաղտնաբառը նույնն է, ինչ հինը') });
    if (!email) return setMsg({ ok: false, text: t('Էլ. փոստը դեռ չի բեռնվել, փորձեք նորից') });
    setBusy(true);
    const { error: bad } = await supabase.auth.signInWithPassword({ email, password: f.old });
    if (bad) { setBusy(false); return setMsg({ ok: false, text: t('Հին գաղտնաբառը սխալ է') }); }
    const { error } = await supabase.auth.updateUser({ password: f.pw });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    setF({ old: '', pw: '', pw2: '' });
    setOpen(false);
    setMsg({ ok: true, text: t('✓ Գաղտնաբառը փոխվեց') });
  };

  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <Text style={head()}>{t('Փոխել գաղտնաբառը')}</Text>
      <Field label={t("Հին գաղտնաբառ")} value={f.old} onChangeText={set('old')} secure />
      <Field label={t("Նոր գաղտնաբառ (առնվազն 8 նիշ)")} value={f.pw} onChangeText={set('pw')} secure autoComplete="new-password" />
      <Field label={t("Կրկնել նոր գաղտնաբառը")} value={f.pw2} onChangeText={set('pw2')} secure autoComplete="new-password" />
      {msg && !msg.ok ? <Text style={{ color: colors.warnText }}>{msg.text}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="outline" label={t("Չեղարկել")} style={{ flex: 1 }} onPress={() => { setOpen(false); setMsg(null); setF({ old: '', pw: '', pw2: '' }); }} />
        <Button label={busy ? '…' : t('Պահպանել')} style={{ flex: 1 }} disabled={busy || !f.old || !f.pw || !f.pw2} onPress={save} />
      </View>
    </Card>
  );
}
