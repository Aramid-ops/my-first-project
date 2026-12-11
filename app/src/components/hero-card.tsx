// SPEC §121, §125. Գլխավոր քարտը բոլոր դերերում՝ ըստ դիրքի.
// 0 🔒 չստուգված՝ կարմիր քարտ + ցանկ · 1 ✓՝ պարզ քարտ կլոր օղակով · 2 ✦՝ ամբողջական քարտ · 3 🥇՝ ոսկե եզրով։
// Չիպերը՝ կոճակներ (իրենց ցանկը), նարնջագույն եզր՝ պարտք/սպասող։ Դիրքը բարձրանալիս՝ թռչող/պտտվող անիմացիա, օրը մեկ՝ «✨ +N»։
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import type { useMonthStats } from '@/components/d-home';
import { reasonLabel, shieldItemLabel, useScoreCard, type ScoreKind } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';

type Icon = ComponentProps<typeof MaterialCommunityIcons>['name'];
/** Գույնը՝ ըստ պաշտոնի. խանութ՝ կանաչ, մատակարար՝ բորդո, պահեստ՝ կրեմ, հաշվապահ՝ տիֆանի, վարորդ՝ դեղին, 👑 բիզնես՝ մուգ զմրուխտ */
export type HeroTone = 'shop' | 'firm' | 'warehouse' | 'account' | 'driver' | 'business';
const TONES: Record<HeroTone, { bg: string; fg: string; ill: Icon; light?: boolean }> = {
  shop: { bg: '#228E5C', fg: '#fff', ill: 'cart-outline' },
  firm: { bg: '#4F1C27', fg: '#fff', ill: 'chart-line' },
  warehouse: { bg: '#E2CEA8', fg: '#3B2F1A', ill: 'package-variant-closed', light: true },
  account: { bg: '#0AA9A4', fg: '#fff', ill: 'file-document-check-outline' },
  driver: { bg: '#F2B33D', fg: '#3B2A08', ill: 'truck-outline', light: true },
  business: { bg: '#0E6B4F', fg: '#fff', ill: 'storefront-outline' },
};
const GOLD = '#D4A537';
const RED = '#B3261E';
const ORANGE = '#F28C28'; // նարնջագույն՝ պարտք / սպասող
export type HeroChip = { value: string | number; label: string; onPress?: () => void; warn?: boolean };

const months = ['հունվար', 'փետրվար', 'մարտ', 'ապրիլ', 'մայիս', 'հունիս', 'հուլիս', 'օգոստոս', 'սեպտեմբեր', 'հոկտեմբեր', 'նոյեմբեր', 'դեկտեմբեր'];
const short = (n: number) => (n >= 1e6 ? `${(Math.round(n / 1e5) / 10).toString().replace('.', ',')} մլն ֏` : n >= 1e4 ? `${Math.round(n / 1e3)} հզ ֏` : `${Math.round(n)} ֏`);
/** Երևանի օրը (UTC+4, առանց ամառային ժամի) */
const yerevanDay = (d = new Date()) => new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10);

