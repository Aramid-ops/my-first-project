// Փուլ 3 (SPEC §45, §125). նշաններ «✦ 👍 97% ✓ ❤», իմ դիրքը (✓/✦/🥇 + վստահություն + ցանկ), 👍/👎 պատվերից և վճարումից հետո
import { t } from '@/lib/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { Link } from 'expo-router';

import { StarMark } from '@/components/stars';
import { levelMark, levelName, pct, shieldItemLabel, useBadges, useScoreCard, type ScoreKind } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

const GREEN = '#228E5C';

/** ✓ կանաչ վահան (SPEC §40, տարբերակ Ա) */
function ShieldMark({ size = 16 }: { size?: number }) {
  return (
    <View
      accessibilityLabel={t("Ստուգված")}
      style={{ width: size, height: size * 1.12, backgroundColor: GREEN, borderTopLeftRadius: size * 0.2, borderTopRightRadius: size * 0.2, borderBottomLeftRadius: size * 0.5, borderBottomRightRadius: size * 0.5, borderWidth: 1.5, borderColor: '#FFFFFF', alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#FFFFFF', fontSize: size * 0.62, fontWeight: '400', lineHeight: size * 0.8 }}>✓</Text>
    </View>
  );
}

/** ❤ առողջ սնունդ (կարմիր սիրտ + կանաչ տերև) */
export function HeartMark({ size = 14 }: { size?: number }) {
  return (
    <Text accessibilityLabel={t("Առողջ սնունդ")} style={{ fontSize: size }}>
      ❤️<Text style={{ fontSize: size * 0.7 }}>🌿</Text>
    </Text>
  );
}

/** «✦ · 👍 97% ✓ ❤» (§125. ✓ ստուգված · ✦ ակտիվ · 🥇 Ոսկե) */
export function BadgeLine({ kind, id }: { kind: ScoreKind; id: string | undefined }) {
  const get = useBadges(kind, id ? [id] : []);
  const b = get(id);
  if (!b) return null;
  const p = pct(b);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      {b.level >= 2 ? <Text accessibilityLabel={levelName(b.level)} style={{ fontSize: 13, color: b.level >= 3 ? '#B8860B' : colors.primaryText, fontWeight: '400' }}>{levelMark(b.level)}</Text> : null}
      {p != null ? <Text style={[styles.muted, { fontSize: 13 }]}>👍 {p}%</Text> : null}
      {b.shield ? <ShieldMark size={14} /> : <Text style={[styles.muted, { fontSize: 12 }]}>{t('չստուգված')}</Text>}
      {b.heart ? <HeartMark size={13} /> : null}
      {id && b.stars ? <StarMark kind={kind} id={id} n={b.stars} /> : null}
    </View>
  );
}

/** §125, §187. «👤 Ես» էջերում՝ միայն մինչև «Ստուգված» դառնալը (ցանկը); հետո ամբողջը՝ ⭐ «Իմ դիրքը» պատուհանում */
export function ScoreCardView({ kind, id }: { kind: ScoreKind; id?: string }) {
  const [uid, setUid] = useState<string | undefined>(id);
  useEffect(() => {
    if (id || kind !== 'user') return;
    supabase.auth.getSession().then(({ data }) => setUid(data.session?.user.id));   // «user»՝ առանց id-ի → ես ինքս
  }, [kind, id]);
  const c = useScoreCard(kind, id ?? uid);
  if (!c || c.verified) return null;
  const done = c.items.filter((i) => i.done).length;
  const p = pct(c);
  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 20, fontWeight: '300', color: colors.text }}>{levelName(c.level)}</Text>
          <Text style={styles.muted}>
            {t('{n} միավոր', { n: c.points })}{p != null ? ` · 👍 ${p}% (${c.up + c.down})` : ''}
          </Text>
          {c.trust != null ? <Text style={styles.muted}>{t('🛡 Վստահություն՝ {n} / 100', { n: c.trust })}{c.gold_index ? t(' · 🥇 Ոսկե՝ {n}-ից', { n: c.gold_index }) : ''}</Text> : null}
          {c.brought ? <Text style={styles.muted}>{t('որից {n}՝ աշխատողների բերած (1 տարուց հետո մնում է ֆիրմային)', { n: c.brought })}</Text> : null}
        </View>
        {c.verified ? <ShieldMark size={30} /> : null}
      </View>
      {c.trust != null && c.gold_index ? (
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.muteBg, overflow: 'hidden' }}>
          <View style={{ width: `${Math.min(100, Math.round((100 * c.trust) / c.gold_index))}%`, height: 6, backgroundColor: c.gold ? '#D4A537' : GREEN }} />
        </View>
      ) : null}
      {c.items.length && !(c.verified && c.override) ? (
        <View style={{ gap: 6 }}>
          <Text style={styles.strong}>{c.verified ? t('✓ Դուք «Ստուգված» եք') : t('🔒 Դարձեք «Ստուգված»՝ պատվիրելու համար · {a} / {b}', { a: done, b: c.items.length })}</Text>
          {c.items.map((i) => (
            <Text key={i.item} style={[styles.body, { color: i.done ? GREEN : colors.text }]}>
              {i.done ? '✓' : '○'} {shieldItemLabel[i.item] ?? i.item}
            </Text>
          ))}
        </View>
      ) : null}
      <Link href="/rules" style={[styles.strong, { color: colors.primaryText }]}>{t('📜 Կանոնադրություն ›')}</Link>
    </Card>
  );
}

