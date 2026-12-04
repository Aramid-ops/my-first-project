// SPEC §67. ↺ Վերջին 48 ժամի ֆինանսական գործարքները՝ չեղարկելու համար (միայն ղեկավարը, պատճառով)։
// Ոչինչ չի ջնջվում. չեղարկումը գրվում է մատյանում։
import { useEffect, useState } from 'react';
import { Text, TextInput, View } from 'react-native';

import { formatDayTime } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';

type Act = { kind: string; ref_id: string; at: string; what: string; who: string | null };

export function UndoPanel({ onDone }: { onDone: () => void }) {
  const [list, setList] = useState<Act[]>([]);
  const [tick, setTick] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [all, setAll] = useState(false);

  useEffect(() => {
    let live = true;
    supabase.rpc('undoable_actions').then(({ data }) => {
      if (live) setList((data ?? []) as Act[]);
    });
    return () => {
      live = false;
    };
  }, [tick]);

  if (!list.length && !msg) return null;
  const shown = all ? list : list.slice(0, 5);

  const undo = async (a: Act) => {
    setBusy(true);
    const { error } = await supabase.rpc('undo_action', { p_kind: a.kind, p_id: a.ref_id, p_reason: why.trim() });
    setBusy(false);
    setMsg(error ? error.message : '✓ Չեղարկված է և գրված մատյանում');
    if (error) return;
    setOpen(null);
    setWhy('');
    setTick((t) => t + 1);
    onDone();
  };

  return (
    <Card style={{ gap: 8 }}>
      <Text style={styles.strong}>↺ Վերջին 48 ժամի գործարքներ</Text>
      <Text style={styles.muted}>Սխալմամբ արվածը կարող եք չեղարկել 48 ժամում՝ պատճառով։ Հետո՝ ոչ։</Text>
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
      {shown.map((a) => {
        const key = `${a.kind}:${a.ref_id}`;
        return (
          <View key={key} style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text style={styles.body}>{a.what}</Text>
                <Text style={styles.muted}>{formatDayTime(a.at)}{a.who ? ` · ${a.who}` : ''}</Text>
              </View>
              {open !== key ? <Button kind="outline" label="↺ Չեղարկել" onPress={() => { setOpen(key); setWhy(''); setMsg(null); }} /> : null}
            </View>
            {open === key ? (
              <View style={{ gap: 6 }}>
                <TextInput
                  accessibilityLabel="Չեղարկման պատճառը"
                  placeholder="Պատճառը (պարտադիր)"
                  placeholderTextColor={colors.textMuted}
                  value={why}
                  onChangeText={setWhy}
                  maxLength={300}
                  style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text, fontSize: 15 }}
                />
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" label="Ոչ" onPress={() => setOpen(null)} style={{ flex: 1 }} />
                  <Button label={busy ? 'Չեղարկվում է…' : '↺ Այո, չեղարկել'} disabled={busy || why.trim().length < 3} onPress={() => undo(a)} style={{ flex: 1 }} />
                </View>
              </View>
            ) : null}
          </View>
        );
      })}
      {list.length > 5 && !all ? <Button kind="outline" label={`Բոլորը (${list.length})`} onPress={() => setAll(true)} /> : null}
    </Card>
  );
}
