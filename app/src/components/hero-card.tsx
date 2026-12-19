// SPEC §121, §125. Գլխավոր քարտը բոլոր դերերում՝ ըստ դիրքի.
// 0 🔒 չստուգված՝ կարմիր քարտ + ցանկ · 1 ✓՝ պարզ քարտ կլոր օղակով · 2 ✦՝ ամբողջական քարտ · 3 🥇՝ ոսկե եզրով։
// Չիպերը՝ կոճակներ (իրենց ցանկը), նարնջագույն եզր՝ պարտք/սպասող։ Դիրքը բարձրանալիս՝ թռչող/պտտվող անիմացիա, օրը մեկ՝ «✨ +N»։
import { t } from '@/lib/i18n';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import { LevelUpOverlay, type Slot } from '@/components/level-up';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';

import type { useMonthStats } from '@/components/d-home';
import { HeroArt } from '@/components/hero-art';
import { reasonLabel, shieldItemLabel, useScoreCard, type ScoreKind } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';

/** Գույնը՝ ըստ պաշտոնի. գնորդ՝ լոգոյի կանաչ, մատակարար՝ բորդո, պահեստ՝ կրեմ, հաշվապահ՝ փիրուզագույն, վարորդ՝ դեղին.
 * 👑 տնօրեններ (§125)՝ մատակարարի՝ բորդոյից սև (ոսկե), գնորդների՝ կանաչից սև։ hi → bg → lo՝ գրադիենտ, լույսը՝ վերևի աջում (§126, `cards-all.png`) */
export type HeroTone = 'shop' | 'firm' | 'warehouse' | 'account' | 'driver' | 'loader' | 'ceoFirm' | 'ceoShop';
type Tone = { bg: string; hi: string; lo: string; fg: string; accent?: string; edge?: string; light?: boolean };
const TONES: Record<HeroTone, Tone> = {
  shop: { bg: '#1A8456', hi: '#3DBA72', lo: '#0F5A39', fg: '#fff' },
  firm: { bg: '#4F1C27', hi: '#6E2A3A', lo: '#2E0E16', fg: '#fff' },
  warehouse: { bg: '#E2CEA8', hi: '#FFF3DC', lo: '#B79C6A', fg: '#3B2F1A', light: true },
  account: { bg: '#0AA9A4', hi: '#2FCFC9', lo: '#07807C', fg: '#fff' },
  driver: { bg: '#F2B33D', hi: '#FFD982', lo: '#C27D0E', fg: '#3B2A08', light: true },
  loader: { bg: '#5B6F86', hi: '#8AA0B8', lo: '#34465A', fg: '#fff' },
  ceoFirm: { bg: '#3A1220', hi: '#7A2E40', lo: '#0A0204', fg: '#fff', accent: '#F3D98A', edge: '#C9A245' },
  ceoShop: { bg: '#125C3A', hi: '#3DBA72', lo: '#020A06', fg: '#fff', accent: '#9BE7C0', edge: '#3DBE82' },
};
const GOLD = '#D4A537';
/** §209. օղակի և «Այսօր»-ի բարակ շրջանակը. գնորդ՝ կանաչ, մատակարարի կողմ՝ բորդո (երկու թեմայում նույնը) */
const frameOf = (tone: HeroTone) => (tone === 'shop' || tone === 'ceoShop' ? '#228E5C' : '#9B3A4E');
const ORANGE = '#F28C28'; // նարնջագույն՝ պարտք / սպասող
export type HeroChip = { value: string | number; label: string; onPress?: () => void; warn?: boolean };
/** §128. 1-ին դիրքի «Այսօր» տողերը (կետի գույն, թիվ, անուն) */
export type TodayRow = { color: string; value: number; label: string; onPress?: () => void };

