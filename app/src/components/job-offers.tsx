// 💼 Աշխատանքի առաջարկ չաթում (SPEC §39, §114). ղեկավարը կամ ցանկացած մենեջեր՝ ցանկացած դեր,
// ստացողը քարտում սեղմում է «✓ Ընդունել»։ Մեկ անգամյա։
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { loadContacts } from '@/lib/chat';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Chips, styles } from '@/lib/ui';

type Offer = { id: string; firm_name: string; role: string; department: string | null; status: string; mine: boolean };
const roleName: Record<string, string> = { manager: 'Մենեջեր', staff: 'Աշխատող', driver: 'Վարորդ' };
const statusText: Record<string, string> = { pending: 'Սպասում է պատասխանի', accepted: '✓ Ընդունված է', declined: '✕ Մերժված է' };

export function JobOffers({ other, title }: { other: string; title?: string }) {
  const { session, employees, departments, reload } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const canOffer = me?.role === 'admin' || me?.role === 'manager';
  const [offers, setOffers] = useState<Offer[]>([]);
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  // §153. արդեն թիմից է՝ «Առաջարկել աշխատանք» պետք չէ
  const [teammate, setTeammate] = useState(true);
  const load = useCallback(async () => {
    if (!other) return;
    const [{ data }, team] = await Promise.all([supabase.rpc('chat_job_offers', { other }), loadContacts()]);
    setOffers((data ?? []) as Offer[]);
    setTeammate(team.some((c) => c.team && c.userId === other));
  }, [other]);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);
  if (!other) return null;
  // §114. բոլոր դերերը (ղեկավարը հետո կարող է մենեջերի համար փակել)
  // §127. առաքման բաժինը՝ վարորդ / առաքիչ / բանվոր (role = driver)
  const choices = [{ value: 'manager|', label: t('Մենեջեր') }, { value: 'driver|', label: t('🚗 Վարորդ') }, { value: 'driver|Առաքիչ', label: t('🚶 Առաքիչ') }, { value: 'driver|Բանվոր', label: t('💪 Բանվոր') },
    ...[...new Set(['Հաշվապահություն', 'Պահեստ', ...departments])].filter((d) => d !== 'Բանվոր' && d !== 'Առաքիչ' && d !== 'Առաքման բաժին').map((d) => ({ value: `staff|${d}`, label: t(d) }))];
  // հաշվետարին՝ «Հաշվապահություն» միանգամից ընտրված
  const value = pick || ((title?.includes('հաշվետար') || title?.includes(t('հաշվետար'))) ? 'staff|Հաշվապահություն' : '');
  const send = async () => {
    const [role, dept] = value.split('|');
    const { error } = await supabase.rpc('invite_user', { p_user: other, p_role: role, p_department: dept || null });
    if (error) setMsg(error.message);
    else { setOpen(false); setPick(''); setMsg(null); load(); }
  };
  const answer = async (id: string, accept: boolean) => {
    const { error } = await supabase.rpc('answer_job_invite', { p_invite: id, p_accept: accept });
    if (error) { setMsg(error.message); return; }
    if (accept) { await reload(); router.replace('/'); } else load();
  };
  return (
    <View style={{ gap: 8 }}>
      {offers.map((o) => (
        <View key={o.id} style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 14, gap: 4 }}>
          <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '400' }}>{o.mine ? t('💼 ԴՈՒՔ ԱՌԱՋԱՐԿԵՑԻՔ ԱՇԽԱՏԱՆՔ') : t('💼 ԱՌԱՋԱՐԿ ԱՇԽԱՏԱՆՔ')}</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 17, fontWeight: '400' }}>{o.firm_name} · {o.department ? t(o.department) : t(roleName[o.role] ?? o.role)}</Text>
          <Text style={{ color: colors.onDarkMuted, fontSize: 13 }}>{t(statusText[o.status] ?? o.status)} · {t('մեկ անգամյա')}</Text>
          {!o.mine && o.status === 'pending' ? (
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
              <Button kind="outline" label={t("✕ Մերժել")} onPress={() => answer(o.id, false)} style={{ flex: 1 }} />
              <Button label={t("✓ Ընդունել")} onPress={() => answer(o.id, true)} style={{ flex: 1 }} />
            </View>
          ) : null}
        </View>
      ))}
      {canOffer && !teammate ? (
        open ? (
          <View style={[styles.card, { gap: 10 }]}>
            <Text style={head()}>{t('Առաջարկել աշխատանք')}</Text>
            <Chips options={choices} value={value} onChange={setPick} />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button kind="outline" label={t("Չեղարկել")} onPress={() => setOpen(false)} style={{ flex: 1 }} />
              <Button label={t("Ուղարկել")} disabled={!value} onPress={send} style={{ flex: 1 }} />
            </View>
          </View>
        ) : (
          <Button kind="outline" label={t("💼 Առաջարկել աշխատանք")} onPress={() => { setOpen(true); setMsg(null); }} />
        )
      ) : null}
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
    </View>
  );
}