type Target = { kind: 'shop' | 'user'; subject: string; label: string; voted: boolean; up: boolean | null };

/** 👍/👎 առաքված պատվերից հետո. գնորդը՝ մենեջերին և վարորդին, մենեջերը՝ գնորդին. `pending`՝ միայն չգնահատվածները (§185) */
export function RateCard({ orderId, pending }: { orderId: string | undefined; pending?: boolean }) {
  const [list, setList] = useState<Target[]>([]);
  const [bad, setBad] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(() => {
    if (!orderId) return;
    supabase.rpc('order_rating_targets', { p_order: orderId }).then(({ data }) => setList((data ?? []) as Target[]));
  }, [orderId]);
  useEffect(load, [load]);
  const shown = pending ? list.filter((x) => !x.voted) : list;
  if (!shown.length) return null;
  const send = async (x: Target, up: boolean) => {
    const { error } = await supabase.rpc('rate', { p_order: orderId, p_kind: x.kind, p_subject: x.subject, p_up: up, p_reason: up ? null : reason });
    setMsg(error?.message ?? null);
    if (!error) { setBad(null); setReason(''); load(); }
  };
  return (
    <Card style={{ ...thin(), gap: 10 }}>
      <Text style={head()}>{t('Գնահատեք')}</Text>
      {shown.map((x) => (
        <View key={x.kind + x.subject} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.body, { flex: 1 }]}>{x.label}</Text>
            {x.voted ? (
              <Text style={styles.muted}>{x.up ? t('👍 Լավ') : t('👎 Վատ')}</Text>
            ) : (
              <>
                <Thumb icon="👎" label={t("Վատ")} active={bad === x.subject} onPress={() => { setBad(bad === x.subject ? null : x.subject); setMsg(null); }} />
                <Thumb icon="👍" label={t("Լավ")} onPress={() => send(x, true)} />
              </>
            )}
          </View>
          {bad === x.subject && !x.voted ? (
            <View style={{ gap: 8, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Պատճառ")} placeholder={t("Ի՞նչն էր վատ")} value={reason} onChangeText={setReason}
                style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }} />
              <Button kind="dark" label={t("👎 Ուղարկել")} disabled={!reason.trim()} onPress={() => send(x, false)} />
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


/** §125. 👍/👎 վճարման համար (գնորդը՝ գրանցողին, ֆիրման՝ գնորդին). voted՝ արդեն դրածը */
export function PayThumbs({ paymentId, voted, onDone }: { paymentId: string; voted?: boolean | null; onDone: () => void }) {
  const [bad, setBad] = useState(false);
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  if (voted != null) return <Text style={styles.muted}>{voted ? '👍' : '👎'}</Text>;
  const send = async (up: boolean) => {
    const { error } = await supabase.rpc('rate_payment', { p_payment: paymentId, p_up: up, p_reason: up ? null : reason });
    setMsg(error?.message ?? null);
    if (!error) onDone();
  };
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        <Thumb icon="👎" label={t("Վատ")} active={bad} onPress={() => setBad(!bad)} />
        <Thumb icon="👍" label={t("Լավ")} onPress={() => send(true)} />
      </View>
      {bad ? (
        <View style={{ gap: 6 }}>
          <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Պատճառ")} placeholder={t("Ի՞նչն էր վատ")} value={reason} onChangeText={setReason}
            style={{ minHeight: 40, minWidth: 140, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 8, backgroundColor: colors.card, color: colors.text }} />
          <Button kind="dark" label={t("👎 Ուղարկել")} disabled={!reason.trim()} onPress={() => send(false)} />
        </View>
      ) : null}
      {msg ? <Text style={{ color: colors.warnText, fontSize: 12 }}>{msg}</Text> : null}
    </View>
  );
}