export function MonthRing({ stats, moneyHidden: hide, onPress, countLabel, tone, title, chips = [], subject, crown, goldLabel }: {
  stats: ReturnType<typeof useMonthStats>; moneyHidden?: boolean; onPress?: () => void; countLabel?: string;
  tone: HeroTone; title: string; chips?: HeroChip[];
  /** ում դիրքն է (խանութ, ֆիրմա, ես). fix՝ «Լրացնել» (👤 Ես) */
  subject: { kind: ScoreKind; id?: string; fix?: () => void };
  /** 👑 տնօրեն */
  crown?: boolean;
  goldLabel?: string;
}) {
  const card = useScoreCard(subject.kind, subject.id);
  const level = card?.level ?? 2;
  const t = TONES[tone];
  const moneyHidden = hide || !!countLabel;
  const val = moneyHidden ? stats?.count ?? 0 : stats?.amount ?? 0;
  const prev = moneyHidden ? stats?.prevCount ?? 0 : stats?.prev ?? 0;
  const pctv = prev > 0 ? Math.round(((val - prev) / prev) * 100) : null;
  const fmt = (n: number) => (moneyHidden ? `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')}${countLabel === 'կմ' ? ' կմ' : ''}` : short(n));
  const pill = pctv == null ? 'նախորդ ամսվա տվյալ չկա' : `${pctv > 0 ? '↑' : pctv < 0 ? '↓' : '='} ${Math.abs(pctv)}% · նախորդ՝ ${fmt(prev)}`;
  const glass = t.light ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.16)';
  const head = `${crown ? '👑 ' : ''}${title} · ${months[new Date().getMonth()]}`;

  // §125. դիրքը բարձրացավ → 🎉 թռչող/պտտվող քարտ (3–4 վ)
  const key = subject.id ? `lvl:${subject.kind}:${subject.id}` : '';
  const prog = useSharedValue(1);
  const [cele, setCele] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!key || card?.level == null) return;
    const cur = card.level;
    AsyncStorage.getItem(key).then((v) => {
      AsyncStorage.setItem(key, String(cur));
      if (v == null || Number(v) >= cur) return;
      setCele(cur === 1 ? '🎉 Դուք ստուգված եք' : cur === 2 ? '✦ Նոր քարտ · դիրք 2' : `🥇 ${goldLabel ?? 'Ոսկե'}`);
      prog.value = 0;
      prog.value = withTiming(1, { duration: 1500, easing: Easing.out(Easing.back(1.6)) });
      timer.current = setTimeout(() => setCele(null), 3800);
    });
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [key, card?.level, goldLabel, prog]);
  const fly = useAnimatedStyle(() => ({
    opacity: Math.min(1, prog.value * 1.5),
    transform: [{ perspective: 900 }, { translateY: (1 - prog.value) * -320 }, { rotateY: `${(1 - prog.value) * 180}deg` }, { rotateZ: `${(1 - prog.value) * -20}deg` }, { scale: 0.5 + 0.5 * prog.value }],
  }));

  // 0 🔒 չստուգված. միայն դիտել (կոճակները կողպված են նաև բազայում)
  if (card && level === 0) {
    const left = card.items.filter((i) => !i.done);
    return (
      <Pressable accessibilityRole="button" accessibilityLabel="Դուք դեռ ստուգված չեք. լրացնել" onPress={subject.fix}
        style={{ backgroundColor: RED, borderRadius: 28, padding: 18, gap: 8, marginVertical: 8, overflow: 'hidden' }}>
        <MaterialCommunityIcons name="shield-lock-outline" size={130} color="#fff" style={{ position: 'absolute', right: -14, bottom: -14, opacity: 0.14 }} />
        <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>🔒 Դուք դեռ ստուգված չեք</Text>
        <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 14 }}>Կարող եք միայն դիտել։ Լրացրեք կետերը՝ պատվիրելու և առաջարկելու համար։</Text>
        <View style={{ gap: 4, marginTop: 4 }}>
          {card.items.map((i) => (
            <Text key={i.item} style={{ color: '#fff', fontSize: 14, opacity: i.done ? 0.7 : 1 }}>{i.done ? '✓' : '○'} {shieldItemLabel[i.item] ?? i.item}</Text>
          ))}
        </View>
        {subject.fix ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16, marginTop: 6 }}>
            <Text style={{ color: RED, fontWeight: '800' }}>Լրացնել {left.length ? `(${left.length})` : ''} →</Text>
          </View>
        ) : null}
      </Pressable>
    );
  }

  const gold = level >= 3;
  const chipRow = chips.length ? (
    <View style={{ flexDirection: 'row', gap: 6, marginTop: 10 }}>
      {chips.map((c) => (
        <Pressable key={c.label} accessibilityRole={c.onPress ? 'button' : undefined} accessibilityLabel={`${c.value} ${c.label}`} disabled={!c.onPress} onPress={c.onPress}
          style={({ pressed }) => ({ flex: 1, backgroundColor: glass, borderWidth: c.warn ? 2 : 1, borderColor: c.warn ? ORANGE : t.light ? 'rgba(59,42,8,0.12)' : 'rgba(255,255,255,0.22)', borderRadius: 12, paddingVertical: 6, paddingHorizontal: 4, alignItems: 'center', opacity: pressed ? 0.75 : 1 })}>
          <Text style={{ fontSize: 14, fontWeight: '800', color: t.fg }} numberOfLines={1} adjustsFontSizeToFit>{c.value}{c.onPress ? ' ›' : ''}</Text>
          <Text style={{ fontSize: 10, color: t.fg, opacity: 0.9, textAlign: 'center' }} numberOfLines={1}>{c.label}</Text>
        </Pressable>
      ))}
    </View>
  ) : null;

  return (
    <View style={{ marginVertical: 8 }}>
      <Animated.View style={fly}>
        <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${title}. ${stats ? fmt(val) : ''}. ${pill}`} disabled={!onPress} onPress={onPress}
          style={{ backgroundColor: t.bg, borderRadius: 28, padding: 18, paddingBottom: 14, overflow: 'hidden', gap: 6, borderWidth: gold ? 3 : 0, borderColor: GOLD,
            shadowColor: '#000', shadowOpacity: level >= 2 ? 0.25 : 0.1, shadowRadius: 16, shadowOffset: { width: 0, height: 10 }, elevation: level >= 2 ? 6 : 2 }}>
          {level >= 2 ? (
            <>
              {/* «լույս» և խորություն՝ առանց նոր գրադարանի */}
              <View pointerEvents="none" style={{ position: 'absolute', right: -70, top: -90, width: 240, height: 240, borderRadius: 120, backgroundColor: 'rgba(255,255,255,0.16)' }} />
              <View pointerEvents="none" style={{ position: 'absolute', left: -80, bottom: -120, width: 260, height: 260, borderRadius: 130, backgroundColor: 'rgba(0,0,0,0.14)' }} />
              <MaterialCommunityIcons pointerEvents="none" name={crown ? 'crown-outline' : t.ill} size={120} color={t.fg}
                style={{ position: 'absolute', right: -8, bottom: 44, opacity: 0.2, transform: [{ rotate: '-10deg' }] }} />
            </>
          ) : null}
          {gold ? (
            <View style={{ alignSelf: 'center', backgroundColor: GOLD, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 }}>
              <Text style={{ color: '#3B2A08', fontSize: 12, fontWeight: '800' }}>🥇 {goldLabel ?? 'Ոսկե'}</Text>
            </View>
          ) : null}
          <Text style={{ textAlign: 'center', fontSize: 12, color: t.fg, opacity: 0.85 }}>{head}{level === 1 ? '  ✓' : ''}</Text>
          {level === 1 ? (
            // 1 ✓. պարզ քարտ՝ կլոր օղակ
            <View style={{ alignSelf: 'center', width: 150, height: 150, borderRadius: 75, borderWidth: 10, borderColor: t.light ? 'rgba(59,42,8,0.25)' : 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center', marginVertical: 4 }}>
              <Text style={{ fontSize: 24, fontWeight: '800', color: t.fg, paddingHorizontal: 10 }} numberOfLines={1} adjustsFontSizeToFit>{stats ? fmt(val) : '…'}</Text>
            </View>
          ) : (
            <Text style={{ textAlign: 'center', fontSize: 32, fontWeight: '800', color: t.fg, letterSpacing: -0.5 }} numberOfLines={1} adjustsFontSizeToFit>{stats ? fmt(val) : '…'}</Text>
          )}
          <View style={{ alignSelf: 'center', backgroundColor: t.light ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.22)', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: t.fg }}>{pill}</Text>
          </View>
          {chipRow}
        </Pressable>
      </Animated.View>
      {cele ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: -10, alignSelf: 'center', backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 2, borderColor: '#fff' }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{cele}</Text>
        </View>
      ) : null}
      {subject.id ? <DailyRecap kind={subject.kind} id={subject.id} /> : null}
    </View>
  );
}

type Recap = { total: number; items: { reason: string; n: number; delta: number }[]; points: number; level: number };

/** §125. ✨ Օրը մեկ (Երևանի կեսգիշերից հետո առաջին բացելիս)՝ ամբողջ էկրանով «+N», ~4 վ, սեղմելիս՝ փակվում է */
function DailyRecap({ kind, id }: { kind: ScoreKind; id: string }) {
  const [r, setR] = useState<Recap | null>(null);
  const [n, setN] = useState(0);
  useEffect(() => {
    const k = `recap:${kind}:${id}`;
    let live = true;
    AsyncStorage.getItem(k).then(async (v) => {
      const now = new Date();
      if (v && yerevanDay(new Date(v)) === yerevanDay(now)) return;
      const since = v ?? new Date(now.getTime() - 86400e3).toISOString();
      const { data, error } = await supabase.rpc('score_recap', { p_kind: kind, p_id: id, p_since: since });
      if (error || !data) return;   // ցանցի սխալ՝ կփորձի հաջորդ բացելիս
      await AsyncStorage.setItem(k, now.toISOString());
      if (live && (data as Recap).total > 0) setR(data as Recap);
    });
    return () => { live = false; };
  }, [kind, id]);
  // թիվը՝ աճում է 0-ից, 4 վ հետո՝ փակվում
  useEffect(() => {
    if (!r) return;
    const t0 = Date.now();
    const iv = setInterval(() => {
      const p = Math.min(1, (Date.now() - t0) / 1400);
      setN(Math.round(r.total * p));
      if (p >= 1) clearInterval(iv);
    }, 40);
    const close = setTimeout(() => setR(null), 4200);
    return () => { clearInterval(iv); clearTimeout(close); };
  }, [r]);
  if (!r) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => setR(null)}>
      <Pressable accessibilityRole="button" accessibilityLabel="Փակել" onPress={() => setR(null)}
        style={{ flex: 1, backgroundColor: 'rgba(20,8,12,0.88)', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 }}>
        {Array.from({ length: 10 }, (_, i) => <Star key={i} i={i} />)}
        <Text style={{ fontSize: 22, color: '#fff', fontWeight: '700' }}>✨ Երեկվա արդյունքը</Text>
        <Text style={{ fontSize: 72, color: GOLD, fontWeight: '900' }}>+{n}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 15 }}>միավոր · ընդամենը՝ {r.points}</Text>
        <View style={{ gap: 4, marginTop: 8 }}>
          {r.items.slice(0, 5).map((x) => (
            <Text key={x.reason} style={{ color: '#fff', fontSize: 15, textAlign: 'center' }}>
              {reasonLabel[x.reason] ?? x.reason} ×{x.n} · {x.delta > 0 ? '+' : ''}{x.delta}
            </Text>
          ))}
        </View>
      </Pressable>
    </Modal>
  );
}

/** ընկնող աստղ (Reanimated) */
function Star({ i }: { i: number }) {
  const y = useSharedValue(0);
  useEffect(() => { y.value = withDelay(i * 120, withTiming(1, { duration: 1600, easing: Easing.in(Easing.quad) })); }, [i, y]);
  const st = useAnimatedStyle(() => ({ opacity: 1 - y.value * 0.6, transform: [{ translateY: -260 + y.value * 260 }, { scale: 1 - y.value * 0.5 }] }));
  return (
    <Animated.Text pointerEvents="none" style={[{ position: 'absolute', top: '42%', left: `${8 + ((i * 37) % 84)}%`, fontSize: 22 + (i % 3) * 6 }, st]}>
      ⭐
    </Animated.Text>
  );
}