const months = ['հունվար', 'փետրվար', 'մարտ', 'ապրիլ', 'մայիս', 'հունիս', 'հուլիս', 'օգոստոս', 'սեպտեմբեր', 'հոկտեմբեր', 'նոյեմբեր', 'դեկտեմբեր'];
const short = (n: number) => (n >= 1e6 ? `${(Math.round(n / 1e5) / 10).toString().replace('.', ',')} ${t('մլն')} ֏` : n >= 1e4 ? `${Math.round(n / 1e3)} ${t('հզ')} ֏` : `${Math.round(n)} ֏`);
/** Երևանի օրը (UTC+4, առանց ամառային ժամի) */
const yerevanDay = (d = new Date()) => new Date(d.getTime() + 4 * 3600e3).toISOString().slice(0, 10);

export function MonthRing({ stats, moneyHidden: hide, onPress, countLabel, tone, title, chips = [], subject, goldLabel, today, avg }: {
  stats: ReturnType<typeof useMonthStats>; moneyHidden?: boolean; onPress?: () => void; countLabel?: string;
  tone: HeroTone; title: string; chips?: HeroChip[];
  /** ում դիրքն է (գնորդ, ֆիրմա, ես). fix՝ «Լրացնել» (👤 Ես) */
  subject: { kind: ScoreKind; id?: string; fix?: () => void };
  goldLabel?: string;
  /** §128. տրված է՝ 1-ին դիրքը «օղակ + Այսօր» է, իսկ 2-րդ անցնելիս՝ մեծ անիմացիա */
  today?: TodayRow[];
  avg?: string;
}) {
  const card = useScoreCard(subject.kind, subject.id);
  const tn = TONES[tone];
  // 👑 տնօրենը՝ ստուգվելուց հետո միանգամից սև քարտ (առանց 1/2 դիրքերի)
  const ceo = tone === 'ceoFirm' || tone === 'ceoShop';
  // §209. գնորդի «չստուգված»-ը՝ սովորական օղակ (նույնականացման հրավերը՝ գլխավոր էջի ներքևում)
  // §216. դիրք չունեցողը (գնորդ՝ առանց ֆիրմայի, մատակարար՝ առանց աշխատանքի)՝ 1-ին քարտը
  const level = card?.level == null ? (subject.id ? 2 : 1) : ceo && card.level > 0 ? Math.max(2, card.level) : subject.kind === 'shop' ? Math.max(1, card.level) : card.level;
  const moneyHidden = hide || !!countLabel;
  const val = moneyHidden ? stats?.count ?? 0 : stats?.amount ?? 0;
  const prev = moneyHidden ? stats?.prevCount ?? 0 : stats?.prev ?? 0;
  const pctv = prev > 0 ? Math.round(((val - prev) / prev) * 100) : null;
  const fmt = (n: number) => (moneyHidden ? `${Math.round(n).toLocaleString('en-US').replace(/,/g, ' ')}${countLabel === t('կմ') ? t(' կմ') : ''}` : short(n));
  const pill = pctv == null ? t('նախորդ ամսվա տվյալ չկա') : `${pctv > 0 ? '↑' : pctv < 0 ? '↓' : '='} ${Math.abs(pctv)}% · ${t('նախորդ՝ {x}', { x: fmt(prev) })}`;
  // §126. փայլ միայն 2+ դիրքում (1-ը՝ թեթև, հարթ). գրադիենտը՝ RN-ի backgroundImage (առանց նոր գրադարանի)
  const glossy = level >= 2;
  const chipBg = tn.light ? 'linear-gradient(180deg, rgba(255,255,255,0.7), rgba(255,255,255,0.35))' : 'linear-gradient(180deg, rgba(255,255,255,0.3), rgba(255,255,255,0.1))';
  const cardBg = `linear-gradient(210deg, ${tn.hi} 0%, ${tn.bg} ${ceo ? 45 : 50}%, ${tn.lo} 100%)`;   // լույսը՝ վերևի աջում
  const sheen = `radial-gradient(ellipse at 92% 0%, rgba(255,255,255,0.2) 0%, rgba(255,255,255,0.03) 40%, transparent 60%), radial-gradient(circle at 50% 120%, rgba(0,0,0,${tn.light ? 0.16 : 0.28}) 0%, transparent 60%)`;
  const head = `${ceo ? '👑 ' : ''}${title} · ${t(months[new Date().getMonth()])}`;
  const hl = tn.accent ?? tn.fg;

  // §125, §164. դիրքը բարձրացավ → 🎉 թռչող/պտտվող քարտ (կարճ՝ ~1.5 վ, չի խանգարում)
  const key = subject.id ? `lvl:${subject.kind}:${subject.id}` : '';
  const prog = useSharedValue(1);
  const [cele, setCele] = useState<string | null>(null);
  const [big, setBig] = useState<Slot | null>(null);
  const box = useRef<React.ComponentRef<typeof View>>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const bigOn = !!today;
  useEffect(() => {
    if (!key || card?.level == null) return;
    const cur = card.level;
    AsyncStorage.getItem(key).then((v) => {
      AsyncStorage.setItem(key, String(cur));
      if (v == null || Number(v) >= cur) return;
      // §128. 1 → 2՝ մեծ անիմացիա (մթնում, պտույտ, հարված, լույսեր, ձայն)
      if (cur === 2 && bigOn) {
        setTimeout(() => box.current?.measureInWindow((x, y, w, h) => { if (w) setBig({ x, y, w, h }); }), 400);
        return;
      }
      setCele(cur === 1 ? t('🎉 Դուք ստուգված եք') : cur === 2 ? t('✦ Նոր քարտ · դիրք 2') : `🥇 ${goldLabel ?? t('Ոսկե')}`);
      prog.value = 0;
      prog.value = withTiming(1, { duration: 800, easing: Easing.out(Easing.back(1.6)) });
      timer.current = setTimeout(() => setCele(null), 1800);
    });
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [key, card?.level, goldLabel, prog, bigOn]);
  const fly = useAnimatedStyle(() => ({
    opacity: Math.min(1, prog.value * 1.5),
    transform: [{ perspective: 900 }, { translateY: (1 - prog.value) * -320 }, { rotateY: `${(1 - prog.value) * 180}deg` }, { rotateZ: `${(1 - prog.value) * -20}deg` }, { scale: 0.5 + 0.5 * prog.value }],
  }));

  // 0 🔒 չստուգված. միայն դիտել (կոճակները կողպված են նաև բազայում)
  // §219. քարտը դեռ բեռնվում է՝ դատարկ տեղ (առանց ակնթարթային կարմիր/մեծ քարտի)
  if (subject.id && card === undefined) return <View style={{ marginVertical: 8, height: 152 }} />;
  if (card && level === 0) {
    const left = card.items.filter((i) => !i.done);
    return (
      <Pressable accessibilityRole="button" accessibilityLabel={t("Անցնել նույնականացում")} onPress={subject.fix}
        style={{ backgroundColor: colors.primary, borderRadius: 28, padding: 18, gap: 8, marginVertical: 8, overflow: 'hidden' }}>
        <MaterialCommunityIcons name="shield-check-outline" size={130} color="#fff" style={{ position: 'absolute', right: -14, bottom: -14, opacity: 0.14 }} />
        <Text style={{ color: '#fff', fontSize: 20, fontWeight: '800' }}>{t('🪪 Եկեք նույնականացնենք ձեզ')}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.9)', fontSize: 14 }}>{t('Որպեսզի օգնենք ձեզ գտնել լավագույն գնորդներին, խնդրում ենք անցնել նույնականացում։')}</Text>
        <View style={{ gap: 4, marginTop: 4 }}>
          {card.items.map((i) => (
            <Text key={i.item} style={{ color: '#fff', fontSize: 14, opacity: i.done ? 0.7 : 1 }}>{i.done ? '✓' : '○'} {shieldItemLabel[i.item] ?? i.item}</Text>
          ))}
        </View>
        {subject.fix ? (
          <View style={{ alignSelf: 'flex-start', backgroundColor: '#fff', borderRadius: 14, paddingVertical: 10, paddingHorizontal: 16, marginTop: 6 }}>
            <Text style={{ color: colors.primary, fontWeight: '800' }}>{t('Անցնել նույնականացում')} {left.length ? `(${left.length})` : ''} →</Text>
          </View>
        ) : null}
      </Pressable>
    );
  }

  // §128. 1 ✓ (գնորդ, մատակարար, հաշվապահ)՝ կլոր օղակ + «Այսօր» (նույն բարձրությամբ)
  if (today && level === 1) {
    const N = 72;
    const R = 136;
    const lit = !!(stats && val);
    return (
      <View style={{ marginVertical: 8 }}>
        <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${title}. ${stats ? fmt(val) : ''}`} disabled={!onPress} onPress={onPress}
          style={{ flexDirection: 'row', gap: 12, alignItems: 'stretch', borderWidth: 1.5, borderColor: frameOf(tone), borderRadius: 26, borderCurve: 'continuous', padding: 8 }}>
          <View style={{ width: R, height: R }}>
            {Array.from({ length: N }, (_, i) => (
              <View key={i} style={{ position: 'absolute', left: R / 2 - 1.5, top: 0, width: 3, height: R, alignItems: 'center', transform: [{ rotate: `${(i * 360) / N}deg` }] }}>
                <View style={{ width: 3, height: 11, borderRadius: 1.5, backgroundColor: lit ? tn.bg : colors.border }} />
              </View>
            ))}
            <View style={{ position: 'absolute', top: 18, left: 18, right: 18, bottom: 18, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ fontSize: 20, fontWeight: '300', color: colors.text }} numberOfLines={1} adjustsFontSizeToFit>{stats ? fmt(val) : '…'}</Text>
              <Text style={{ fontSize: 12, color: colors.textMuted }}>{t('այս ամիս ✓')}</Text>
            </View>
          </View>
          <View style={{ flex: 1, height: R, backgroundColor: colors.card, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, borderColor: colors.border, paddingVertical: 10, paddingHorizontal: 14, justifyContent: 'center', gap: 3 }}>
            <Text style={{ fontSize: 12, fontWeight: '400', color: colors.textMuted, letterSpacing: 0.5 }}>{t('ԱՅՍՕՐ')}</Text>
            {today.map((r) => (
              <Pressable key={r.label} accessibilityRole={r.onPress ? 'button' : undefined} disabled={!r.onPress} onPress={r.onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: r.color }} />
                <Text style={{ fontSize: 16, fontWeight: '300', color: colors.text, minWidth: 20 }}>{r.value}</Text>
                <Text style={{ fontSize: 13, color: colors.text, flexShrink: 1 }} numberOfLines={1}>{r.label}</Text>
              </Pressable>
            ))}
            {avg ? <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }} numberOfLines={1}>{avg}</Text> : null}
          </View>
        </Pressable>
        {subject.id ? <DailyRecap kind={subject.kind} id={subject.id} /> : null}
      </View>
    );
  }

  const gold = level >= 3;
  const chipRow = chips.length ? (
    <View style={{ flexDirection: 'row', gap: 7, marginTop: 10 }}>
      {chips.map((c) => (
        <Pressable key={c.label} accessibilityRole={c.onPress ? 'button' : undefined} accessibilityLabel={`${c.value} ${c.label}`} disabled={!c.onPress} onPress={c.onPress}
          style={({ pressed }) => ({ flex: 1, backgroundColor: tn.light ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.18)', backgroundImage: chipBg,
            borderWidth: c.warn ? 2 : 1, borderColor: c.warn ? ORANGE : tn.light ? 'rgba(59,42,8,0.15)' : 'rgba(255,255,255,0.35)', borderRadius: 13, borderCurve: 'continuous',
            paddingTop: 8, paddingBottom: 6, paddingHorizontal: 4, alignItems: 'center', opacity: pressed ? 0.75 : 1,
            boxShadow: c.warn ? '0 0 12px rgba(242,140,40,0.45), inset 0 1.5px 0 rgba(255,255,255,0.45)' : 'inset 0 1.5px 0 rgba(255,255,255,0.6), inset 0 -2px 0 rgba(0,0,0,0.18), 0 6px 10px -4px rgba(0,0,0,0.4), 0 1px 2px rgba(0,0,0,0.25)' })}>
          {c.onPress ? <Text style={{ position: 'absolute', right: 6, top: 2, fontSize: 12, color: tn.fg, opacity: 0.75 }}>›</Text> : null}
          <Text style={{ fontSize: 15, fontWeight: '300', color: tn.fg }} numberOfLines={1} adjustsFontSizeToFit>{c.value}</Text>
          <Text style={{ fontSize: 11, color: tn.fg, opacity: 0.9, textAlign: 'center' }} numberOfLines={1}>{c.label}</Text>
        </Pressable>
      ))}
    </View>
  ) : null;

  const face = (
        <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${title}. ${stats ? fmt(val) : ''}. ${pill}`} disabled={!onPress} onPress={onPress}
          style={{ backgroundColor: tn.bg, backgroundImage: glossy ? cardBg : undefined, borderRadius: 30, borderCurve: 'continuous', padding: 18, paddingBottom: 14, minHeight: ceo ? 236 : undefined, overflow: 'hidden', gap: 6,
            borderWidth: gold ? 3 : tn.edge ? 1.5 : 1, borderColor: gold ? GOLD : tn.edge ?? 'rgba(255,255,255,0.28)',
            boxShadow: glossy ? `inset 0 2px 0 rgba(255,255,255,${ceo ? 0.35 : 0.55}), inset 0 -4px 0 rgba(0,0,0,${ceo ? 0.4 : 0.25}), inset 0 -24px 34px -14px rgba(0,0,0,${ceo ? 0.5 : 0.4})` : undefined }}>
          {/* §126. պատկեր՝ SVG. 👑 տնօրեններ՝ Հայաստանի քարտեզ */}
          {glossy ? <HeroArt kind={ceo ? 'map' : (tone as Exclude<HeroTone, 'ceoFirm' | 'ceoShop'>)} /> : null}
          {/* §126. սահուն փայլ վերևում և խորություն ներքևում (առանց սուր եզրերի) */}
          {glossy ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundImage: sheen }} /> : null}
          {gold ? (
            <View style={{ alignSelf: 'center', backgroundColor: GOLD, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 }}>
              <Text style={{ color: '#3B2A08', fontSize: 12, fontWeight: '800' }}>🥇 {goldLabel ?? t('Ոսկե')}</Text>
            </View>
          ) : null}
          <Text style={{ textAlign: 'center', fontSize: 12, color: hl, opacity: 0.95, fontWeight: '400', textShadowColor: 'rgba(0,0,0,0.3)', textShadowRadius: tn.light ? 0 : 3, textShadowOffset: { width: 0, height: 1 } }}>{head}{level === 1 ? '  ✓' : ''}</Text>
          {level === 1 ? (
            // 1 ✓. պարզ քարտ՝ կլոր օղակ
            <View style={{ alignSelf: 'center', width: 150, height: 150, borderRadius: 75, borderWidth: 10, borderColor: tn.light ? 'rgba(59,42,8,0.25)' : 'rgba(255,255,255,0.35)', alignItems: 'center', justifyContent: 'center', marginVertical: 4 }}>
              <Text style={{ fontSize: 24, fontWeight: '300', color: tn.fg, paddingHorizontal: 10 }} numberOfLines={1} adjustsFontSizeToFit>{stats ? fmt(val) : '…'}</Text>
            </View>
          ) : (
            <Text style={{ textAlign: 'center', fontSize: ceo ? 36 : 32, fontWeight: '300', color: hl, letterSpacing: -0.5, textShadowColor: 'rgba(0,0,0,0.3)', textShadowRadius: tn.light ? 0 : 8, textShadowOffset: { width: 0, height: 2 } }}
              numberOfLines={1} adjustsFontSizeToFit>{stats ? fmt(val) : '…'}</Text>
          )}
          <View style={{ alignSelf: 'center', backgroundColor: tn.light ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.18)', borderWidth: 1, borderColor: tn.light ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.28)', borderRadius: 999, paddingVertical: 4, paddingHorizontal: 12 }}>
            <Text style={{ fontSize: 13, fontWeight: '400', color: tn.fg }}>{pill}</Text>
          </View>
          {ceo ? <View style={{ flex: 1 }} /> : null}
          {chipRow}
        </Pressable>
  );
  return (
    <View ref={box} collapsable={false} style={{ marginVertical: 8, opacity: big ? 0 : 1 }}>
      <Animated.View style={[{ borderRadius: 30, boxShadow: glossy ? '0 28px 40px -18px rgba(0,0,0,0.6), 0 10px 16px -8px rgba(0,0,0,0.35), 0 2px 3px rgba(0,0,0,0.2)' : '0 4px 12px rgba(0,0,0,0.12)' }, fly]}>
        {face}
      </Animated.View>
      {cele ? (
        <View pointerEvents="none" style={{ position: 'absolute', top: -10, alignSelf: 'center', backgroundColor: colors.primary, borderRadius: 999, paddingHorizontal: 16, paddingVertical: 8, borderWidth: 2, borderColor: '#fff' }}>
          <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>{cele}</Text>
        </View>
      ) : null}
      {subject.id ? <DailyRecap kind={subject.kind} id={subject.id} /> : null}
      {big ? <LevelUpOverlay slot={big} label={t("✦ 2-րդ դիրք · Ձեր քարտը թարմացավ")} onDone={() => setBig(null)}>{face}</LevelUpOverlay> : null}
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
  // թիվը՝ աճում է 0-ից, 2 վ հետո (կամ սեղմելիս)՝ փակվում
  useEffect(() => {
    if (!r) return;
    const t0 = Date.now();
    const iv = setInterval(() => {
      const p = Math.min(1, (Date.now() - t0) / 700);
      setN(Math.round(r.total * p));
      if (p >= 1) clearInterval(iv);
    }, 40);
    const close = setTimeout(() => setR(null), 2000);
    return () => { clearInterval(iv); clearTimeout(close); };
  }, [r]);
  if (!r) return null;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={() => setR(null)}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("Փակել")} onPress={() => setR(null)}
        style={{ flex: 1, backgroundColor: 'rgba(20,8,12,0.88)', alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10 }}>
        {Array.from({ length: 10 }, (_, i) => <Star key={i} i={i} />)}
        <Text style={{ fontSize: 22, color: '#fff', fontWeight: '700' }}>{t('✨ Երեկվա արդյունքը')}</Text>
        <Text style={{ fontSize: 72, color: GOLD, fontWeight: '900' }}>+{n}</Text>
        <Text style={{ color: 'rgba(255,255,255,0.8)', fontSize: 15 }}>{t('միավոր · ընդամենը՝ {n}', { n: r.points })}</Text>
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
  useEffect(() => { y.value = withDelay(i * 60, withTiming(1, { duration: 900, easing: Easing.in(Easing.quad) })); }, [i, y]);
  const st = useAnimatedStyle(() => ({ opacity: 1 - y.value * 0.6, transform: [{ translateY: -260 + y.value * 260 }, { scale: 1 - y.value * 0.5 }] }));
  return (
    <Animated.Text pointerEvents="none" style={[{ position: 'absolute', top: '42%', left: `${8 + ((i * 37) % 84)}%`, fontSize: 22 + (i % 3) * 6 }, st]}>
      ⭐
    </Animated.Text>
  );
}
