// SPEC §142. ⭐ Աստղեր. մնում են միշտ, երևում են անվան կողքին (ցանկեր, ⭐ Վստահելի գործընկերներ) և գլխավոր էջի վերևում։
// Սեղմելիս՝ ցանկը (ամիս, տիտղոս, ձայներ)։ Գլխավոր էջում՝ կողքից բացվող պատուհան. դիրք, վստահություն, տեղը վստահելիների մեջ, աստղերը։
import { t } from '@/lib/i18n';
import { Link, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';

import { GOLD, useMyRewards } from '@/components/reward';
import { levelName, pct, shieldItemLabel, useScoreCard, type ScoreKind } from '@/lib/scores';
import { monthName, useStarSubject, type StarItem, type Top, type TopMe } from '@/lib/stars';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';
import { head } from '@/components/thin';

const INK = '#2B1D00';
const fmt = (n: number) => n.toLocaleString('ru-RU').replace(/,/g, ' ');

// §184. «Իմ դիրքը»՝ նուրբ գծեր (բորդո, կանաչ, ոսկե)
const RING = 2 * Math.PI * 44;
/** ընթացիկ ամիսը (տեղական ժամով)՝ նկարելիս, որ լեզուն ու ամիսը թարմ լինեն */
const monthNow = () => { const d = new Date(); return monthName(`${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-01`).split(' ')[0].toLowerCase(); };
const STEPS = ['Ստուգված հաշիվ', 'Առաջին գործը համակարգում', 'Վստահության ինդեքս ≥ 90'];
const ICON = {
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9Z',
  cup: 'M7 4h10v5a5 5 0 0 1-10 0Z M7 6H4c0 3 1.5 4.5 3.5 4.5M17 6h3c0 3-1.5 4.5-3.5 4.5M12 14v4M8.5 21h7',
  spark: 'M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5Z',
};
const Line = ({ d, color, size = 24 }: { d: string; color: string; size?: number }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.2} strokeLinecap="round" strokeLinejoin="round"><Path d={d} /></Svg>
);
// §211. դեռ տեղ չկա՝ բացատրություն (ոչ «—»)
const Place = ({ n }: { n?: number | null }) => n ? (
  <Text style={{ fontSize: 30, fontWeight: '300', color: colors.text }}>
    {n}<Text style={{ fontSize: 14, color: colors.textMuted }}>{n === 1 ? t('-ին') : t('-րդ')}</Text>
  </Text>
) : <Text style={{ fontSize: 13, color: colors.textMuted }}>{t('առաջին պատվերներից հետո')}</Text>;

/** Ոսկե «⭐×N» նշան */
function StarChip({ n, size = 13, dim }: { n: number; size?: number; dim?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: dim ? colors.muteBg : GOLD, borderRadius: 999, paddingHorizontal: size * 0.6, paddingVertical: 2 }}>
      <Text style={{ fontSize: size, fontWeight: '400', color: dim ? colors.textMuted : INK }}>{n > 1 ? `⭐×${n}` : '⭐'}</Text>
    </View>
  );
}

/** Աստղերի ցանկը (ամեն մեկը՝ ամիս, ինչ, ինչպես) */
function StarRows({ items, kind }: { items: StarItem[]; kind?: ScoreKind }) {
  if (!items.length) return <Text style={styles.muted}>{kind === 'shop'
    ? t('Աստղեր դեռ չկան։ Աստղը տրվում է ամսվա լավագույն գնորդներին՝ ադմինի որոշմամբ (ակտիվ պատվերներ, ժամանակին վճարումներ)։')
    : t('Աստղեր դեռ չկան։ Աստղը տրվում է ամսվա լավագույններին՝ գնորդների քվեարկությամբ կամ ադմինի որոշմամբ։')}</Text>;
  return (
    <>
      {items.map((s, i) => (
        <View key={`${s.at}${i}`} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
          <Text style={{ fontSize: 24 }}>🏆</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.strong}>{s.badge}</Text>
            <Text style={styles.muted}>
              {monthName(s.month ?? s.at)} · {s.source === 'vote' ? t('🗳 {a} ձայն', { a: s.votes }) : s.source === 'nomination' ? t('⭐ առաջադրում') : t('🛡 ադմին')}
            </Text>
            {s.message ? <Text style={[styles.muted, { fontStyle: 'italic' }]}>«{s.message}»</Text> : null}
          </View>
        </View>
      ))}
    </>
  );
}

