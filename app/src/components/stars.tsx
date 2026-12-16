// SPEC §142. ⭐ Աստղեր. մնում են միշտ, երևում են անվան կողքին (ցանկեր, ⭐ Վստահելի գործընկերներ) և գլխավոր էջի վերևում։
// Սեղմելիս՝ ցանկը (ամիս, տիտղոս, ձայներ)։ Գլխավոր էջում՝ կողքից բացվող պատուհան. դիրք, վստահություն, տեղը վստահելիների մեջ, աստղերը։
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Modal, PanResponder, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GOLD } from '@/components/reward';
import { levelName, useScoreCard, type ScoreKind } from '@/lib/scores';
import { monthName, useStarSubject, type StarItem, type Top } from '@/lib/stars';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

const INK = '#2B1D00';
const fmt = (n: number) => n.toLocaleString('ru-RU').replace(/,/g, ' ');

/** Ոսկե «⭐×N» նշան */
function StarChip({ n, size = 13, dim }: { n: number; size?: number; dim?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: dim ? colors.muteBg : GOLD, borderRadius: 999, paddingHorizontal: size * 0.6, paddingVertical: 2 }}>
      <Text style={{ fontSize: size, fontWeight: '800', color: dim ? colors.textMuted : INK }}>{n > 1 ? `⭐×${n}` : '⭐'}</Text>
    </View>
  );
}

/** Աստղերի ցանկը (ամեն մեկը՝ ամիս, ինչ, ինչպես) */
function StarRows({ items }: { items: StarItem[] }) {
  if (!items.length) return <Text style={styles.muted}>Աստղեր դեռ չկան։ Աստղը տրվում է ամսվա լավագույններին՝ գնորդների քվեարկությամբ կամ ադմինի որոշմամբ։</Text>;
  return (
    <>
      {items.map((s, i) => (
        <View key={`${s.at}${i}`} style={{ flexDirection: 'row', gap: 10, paddingVertical: 8, borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
          <Text style={{ fontSize: 24 }}>🏆</Text>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.strong}>{s.badge}</Text>
            <Text style={styles.muted}>
              {monthName(s.month ?? s.at)} · {s.source === 'vote' ? `🗳 ${s.votes} ձայն` : s.source === 'nomination' ? '⭐ առաջադրում' : '🛡 ադմին'}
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
      <Pressable accessibilityRole="button" accessibilityLabel={`${n} աստղ`} hitSlop={8} onPress={() => loadStars(kind, id).then(setItems)}>
        <StarChip n={n} size={11} />
      </Pressable>
      <Modal transparent animationType="fade" visible={!!items} onRequestClose={() => setItems(null)}>
        <Pressable style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 24 }} onPress={() => setItems(null)}>
          <Pressable style={{ backgroundColor: colors.card, borderRadius: radius.xl, padding: 18, gap: 6, maxHeight: '80%' }}>
            <Text style={[styles.strong, { fontSize: 18 }]}>⭐ {name ?? 'Աստղեր'} ({n})</Text>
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
      <Pressable accessibilityRole="button" accessibilityLabel={`Իմ աստղերը՝ ${items.length}`} onPress={() => setOpen(true)} hitSlop={6}
        style={{ height: 52, minWidth: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8,
          backgroundColor: items.length ? 'rgba(212,165,55,0.16)' : colors.card, borderWidth: 1.5, borderColor: items.length ? GOLD : colors.border }}>
        <Text style={{ fontSize: 20, opacity: items.length ? 1 : 0.35 }}>⭐</Text>
        {items.length ? <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text, lineHeight: 14 }}>{items.length > 1 ? `×${items.length}` : ''}</Text> : null}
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
  const [top, setTop] = useState<Top | null>(null);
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
    return () => { live = false; };
  }, [x, tab]);
  const me = top?.me;
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <View style={{ flex: 1, flexDirection: 'row' }}>
        <Pressable accessibilityLabel="Փակել" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.4)' }} onPress={close} />
        <Animated.View {...pan.panHandlers}
          style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: w, backgroundColor: colors.bg, borderTopLeftRadius: 24, borderBottomLeftRadius: 24,
            paddingTop: insets.top + 16, paddingBottom: insets.bottom + 16, paddingHorizontal: 16, transform: [{ translateX: x }],
            shadowColor: '#000', shadowOpacity: 0.25, shadowRadius: 16, elevation: 12 }}>
          <ScrollView contentContainerStyle={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <Text style={[styles.title, { fontSize: 22 }]}>⭐ Իմ դիրքը</Text>
              <Pressable accessibilityRole="button" accessibilityLabel="Փակել" onPress={close} hitSlop={10}><Text style={{ fontSize: 22, color: colors.textMuted }}>✕</Text></Pressable>
            </View>

            <View style={{ borderRadius: radius.xl, padding: 16, gap: 4, backgroundColor: colors.dark }}>
              <Text style={{ color: colors.onDarkMuted, fontSize: 13 }}>Դիրք</Text>
              <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '800' }}>{card ? levelName(card.level) : '—'}</Text>
              {card ? <Text style={{ color: colors.onDarkMuted }}>Ընդհանուր՝ {fmt(card.points)} միավոր</Text> : null}
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 14, padding: 10 }}>
                  <Text style={{ color: '#FFFFFF', fontSize: 20, fontWeight: '800' }}>{me ? fmt(me.points) : '…'}</Text>
                  <Text style={{ color: colors.onDarkMuted, fontSize: 12 }}>վստահություն</Text>
                </View>
                <View style={{ flex: 1, backgroundColor: 'rgba(255,255,255,0.12)', borderRadius: 14, padding: 10 }}>
                  <Text style={{ color: GOLD, fontSize: 20, fontWeight: '800' }}>{me?.place ? `${me.place}-րդ` : '—'}</Text>
                  <Text style={{ color: colors.onDarkMuted, fontSize: 12 }}>⭐ Վստահելիներում</Text>
                </View>
              </View>
              {me && me.need > 0 ? <Text style={{ color: colors.onDarkMuted, fontSize: 12, marginTop: 6 }}>Առաջին 30-ում՝ ևս {fmt(me.need)}</Text> : null}
            </View>

            <Pressable accessibilityRole="button" onPress={() => { onClose(); router.push('/top'); }}
              style={{ backgroundColor: GOLD, borderRadius: 999, paddingVertical: 12, alignItems: 'center' }}>
              <Text style={{ color: INK, fontWeight: '800', fontSize: 15 }}>⭐ Վստահելի գործընկերներ</Text>
            </Pressable>
            <Pressable accessibilityRole="button" onPress={() => { onClose(); router.push('/top?best=1'); }}
              style={{ borderWidth: 2, borderColor: GOLD, borderRadius: 999, paddingVertical: 10, alignItems: 'center' }}>
              <Text style={{ color: GOLD, fontWeight: '800', fontSize: 15 }}>🏆 Թոփ՝ ամսվա և տարվա լավագույնները</Text>
            </Pressable>

            <View style={[styles.card, { gap: 4 }]}>
              <Text style={[styles.strong, { marginBottom: 4 }]}>⭐ Իմ աստղերը ({items.length})</Text>
              <StarRows items={items} />
            </View>
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
