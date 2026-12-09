// 📨 Հրավերներ (SPEC §84.3). ուղղակի հրավերներ (P- կոդով) և աշխատանքի առաջարկներ՝ ամեն գլխավոր էջում.
// «✓ Ընդունել»՝ միանում է և բացում այդ տեղը, «✕ Մերժել»՝ հրավիրողը տեսնում է ✕։ Չկա հրավեր՝ ոչինչ չի երևում։
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';

import { PLACE_KEY } from '@/lib/data';
import { joinedText, placeFor, type JoinInfo } from '@/lib/invites';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button } from '@/lib/ui';

type Item = { id: string; title: string; job: boolean };
const roleName: Record<string, string> = { manager: 'մենեջեր', staff: 'աշխատող', driver: 'վարորդ' };

export function InvitesInbox() {
  const { reload, userEmail } = useStore();
  const [items, setItems] = useState<Item[]>([]);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const fetchItems = useCallback(async (): Promise<Item[]> => {
    const [ci, ji] = await Promise.all([
      supabase.from('code_invites').select('id, title').eq('status', 'pending').order('created_at', { ascending: false }),
      supabase.from('job_invites').select('id, role, department, firms(name)').eq('status', 'pending'),
    ]);
    // job_invites-ում firms-ը կապ է (մեկ տող)
    const jobs = ((ji.data ?? []) as unknown as { id: string; role: string; department: string | null; firms: { name: string } | null }[])
      .map((j) => ({ id: j.id, job: true, title: `${j.firms?.name ?? ''} · ${j.department ?? roleName[j.role] ?? j.role}` }));
    return [...((ci.data ?? []) as { id: string; title: string }[]).map((c) => ({ ...c, job: false })), ...jobs];
  }, []);
  const load = useCallback(async () => setItems(await fetchItems()), [fetchItems]);
  useEffect(() => {
    if (!userEmail) return;
    let live = true;
    fetchItems().then((x) => {
      if (live) setItems(x);
    });
    return () => {
      live = false;
    };
  }, [fetchItems, userEmail]);
  if (!items.length && !msg) return null;

  const answer = async (it: Item, accept: boolean) => {
    setBusy(true);
    setMsg(null);
    const { data, error } = it.job
      ? await supabase.rpc('answer_job_invite', { p_invite: it.id, p_accept: accept })
      : await supabase.rpc('answer_code_invite', { p_id: it.id, p_accept: accept });
    setBusy(false);
    if (error) return setMsg({ ok: false, text: error.message });
    if (!accept) return load();
    const info: JoinInfo = it.job ? { kind: 'firm', name: String(data), title: it.title, role: '' } : (data as JoinInfo);
    await AsyncStorage.setItem(PLACE_KEY, placeFor(info));
    setMsg({ ok: true, text: joinedText(info) });
    setItems([]);
    await reload();
    router.replace('/');
  };

  return (
    <View style={{ gap: 8, marginBottom: 8 }}>
      {items.map((it) => (
        <View key={it.id} style={{ backgroundColor: colors.dark, borderRadius: radius.xl, padding: 16, gap: 6 }}>
          <Text style={{ color: colors.gold, fontSize: 12, fontWeight: '800' }}>📨 ՀՐԱՎԵՐ</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '800' }}>{it.title}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
            <Button kind="outline" label="✕ Մերժել" disabled={busy} onPress={() => answer(it, false)} style={{ flex: 1 }} />
            <Button label="✓ Ընդունել" disabled={busy} onPress={() => answer(it, true)} style={{ flex: 1 }} />
          </View>
        </View>
      ))}
      {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.danger, fontWeight: '600' }}>{msg.ok ? '' : '⚠ '}{msg.text}</Text> : null}
    </View>
  );
}
