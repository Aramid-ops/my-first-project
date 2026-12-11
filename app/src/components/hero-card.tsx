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
/** Գույնը՝ ըստ պաշտոնի. խանութ՝ կանաչ, մատակարար՝ բորդո, պահեստ՝ կրեմ, հաշվապահ՝ տիֆանի, վարորդ՝ դեղին.
 * 👑 տնօրեններ (§125)՝ սև. մատակարարի՝ ոսկի, խանութների՝ կանաչ։ hi → bg → lo՝ գրադիենտ (§126, `glossy-mock.png`) */
export type HeroTone = 'shop' | 'firm' | 'warehouse' | 'account' | 'driver' | 'ceoFirm' | 'ceoShop';
type Tone = { bg: string; hi: string; lo: string; fg: string; accent?: string; edge?: string; ill: { name: Icon; color?: string; size?: number; dx?: number; dy?: number; op?: number }[]; light?: boolean };
const TONES: Record<HeroTone, Tone> = {
  shop: { bg: '#228E5C', hi: '#3DBE82', lo: '#0F5A39', fg: '#fff', ill: [{ name: 'cart-outline', op: 0.4 }] },
  firm: { bg: '#4F1C27', hi: '#8E3A4E', lo: '#2A0A12', fg: '#fff', ill: [{ name: 'grid', op: 0.16 }, { name: 'trending-up', color: '#FF8FA0', size: 116, dx: 14, dy: 6, op: 0.85 }] },
  warehouse: { bg: '#E2CEA8', hi: '#FFF3DC', lo: '#B79C6A', fg: '#3B2F1A', ill: [{ name: 'package-variant-closed', op: 0.3 }], light: true },
  account: { bg: '#0ABAB5', hi: '#3FE0D9', lo: '#07807C', fg: '#fff', ill: [{ name: 'file-document-outline', op: 0.35 }, { name: 'check-bold', size: 64, dx: 40, dy: 56, op: 0.9 }] },
  driver: { bg: '#F2B33D', hi: '#FFD982', lo: '#C27D0E', fg: '#3B2A08', ill: [{ name: 'truck-outline', op: 0.3 }], light: true },
  ceoFirm: { bg: '#121110', hi: '#3A3226', lo: '#000', fg: '#fff', accent: '#F3D98A', edge: '#C9A245', ill: [{ name: 'factory', color: '#E8C25A', op: 0.5 }] },
  ceoShop: { bg: '#0F1512', hi: '#1E3B2E', lo: '#000', fg: '#fff', accent: '#9BE7C0', edge: '#3DBE82',
    ill: [{ name: 'storefront-outline', color: '#3DBE82', size: 76, dx: 32, dy: 32, op: 0.6 }, { name: 'circle-outline', color: '#3DBE82', size: 32, dx: 0, dy: 0, op: 0.6 }, { name: 'circle-outline', color: '#3DBE82', size: 32, dx: 108, dy: 0, op: 0.6 }, { name: 'circle-outline', color: '#3DBE82', size: 32, dx: 0, dy: 108, op: 0.6 }, { name: 'circle-outline', color: '#3DBE82', size: 32, dx: 108, dy: 108, op: 0.6 }] },
};
const GOLD = '#D4A537';
const RED = '#B3261E';
const ORANGE = '#F28C28'; // նարնջագույն՝ պարտք / սպասող
export type HeroChip = { value: string | number; label: string; onPress?: () => void; warn?: boolean };

const months = ['հունվար', 'փետրվար', 'մարտ', 'ապրիլ', 'մայիս', 'հունիս', 'հուլիս', 'օգոստոս', 'սեպտեմբեր', 'հոկտեմբեր', 'նոյեմբեր', 'դեկտեմբեր'];
const short = (n: number) => (n >= 1e6 ? `${(Math.round(n / 1e5) / 10).toString().replace('.', ',')} մլն ֏` : n >= 1e4 ? `${Math.round(n / 1e3)} հզ ֏` : `${Math.round(n)} ֏`);
/** Երևանի օրը (UTC+4, առանց ամառային ժամի) */
const yerevanDay = (d = new Date()) => new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10);

