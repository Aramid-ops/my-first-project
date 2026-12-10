// Փուլ 3 (SPEC §45). նշաններ «Դիրք 4 · 👍 97% ✓ ❤», իմ քարտը (միավորներ + վահանի ցանկ), 👍/👎 պատվերից հետո
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { pct, shieldItemLabel, useBadges, type ScoreCard, type ScoreKind } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';

const GREEN = '#228E5C';

/** ✓ կանաչ վահան (SPEC §40, տարբերակ Ա) */
export function ShieldMark({ size = 16 }: { size?: number }) {
  return (
    <View
      accessibilityLabel="Ստուգված"
      style={{ width: size, height: size * 1.12, backgroundColor: GREEN, borderTopLeftRadius: size * 0.2, borderTopRightRadius: size * 0.2, borderBottomLeftRadius: size * 0.5, borderBottomRightRadius: size * 0.5, borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#FFFFFF', fontSize: size * 0.62, fontWeight: '900', lineHeight: size * 0.8 }}>✓</Text>
    </View>
  );
}

/** ❤ առողջ սնունդ (կարմիր սիրտ + կանաչ տերև) */
export function HeartMark({ size = 14 }: { size?: number }) {
  return (
    <Text accessibilityLabel="Առողջ սնունդ" style={{ fontSize: size }}>
      ❤️<Text style={{ fontSize: size * 0.7 }}>🌿</Text>
    </Text>
  );
}

/** §112. Իմ դիրքը՝ գլխավոր էջի օղակի կողքին. «🏅 Դիրք 3 · 👍 92% ›» (user-ի համար id-ն՝ մուտքից) */
export function useMyLevelText(kind: ScoreKind, id?: string) {
  const [text, setText] = useState<string | null>(null);
  useEffect(() => {
    let off = false;
    (async () => {
      const sid = id ?? (kind === 'user' ? (await supabase.auth.getSession()).data.session?.user.id : undefined);
      if (!sid) return;
      const { data } = await supabase.rpc('public_badges', { p_kind: kind, p_ids: [sid] });
      const b = ((data ?? []) as { level: number; up: number; down: number }[])[0];
      if (!off && b) {
        const p = pct(b);
        setText(`Դիրք ${b.level}${p != null ? ` · 👍 ${p}%` : ''} ›`);
      }
    })();
    return () => { off = true; };
  }, [kind, id]);
  return text;
}

/** «Դիրք 4 · 👍 97% ✓ ❤» */
export function BadgeLine({ kind, id }: { kind: ScoreKind; id: string | undefined }) {
  const get = useBadges(kind, id ? [id] : []);
  const b = get(id);
  if (!b) return null;
  const p = pct(b);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <Text style={[styles.muted, { fontSize: 13 }]}>
        Դիրք {b.level}
        {p != null ? ` · 👍 ${p}%` : ''}
      </Text>
      {b.shield ? <ShieldMark size={14} /> : null}
      {b.heart ? <HeartMark size={13} /> : null}
    </View>
  );
}

/** Իմ միավորները, դիրքը և «Ստացեք ✓ վահանը» ցանկը (👤 Ես էջերում) */
export function ScoreCardView({ kind, id }: { kind: ScoreKind; id?: string }) {
  const [c, setC] = useState<ScoreCard | null>(null);
  useEffect(() => {
    (async () => {
      // «user»՝ առանց id-ի → ես ինքս
      const sid = id ?? (kind === 'user' ? (await supabase.auth.getSession()).data.session?.user.id : undefined);
      if (!sid) return;
      const { data } = await supabase.rpc('score_card', { p_kind: kind, p_id: sid });
      setC((data as ScoreCard) ?? null);
    })();
  }, [kind, id]);
  if (!c) return null;
  const done = c.items.filter((i) => i.done).length;
  const p = pct(c);
  const from = c.next ? Math.max(0, c.next - c.points) : 0;
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.strong, { fontSize: 18 }]}>📈 Դիրք {c.level}</Text>
          <Text style={styles.muted}>
            {c.points} միավոր{c.next ? ` · մինչև դիրք ${c.level + 1}՝ ${from}` : ''}
            {p != null ? ` · 👍 ${p}% (${c.up + c.down})` : ''}
          </Text>
          {c.brought ? <Text style={styles.muted}>որից {c.brought}՝ աշխատողների բերած (1 տարուց հետո մնում է ֆիրմային)</Text> : null}
        </View>
        {c.shield ? <ShieldMark size={30} /> : null}
      </View>
      {c.next ? (
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.muteBg, overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, Math.round((100 * c.points) / c.next))}%`, height: 6, backgroundColor: GREEN }} />
        </View>
      ) : null}
      {c.items.length ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.strong}>{c.shield ? '✓ Դուք «Ստուգված» եք' : `Ստացեք «Ստուգված» նշանը · ${done} / ${c.items.length}`}</Text>
          {c.shield && c.override ? null : c.items.map((i) => (
            <Text key={i.item} style={[styles.body, { color: i.done ? GREEN : colors.text }]}>
              {i.done ? '✓' : '○'} {shieldItemLabel[i.item] ?? i.item}
            </Text>
          ))}
          {!c.shield ? <Text style={styles.muted}>Ամեն լրացված կետ՝ +50 միավոր</Text> : null}
        </View>
      ) : null}
    </Card>
  );
}

type Target = { kind: 'shop' | 'user'; subject: string; label: string; voted: boolean; up: boolean | null };

/** 👍/👎 առաքված պատվերից հետո. խանութը՝ մենեջերին և վարորդին, մենեջերը՝ խանութին */
export function RateCard({ orderId }: { orderId: string | undefined }) {
  const [list, setList] = useState<Target[]>([]);
  const [bad, setBad] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!orderId) return;
    supabase.rpc('order_rating_targets', { p_order: orderId }).then(({ data }) => setList((data ?? []) as Target[]));
  }, [orderId]);
  useEffect(load, [load]);
  if (!list.length) return null;
  const send = async (t: Target, up: boolean) => {
    const { error } = await supabase.rpc('rate', { p_order: orderId, p_kind: t.kind, p_subject: t.subject, p_up: up, p_reason: up ? null : reason });
    setMsg(error?.message ?? null);
    if (!error) { setBad(null); setReason(''); load(); }
  };
  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.strong}>Գնահատեք</Text>
      {list.map((t) => (
        <View key={t.kind + t.subject} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.body, { flex: 1 }]}>{t.label}</Text>
            {t.voted ? (
              <Text style={styles.muted}>{t.up ? '👍 Լավ' : '👎 Վատ'}</Text>
            ) : (
              <>
                <Thumb icon="👎" label="Վատ" active={bad === t.subject} onPress={() => { setBad(bad === t.subject ? null : t.subject); setMsg(null); }} />
                <Thumb icon="👍" label="Լավ" onPress={() => send(t, true)} />
              </>
            )}
          </View>
          {bad === t.subject && !t.voted ? (
            <View style={{ gap: 8, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Պատճառ" placeholder="Ի՞նչն էր վատ" value={reason} onChangeText={setReason}
                style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }} />
              <Button kind="dark" label="👎 Ուղարկել" disabled={!reason.trim()} onPress={() => send(t, false)} />
            </View>
          ) : null}
        </View>
      ))}
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
    </Card>
  );
}

function Thumb({ icon, label, active, onPress }: { icon: string; label: string; active?: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={6}
      style={{ minWidth: 48, minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: active ? colors.accent : colors.borderStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }}>
      <Text style={{ fontSize: 20 }}>{icon}</Text>
    </Pressable>
  );
}

