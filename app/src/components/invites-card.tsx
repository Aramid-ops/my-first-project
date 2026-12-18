// 📨 Հրավերներ (SPEC §98). ինձ ուղարկված աշխատանքի հրավերները՝ ֆիրմայից (job_invites) և բիզնեսից (P- կոդով)։
// Ցույց է տրվում ամեն գլխավոր էջում, երբ հրավեր կա. «✓ Ընդունել» / «✕ Մերժել»։
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button } from '@/lib/ui';

type Invite = { id: string; kind: 'firm' | 'biz'; from: string; what: string; code?: string };
const firmRole: Record<string, string> = { manager: 'Մենեջեր', staff: 'Աշխատող', driver: 'Վարորդ' };
const bizRole: Record<string, string> = { accountant: 'Հաշվետար', storekeeper: 'Գլխավոր պահեստապետ', worker: 'Աշխատող' };

export function InvitesCard() {
  const { acceptInvite, reload } = useStore();
  const [list, setList] = useState<Invite[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const [{ data: f }, { data: b }] = await Promise.all([
      supabase.from('job_invites').select('id, role, department, firms(name)').eq('status', 'pending'),
      supabase.rpc('my_business_invites'),
    ]);
    setList([
      ...(f ?? []).map((x: any) => ({ id: x.id, kind: 'firm' as const, from: x.firms?.name ?? '', what: x.department ? t(x.department) : t(firmRole[x.role] ?? x.role) })),
      ...((b ?? []) as { id: string; business: string; role: string; place: string | null; code: string }[]).map((x) => ({
        id: x.id, kind: 'biz' as const, from: x.business, what: `${t(bizRole[x.role] ?? x.role)}${x.place ? ` · ${x.place}` : ''}`, code: x.code,
      })),
    ]);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (!list.length) return null;

  const answer = async (i: Invite, accept: boolean) => {
    setMsg(null);
    if (i.kind === 'biz') {
      if (!accept) {
        const { error } = await supabase.rpc('decline_business_invite', { p_id: i.id });
        return error ? setMsg(error.message) : load();
      }
      const r = await acceptInvite(i.code!);
      if (r.error) return setMsg(r.error);
    } else {
      const { error } = await supabase.rpc('answer_job_invite', { p_invite: i.id, p_accept: accept });
      if (error) return setMsg(error.message);
      if (!accept) return load();
      await reload();
    }
    router.replace('/');
  };

  return (
    <View style={{ gap: 8 }}>
      {list.map((i) => (
        <View key={i.id} style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 14, gap: 4 }}>
          <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '400' }}>{t('📨 ՀՐԱՎԵՐ ԱՇԽԱՏԱՆՔԻ')}</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '400' }}>{i.from} · {i.what}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Button kind="outline" label={t("✕ Մերժել")} onPress={() => answer(i, false)} style={{ flex: 1 }} />
            <Button label={t("✓ Ընդունել")} onPress={() => answer(i, true)} style={{ flex: 1 }} />
          </View>
        </View>
      ))}
      {msg ? <Text style={{ color: colors.danger, fontWeight: '400' }}>✕ {msg}</Text> : null}
    </View>
  );
}