export function MonthRing({ stats, moneyHidden: hide, onPress, countLabel, tone, title, chips = [], subject, goldLabel }: {
  stats: ReturnType<typeof useMonthStats>; moneyHidden?: boolean; onPress?: () => void; countLabel?: string;
  tone: HeroTone; title: string; chips?: HeroChip[];
  /** ում դիրքն է (խանութ, ֆիրմա, ես). fix՝ «Լրացնել» (👤 Ես) */
  subject: { kind: ScoreKind; id?: string; fix?: () => void };
  goldLabel?: string;
}) {
  const card = useScoreCard(subject.kind, subject.id);
  const t = TONES[tone];
  // 👑 տնօրենը՝ ստուգվելուց հետո միանգամից սև քարտ (առանց 1/2 դիրքերի)
  const ceo = tone === 'ceoFirm' || tone === 'ceoShop';
  const level = card?.level == null ? 2 : ceo && card.level > 0 ? Math.max(2, card.level) : card.level;
  const moneyHidden = hide || !!countLabel;
  const val = moneyHidden ? stats?.count ?? 0 : stats?.amount ?? 0;
  const prev = moneyHidden ? stats?.prevCount ?? 0 : stats?.prev ?? 0;
  const pctv = prev > 0 ? Math.round(((val - prev) / prev) * 100) : null;
  const fmt = (n: number) => (moneyHidden ? `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')}${countLabel === 'կմ' ? ' կմ' : ''}` : short(n));
  const pill = pctv == null ? 'նախորդ ամսվա տվյալ չկա' : `${pctv > 0 ? '↑' : pctv < 0 ? '↓' : '='} ${Math.abs(pctv)}% · նախորդ՝ ${fmt(prev)}`;
  // §126. փայլ միայն 2+ դիրքում (1-ը՝ թեթև, հարթ). գրադիենտը՝ RN-ի backgroundImage (առանց նոր գրադարանի)
  const glossy = level >= 2;
  const chipBg = t.light ? 'linear-gradient(180deg, rgba(255,255,255,0.7), rgba(255,255,255,0.35))' : 'linear-gradient(180deg, rgba(255,255,255,0.3), rgba(255,255,255,0.1))';
  const cardBg = ceo ? `radial-gradient(circle at 80% 0%, ${t.hi} 0%, transparent 55%), linear-gradient(150deg, ${t.bg} 0%, ${t.bg} 55%, ${t.lo} 100%)`
    : `linear-gradient(210deg, ${t.hi} 0%, ${t.bg} 48%, ${t.lo} 100%)`;   // լույսը՝ վերևի աջում
  const sheen = `radial-gradient(ellipse at 88% 0%, rgba(255,255,255,${ceo ? 0.1 : t.light ? 0.45 : 0.3}) 0%, rgba(255,255,255,0.04) 50%, transparent 70%), radial-gradient(circle at 50% 120%, rgba(0,0,0,${t.light ? 0.16 : 0.28}) 0%, transparent 60%)`;
  const head = `${ceo ? '👑 ' : ''}${title} · ${months[new Date().getMonth()]}`;
  const hl = t.accent ?? t.fg;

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
    <View style={{ flexDirection: 'row', gap: 7, marginTop: 10 }}>
      {chips.map((c) => (
        <Pressable key={c.label} accessibilityRole={c.onPress ? 'button' : undefined} accessibilityLabel={`${c.value} ${c.label}`} disabled={!c.onPress} onPress={c.onPress}
          style={({ pressed }) => ({ flex: 1, backgroundColor: t.light ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.18)', backgroundImage: chipBg,
            borderWidth: c.warn ? 2 : 1, borderColor: c.warn ? ORANGE : t.light ? 'rgba(59,42,8,0.15)' : 'rgba(255,255,255,0.35)', borderRadius: 13, borderCurve: 'continuous',
            paddingTop: 8, paddingBottom: 6, paddingHorizontal: 4, alignItems: 'center', opacity: pressed ? 0.75 : 1,
            boxShadow: c.warn ? '0 0 12px rgba(242,140,40,0.45)' : 'inset 0 1px 0 rgba(255,255,255,0.5), 0 4px 8px -4px rgba(0,0,0,0.3)' })}>
          {c.onPress ? <Text style={{ position: 'absolute', right: 6, top: 2, fontSize: 12, color: t.fg, opacity: 0.75 }}>›</Text> : null}
          <Text style={{ fontSize: 15, fontWeight: '800', color: t.fg }} numberOfLines={1} adjustsFontSizeToFit>{c.value}</Text>
          <Text style={{ fontSize: 11, color: t.fg, opacity: 0.9, textAlign: 'center' }} numberOfLines={1}>{c.label}</Text>
        </Pressable>
      ))}
    </View>
  ) : null;

  return (
    <View style={{ marginVertical: 8 }}>
      <Animated.View style={[{ borderRadius: 30, boxShadow: glossy ? '0 22px 34px -16px rgba(0,0,0,0.55), 0 4px 10px -4px rgba(0,0,0,0.25)' : '0 4px 12px rgba(0,0,0,0.12)' }, fly]}>
        <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${title}. ${stats ? fmt(val) : ''}. ${pill}`} disabled={!onPress} onPress={onPress}
          style={{ backgroundColor: t.bg, backgroundImage: glossy ? cardBg : undefined, borderRadius: 30, borderCurve: 'continuous', padding: 18, paddingBottom: 14, minHeight: ceo ? 236 : undefined, overflow: 'hidden', gap: 6,
            borderWidth: gold ? 3 : t.edge ? 1.5 : 1, borderColor: gold ? GOLD : t.edge ?? 'rgba(255,255,255,0.28)',
            boxShadow: glossy ? 'inset 0 1px 0 rgba(255,255,255,0.45), inset 0 -18px 30px -12px rgba(0,0,0,0.35)' : undefined }}>
          {glossy ? (
            <View pointerEvents="none" style={{ position: 'absolute', right: -14, bottom: 44, width: 140, height: 140, transform: [{ rotate: '-9deg' }] }}>
              {t.ill.map((x, i) => (
                <MaterialCommunityIcons key={i} name={x.name} size={x.size ?? 140} color={x.color ?? t.fg} style={{ position: 'absolute', left: x.dx ?? 0, top: x.dy ?? 0, opacity: x.op ?? 0.3 }} />
              ))}
            </View>
          ) : null}
          {/* §126. սահուն փայլ վերևում և խորություն ներքևում (առանց սուր եզրերի) */}
          {glossy ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundImage: sheen }} /> : null}
          {gold ? (
            <View style={{ alignSelf: 'center', backgroundColor: GOLD, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 }}>
              <Text style={{ color: '#3B2A08', fontSize: 12, fontWeight: '800' }}>🥇 {goldLabel ?? 'Ոսկե'}</Text>
            </View>
          ) : null}
          <Text style={{ textAlign: 'center', fontSize: 12, color: hl, opacity: 0.9, fontWeight: '600' }}>{head}{level === 1 ? '  ✓' : ''}</Text>
          {level === 1 ? (
            // 1 ✓. պարզ քարտ՝ կլոր օղակ
            <View style={{ alignSelf: 'center', width: 150, height: 150, borderRadius: 75, borderWidth: 10, borderColor: t.light ? 'rgba(59,42,8,0.25)' : 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center', marginVertical: 4 }}>
              <Text style={{ fontSize: 24, fontWeight: '800', color: t.fg, paddingHorizontal: 10 }} numberOfLines={1} adjustsFontSizeToFit>{stats ? fmt(val) : '…'}</Text>
            </View>
          ) : (
            <Text style={{ textAlign: 'center', fontSize: ceo ? 36 : 32, fontWeight: '900', color: hl, letterSpacing: -0.5, textShadowColor: 'rgba(0,0,0,0.25)', textShadowRadius: t.light ? 0 : 6, textShadowOffset: { width: 0, height: 2 } }}
              numberOfLines={1} adjustsFontSizeToFit>{stats ? fmt(val) : '…'}</Text>
          )}
          <View style={{ alignSelf: 'center', backgroundColor: t.light ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: t.light ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.28)', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: '800', color: t.fg }}>{pill}</Text>
          </View>
          {ceo ? <View style={{ flex: 1 }} /> : null}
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
