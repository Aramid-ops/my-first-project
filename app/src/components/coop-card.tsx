// SPEC §74. 🤝 Համագործակցել չաթում (գնորդ ↔ մատակարար). մեկը առաջարկում է, մյուսը ընդունում է →
// անունները բացվում են (եթե թաքնված էին) և գնորդից գնում է միանալու հայտ, մատակարարը ընդունում է սովորական ձևով։
import { t } from '@/lib/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button } from '@/lib/ui';

type State = { can: boolean; linked?: boolean; last?: { id: string; status: 'pending' | 'accepted' | 'declined'; mine: boolean } | null };

export function CoopCard({ conversationId, onChange }: { conversationId: string; onChange?: () => void }) {
  const { sync } = useStore();
  const [st, setSt] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('chat_coop_state', { p_conv: conversationId });
    setSt((data as State) ?? null);
  }, [conversationId]);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);
  if (!st) return null;
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    setBusy(true);
    const { error } = await p;
    setBusy(false);
    setMsg(error?.message ?? null);
    await load();
    if (!error) {
      onChange?.();
      sync();
    }
  };
  const last = st.last;
  // ինձ ուղղված առաջարկ
  if (last?.status === 'pending' && !last.mine) {
    return (
      <View style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 14, gap: 6 }}>
        <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '400' }}>{t('🤝 ԱՌԱՋԱՐԿՈՒՄ Է ՀԱՄԱԳՈՐԾԱԿՑԵԼ')}</Text>
        <Text style={{ color: colors.onDarkMuted, fontSize: 13 }}>{t('Ընդունելուց հետո անունները կբացվեն, և մատակարարը կստանա միանալու հայտ։')}</Text>
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <Button kind="outline" label={t("✕ Մերժել")} disabled={busy} onPress={() => run(supabase.rpc('coop_answer', { p_id: last.id, p_accept: false }))} style={{ flex: 1 }} />
          <Button label={t("✓ Ընդունել")} disabled={busy} onPress={() => run(supabase.rpc('coop_answer', { p_id: last.id, p_accept: true }))} style={{ flex: 1 }} />
        </View>
        {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      </View>
    );
  }
  if (last?.status === 'pending' && last.mine) {
    return <Text style={{ color: colors.textMuted, textAlign: 'center', fontSize: 13 }}>{t('🤝 Առաջարկը ուղարկված է. սպասում ենք պատասխանի')}</Text>;
  }
  if (!st.can) return null;
  return (
    <View style={{ gap: 6 }}>
      <Button kind="dark" label={t("🤝 Համագործակցել")} disabled={busy} onPress={() => run(supabase.rpc('coop_propose', { p_conv: conversationId }))} />
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
    </View>
  );
}