async function loadStars(kind: ScoreKind, id: string) {
  const { data } = await supabase.rpc('star_list', { p_kind: kind, p_id: id });
  return (data ?? []) as StarItem[];
}

/** Ցանկերում՝ անվան կողքին. սեղմելիս՝ աստղերի ցանկը */
export function StarMark({ kind, id, n, name }: { kind: ScoreKind; id: string; n: number; name?: string }) {
  const [items, setItems] = useState<StarItem[] | null>(null);
  if (!n) return null;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t('{n} աստղ', { n })} hitSlop={8} onPress={() => loadStars(kind, id).then(setItems)}>
        <StarChip n={n} size={11} />
      </Pressable>
      <Modal transparent animationType="fade" visible={!!items} onRequestClose={() => setItems(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }} onPress={() => setItems(null)}>
          <Pressable style={{ backgroundColor: colors.card, borderRadius: radius.xl, padding: 18, gap: 6, maxHeight: '80%' }}>
            <Text style={[styles.strong, { fontSize: 18 }]}>⭐ {name ?? t('Աստղեր')} ({n})</Text>
            <ScrollView><StarRows items={items ?? []} /></ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

/** Գլխավոր էջի վերևում (ողջույնի և կոճակների միջև). սեղմելիս՝ կողքից պատուհան */
export function StarButton() {
  const who = useStarSubject();
  const [items, setItems] = useState<StarItem[] | null>(null);
  const [open, setOpen] = useState(false);
  const key = who ? `${who.kind}:${who.id}` : '';
  useEffect(() => {
    if (!who) return;
    let live = true;
    loadStars(who.kind, who.id).then((x) => { if (live) setItems(x); });
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!who || !items) return null;
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Իմ աստղերը՝ {a}', { a: items.length })} onPress={() => setOpen(true)} hitSlop={6}
        style={{ height: 52, minWidth: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
          backgroundColor: items.length ? 'rgba(212,165,55,0.16)' : colors.card, borderWidth: 1.5, borderColor: items.length ? GOLD : colors.border }}>
        <Text style={{ fontSize: 20, opacity: items.length ? 1 : 0.35 }}>⭐</Text>
        {items.length ? <Text style={{ fontSize: 12, fontWeight: '400', color: colors.text, lineHeight: 14 }}>{items.length > 1 ? `×${items.length}` : ''}</Text> : null}
      </Pressable>
      {open ? <StarPanel kind={who.kind} id={who.id} tab={who.tab} items={items} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

function StarPanel({ kind, id, tab, items, onClose }: { kind: ScoreKind; id: string; tab: string; items: StarItem[]; onClose: () => void }) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const w = Math.min(380, width * 0.88);
  const card = useScoreCard(kind, id);
  const { mine } = useMyRewards();
  const [top, setTop] = useState<Top | null>(null);
  const [showItems, setShowItems] = useState(false);
  const [best, setBest] = useState<TopMe | null>(null);
  const [x] = useState(() => new Animated.Value(w));
  const close = () => Animated.timing(x, { toValue: w, duration: 180, useNativeDriver: true }).start(onClose);
  const [pan] = useState(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dx > 12 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: (_, g) => x.setValue(Math.max(0, g.dx)),
    onPanResponderRelease: (_, g) => (g.dx > 70 ? Animated.timing(x, { toValue: w, duration: 160, useNativeDriver: true }).start(onClose)
      : Animated.spring(x, { toValue: 0, useNativeDriver: true }).start()),
  }));
  useEffect(() => {
    Animated.spring(x, { toValue: 0, damping: 20, stiffness: 180, useNativeDriver: true }).start();
    let live = true;
    supabase.rpc('top_list', { p_tab: tab }).then(({ data }) => { if (live && data) setTop(data as Top); });
    if (tab !== 'staff') supabase.rpc('best_list', { p_tab: tab, p_period: 'month' }).then(({ data }) => { if (live && data) setBest((data as Top).me); });
    return () => { live = false; };
  }, [x, tab]);
  const me = top?.me;
  const level = card?.level ?? 0;
  const like = card ? pct(card) : null;
  const bordo = colors.brandText;
  const cap = { fontSize: 12, color: colors.textMuted, letterSpacing: 0.4 } as const;
  const box = { borderWidth: 1, borderColor: colors.border, borderRadius: 22, padding: 16, backgroundColor: colors.card } as const;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <Pressable accessibilityLabel={t("Փակել")} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={close} />
        <Animated.View {...pan.panHandlers}
          style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: w, backgroundColor: colors.bg, borderTopLeftRadius: 24, borderBottomLeftRadius: 24,
            paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingHorizontal: 16, transform: [{ translateX: x }],
            shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16, elevation: 12 }}>
          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={{ fontSize: 22, color: colors.text }}>{t('Իմ դիրքը')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t("Փակել")} onPress={close} hitSlop={10}>
                <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={colors.textMuted} strokeWidth={1.2}><Path d="M6 6l12 12M18 6L6 18" /></Svg>
              </Pressable>
            </View>

            {mine.badge ? (
              <View style={{ borderWidth: 1, borderColor: GOLD, borderRadius: 999, paddingVertical: 8, alignItems: 'center' }}>
                <Text style={{ color: GOLD, fontSize: 14 }}>{(mine.stars ?? 1) > 1 ? `⭐×${mine.stars}` : '⭐'} {mine.badge?.replace(/^[^\p{L}«]+/u, '')}</Text>
              </View>
            ) : null}

            <View style={[box, { borderColor: bordo, flexDirection: 'row', alignItems: 'center', gap: 16 }]}>
              <View style={{ width: 96, height: 96, alignItems: 'center', justifyContent: 'center' }}>
                <Svg width={96} height={96} style={{ position: 'absolute' }}>
                  <Circle cx={48} cy={48} r={44} stroke={colors.border} strokeWidth={1.5} fill="none" />
                  <Circle cx={48} cy={48} r={44} stroke={bordo} strokeWidth={1.5} fill="none" strokeLinecap="round"
                    strokeDasharray={`${RING} ${RING}`} strokeDashoffset={RING * (1 - Math.min(level, 3) / 3)} transform="rotate(-90 48 48)" />
                  <Circle cx={48} cy={48} r={37} stroke={colors.primaryText} strokeWidth={1} fill="none" strokeDasharray="2 4" />
                </Svg>
                <Line d={ICON.spark} color={GOLD} size={24} />
                <Text style={{ fontSize: 12, color: colors.textMuted, marginTop: 2 }}>{Math.min(level, 3)}/3</Text>
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={cap}>{t('ՄԱԿԱՐԴԱԿ')}</Text>
                <Text style={{ fontSize: 24, color: colors.text }}>{card ? levelName(card.level).replace(/^\S+\s/, '') : '—'}</Text>
                {card ? <Text style={{ fontSize: 15, fontWeight: '300', color: bordo }}>{t('{a} միավոր', { a: fmt(card.points) })}</Text> : null}
                {card?.brought ? <Text style={cap}>{t('որից {a}՝ աշխատողների բերած', { a: fmt(card.brought) })}</Text> : null}
                <Text style={{ fontSize: 12, color: colors.primaryText }}>{level >= 3 ? t('Դուք Ոսկե եք') : t('Մինչև Ոսկե՝ {a} քայլ', { a: 3 - level })}</Text>
              </View>
            </View>

            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Pressable accessibilityRole="button" onPress={() => { onClose(); router.push('/top'); }} style={[box, { flex: 1, borderColor: GOLD, gap: 8 }]}>
                <Line d={ICON.star} color={GOLD} />
                <Text style={cap} numberOfLines={1}>{t('Վստահելի')}</Text>
                <Place n={me?.place} />
              </Pressable>
              <Pressable accessibilityRole="button" onPress={() => { onClose(); router.push('/top?best=1'); }} style={[box, { flex: 1, borderColor: bordo, gap: 8 }]}>
                <Line d={ICON.cup} color={bordo} />
                <Text style={cap} numberOfLines={1}>{t('Թոփ · {MONTH_NOW}', { MONTH_NOW: monthNow() })}</Text>
                <Place n={best?.place} />
              </Pressable>
            </View>

            {card?.trust == null && like == null && !items.length ? (
              <Text style={[cap, { textAlign: 'center' }]}>{t('Վստահությունը և հավանումը կերևան առաջին պատվերներից և վճարումներից հետո')}</Text>
            ) : <View style={[box, { flexDirection: 'row', paddingHorizontal: 6, paddingVertical: 12 }]}>
              {[
                [card?.trust != null ? `${card.trust}/100` : '—', t('վստահություն'), colors.primaryText],
                [String(items.length), t('աստղ'), GOLD],
                [like != null ? `${like}%` : '—', t('👍 հավանում'), bordo],
              ].map(([v, l, c], i) => (
                <View key={l} style={{ flex: 1, alignItems: 'center', borderLeftWidth: i ? 1 : 0, borderColor: colors.border }}>
                  <Text style={{ fontSize: 22, fontWeight: '300', color: c }}>{v}</Text>
                  <Text style={cap} numberOfLines={1}>{l}</Text>
                </View>
              ))}
            </View>}
            {card?.trust != null && card.gold_index ? (
              <View style={{ gap: 6, marginTop: -4 }}>
                <View style={{ height: 3, borderRadius: 2, backgroundColor: colors.border, overflow: 'hidden' }}>
                  <View style={{ width: `${Math.min(100, Math.round((100 * card.trust) / card.gold_index))}%`, height: 3, backgroundColor: card.gold ? GOLD : colors.primaryText }} />
                </View>
                <Text style={[cap, { textAlign: 'center' }]}>{t('🥇 Ոսկե՝ վստահությունը {a}-ից (վերջին 90 օրը)', { a: card.gold_index })}</Text>
              </View>
            ) : null}
            {me && me.need > 0 ? <Text style={[cap, { textAlign: 'center' }]}>{t('⭐ Վստահելի առաջին 30-ում՝ ևս {a} միավոր', { a: fmt(me.need) })}</Text> : null}

            <View style={[box, { gap: 11 }]}>
              <Text style={{ fontSize: 15, color: colors.text }}>{t('Ոսկե դառնալու համար')}</Text>
              {STEPS.map((step, i) => {
                const ok = level > i;
                return (
                  <View key={step} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={ok ? colors.primaryText : colors.borderStrong} strokeWidth={1.4}>
                      <Circle cx={12} cy={12} r={10} />{ok ? <Path d="M7.5 12.5l3 3 6-6.5" /> : null}
                    </Svg>
                    <Text style={{ flex: 1, fontSize: 14, fontWeight: '300', color: ok ? colors.text : colors.textMuted }}>{t(step)}</Text>
                  </View>
                );
              })}
            </View>

            {/* §211. ստուգվածին՝ մեկ տող (սեղմելիս՝ ցանկը) */}
            {card?.items.length && card.verified && !showItems ? (
              <Pressable accessibilityRole="button" onPress={() => setShowItems(true)} style={[box, { flexDirection: 'row', alignItems: 'center' }]}>
                <Text style={{ flex: 1, fontSize: 15, color: colors.primaryText }}>{t('✓ Ստուգված · {a}/{a}', { a: card.items.length })}</Text>
                <Text style={cap}>›</Text>
              </Pressable>
            ) : card?.items.length ? (
              <View style={[box, { gap: 8 }]}>
                <Text style={head()}>{card.verified ? t('Դուք «Ստուգված» եք') : t('«Ստուգված» դառնալու համար')}</Text>
                {card.items.map((i) => (
                  <Text key={i.item} style={{ fontSize: 14, fontWeight: '300', color: i.done ? colors.primaryText : colors.textMuted }}>
                    {i.done ? '✓' : '○'} {(shieldItemLabel[i.item] ?? i.item).replace(/^[^\p{L}«]+/u, '')}
                  </Text>
                ))}
              </View>
            ) : null}

            <View style={[box, { gap: 4 }]}>
              <Text style={{ fontSize: 15, color: colors.text, marginBottom: 4 }}>{t('Աստղեր ({a})', { a: items.length })}</Text>
              <StarRows items={items} kind={kind} />
            </View>
            <Link href="/rules" onPress={onClose} style={{ textAlign: 'center', color: colors.primaryText, fontSize: 14, paddingVertical: 6 }}>{t('📜 Կանոնադրություն ›')}</Link>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
