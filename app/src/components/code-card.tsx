// 🔑 Կոդ (SPEC §84.7). մեկ դաշտ բոլոր կոդերի համար.
//   6 թիվ          → հրավեր. միանալ ֆիրմային/բիզնեսին, բացվում է այդ տեղը
//   S- W- F- P- / անուն → գտնել խանութ, պահեստ, ֆիրմա կամ մարդ → չաթ
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { joinedText } from '@/lib/invites';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';

type Row = { kind: 'shop' | 'firm' | 'person'; id: string; name: string; subtitle: string | null; code: string | null };
const icon = { shop: '🏪', firm: '🏭', person: '👤' };
const isInvite = (v: string) => /^\d{6}$/.test(v.trim());

export function CodeCard({ search = false }: { search?: boolean }) {
  const { joinByCode } = useStore();
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const t = q.trim();
  const invite = isInvite(t);
  const digitsOnly = /^\d+$/.test(t);

  // որոնում (կոդ կամ անուն)՝ փոքր դադարով
  useEffect(() => {
    if (invite || digitsOnly || t.length < 2 || (!search && !/^[SWFP]-/i.test(t))) return;
    let stale = false;
    const h = setTimeout(async () => {
      const { data, error } = await supabase.rpc('work_search', { q: t });
      if (stale) return;
      setRows((data ?? []) as Row[]);
      setMsg(error ? { ok: false, text: error.message } : null);
    }, 300);
    return () => {
      stale = true;
      clearTimeout(h);
    };
  }, [t, invite, digitsOnly, search]);

  const join = async () => {
    setBusy(true);
    const r = await joinByCode(t).catch(() => ({ error: 'Կապ չկա. փորձեք նորից', info: undefined }));
    setBusy(false);
    if (r.error || !r.info) return setMsg({ ok: false, text: r.error ?? 'Չստացվեց' });
    setMsg({ ok: true, text: joinedText(r.info) });
    setTimeout(() => router.replace('/'), 1200);
  };
  const open = async (r: Row) => {
    setBusy(true);
    const { data, error } = await supabase.rpc('work_open_chat', { p_kind: r.kind, p_id: r.id, p_code: r.kind === 'person' ? r.code : null });
    setBusy(false);
    if (error) setMsg({ ok: false, text: error.message });
    else router.push(`/chat/${data}`);
  };
  const showRows = !invite && !digitsOnly && t.length >= 2 && rows.length > 0;

  return (
    <Card style={{ gap: 10 }}>
      <Text style={[styles.strong, { fontSize: 17 }]}>🔑 Կոդ</Text>
      <Text style={styles.muted}>
        Հրավերի 6 թվանոց կոդ (միանալ աշխատանքի) կամ <Text style={styles.strong}>S-</Text> խանութ · <Text style={styles.strong}>W-</Text> պահեստ ·{' '}
        <Text style={styles.strong}>F-</Text> ֆիրմա · <Text style={styles.strong}>P-</Text> մարդ{search ? ', կամ անուն' : ''}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
        <TextInput accessibilityLabel="Կոդ" value={q} autoCapitalize="characters" autoCorrect={false} importantForAutofill="no"
          onChangeText={(v) => { setQ(v); setMsg(null); setRows([]); }}
          placeholder={search ? '123456, P-48213 կամ անուն' : '123456 կամ P-48213'} placeholderTextColor={colors.textMuted}
          style={{ flex: 1, minHeight: 52, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: invite ? 24 : 17,
            fontWeight: '700', letterSpacing: invite ? 6 : 0, textAlign: invite ? 'center' : 'left', color: colors.text, backgroundColor: colors.card }} />
        {invite ? <Button label={busy ? '…' : 'Միանալ'} disabled={busy} onPress={join} /> : null}
      </View>
      {digitsOnly && !invite && t.length > 0 ? <Text style={styles.muted}>Հրավերի կոդը 6 թիվ է</Text> : null}
      {showRows ? (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md }}>
          {rows.map((r, i) => (
            <Pressable key={`${r.kind}-${r.id}`} accessibilityRole="button" accessibilityLabel={`Գրել՝ ${r.name}`} disabled={busy} onPress={() => open(r)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
              <Text style={{ fontSize: 22 }}>{icon[r.kind]}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.strong}>{r.name}{r.subtitle ? <Text style={styles.muted}> · {r.subtitle}</Text> : null}</Text>
                {r.code ? <Text style={styles.muted}>{r.code}</Text> : null}
              </View>
              <Text style={{ fontSize: 18 }}>💬</Text>
            </Pressable>
          ))}
        </View>
      ) : !invite && !digitsOnly && t.length >= 2 && (search || /^[SWFP]-/i.test(t)) ? (
        <Text style={styles.muted}>Ոչինչ չգտնվեց։ Մարդուն կարելի է գտնել միայն իր ճշգրիտ կոդով (P-…)։</Text>
      ) : null}
      {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.danger, fontWeight: '600' }}>{msg.ok ? '' : '⚠ '}{msg.text}</Text> : null}
    </Card>
  );
}
