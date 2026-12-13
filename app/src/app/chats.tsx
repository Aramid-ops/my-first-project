// Զրույցներ + «Նոր զրույց» (միայն նրանց հետ, ում հետ կապ ունեմ)
// §151. «👥 Իմ թիմը»՝ վերևում, թիմակիցները՝ միանգամից, առանց փնտրելու
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { RefreshScroll } from '@/components/refresh-scroll';
import { loadContacts, openChat, useConversations, type Contact, type Conversation } from '@/lib/chat';
import { formatTime } from '@/lib/rules';
import { startsWithWord } from '@/lib/search';
import { colors } from '@/lib/theme';
import { Chips, Field, Screen, styles, Title } from '@/lib/ui';
import { HelpBox } from '@/components/guide';

export default function Chats() {
  const { list, reload: reloadChats } = useConversations();
  const [tab, setTab] = useState<'chats' | 'new'>('chats');
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    loadContacts().then(setContacts);
  }, []);
  const team = contacts.filter((c) => c.team);
  const teamIds = new Set(team.map((c) => c.userId));
  const byUser = new Map(list.map((c) => [c.other, c]));
  const others = list.filter((c) => !teamIds.has(c.other));
  const open = async (c: Contact) => {
    const known = byUser.get(c.userId);
    if (known) return router.push(`/chat/${known.id}`);
    const r = await openChat(c.userId);
    if (r.id) router.push(`/chat/${r.id}`);
    else setErr(r.error ?? null);
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title>Չաթ</Title>
      </View>
      <View style={{ marginBottom: 12 }}>
        <Chips options={[{ value: 'chats', label: 'Զրույցներ' }, { value: 'new', label: '+ Նոր զրույց' }]} value={tab} onChange={setTab} />
      </View>
      {err ? <Text style={{ color: colors.warnText, marginBottom: 8 }}>{err}</Text> : null}

      <RefreshScroll onRefresh={reloadChats} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
        <HelpBox id="chats" />
        {tab === 'chats' ? (
          <>
            {team.length ? <Text style={[styles.strong, { marginTop: 4 }]}>👥 Իմ թիմը · {team.length}</Text> : null}
            {team.map((c) => {
              const conv = byUser.get(c.userId);
              return (
                <Pressable key={c.userId} accessibilityRole="button" accessibilityLabel={`Գրել ${c.name}-ին`} onPress={() => open(c)} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.strong} numberOfLines={1}>{c.name}</Text>
                    <Text style={styles.muted} numberOfLines={1}>{conv?.lastText || c.subtitle}</Text>
                  </View>
                  <Meta c={conv} />
                </Pressable>
              );
            })}
            {team.length && others.length ? <Text style={[styles.strong, { marginTop: 8 }]}>💬 Զրույցներ</Text> : null}
            {others.length === 0 && !team.length ? (
              <Text style={styles.muted}>Դեռ զրույց չկա. սեղմեք «+ Նոր զրույց»</Text>
            ) : (
              others.map((c) => (
                <Pressable key={c.id} accessibilityRole="button" onPress={() => router.push(`/chat/${c.id}`)} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={styles.strong} numberOfLines={1}>{c.title}</Text>
                    <Text style={styles.muted} numberOfLines={1}>{c.lastText ?? ''}</Text>
                  </View>
                  <Meta c={c} />
                </Pressable>
              ))
            )}
          </>
        ) : (
          <>
            <Field label="Փնտրել" value={q} onChangeText={setQ} />
            {contacts
              .filter((c) => !c.team && startsWithWord(`${c.name} ${c.subtitle}`, q))
              .map((c) => (
                <Pressable key={c.userId} accessibilityRole="button" onPress={() => open(c)} style={[styles.card, { gap: 2 }]}>
                  <Text style={styles.strong}>{c.name}</Text>
                  <Text style={styles.muted}>{c.subtitle}</Text>
                </Pressable>
              ))}
            {contacts.every((c) => c.team) ? <Text style={styles.muted}>Դեռ կոնտակտ չկա. նրանք կհայտնվեն, երբ աշխատեք մատակարարների / սպառողների / գործընկերների հետ</Text> : null}
          </>
        )}
      </RefreshScroll>
    </Screen>
  );
}

/** ժամը և չկարդացածների թիվը */
function Meta({ c }: { c?: Conversation }) {
  if (!c) return null;
  return (
    <View style={{ alignItems: 'flex-end', gap: 4 }}>
      <Text style={styles.muted}>{formatTime(c.lastAt)}</Text>
      {c.unread ? (
        <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.dark, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
          <Text style={{ color: '#FFFFFF', fontSize: 12, fontWeight: '700' }}>{c.unread}</Text>
        </View>
      ) : null}
    </View>
  );
}
