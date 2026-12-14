// SPEC §141. 🏆 Ադմինի պարգևը (push չկա). հավելվածը բացելիս՝ ամբողջ էկրանով անիմացիա (🏆, ոսկե փայլ, խոսքը, +միավոր),
// «Շնորհակալություն» → reward_seen։ §142. նշանը (⭐) մնում է միշտ՝ «👤 Ես»-ում (ոսկե շրջանակ) և թիմի ցուցակում։
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, Text, Vibration, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSpring, withTiming } from 'react-native-reanimated';

import { playLevelUp } from '@/lib/sounds';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

type NewReward = { id: string; message: string; badge: string | null; points: number };
type Mine = { new: NewReward[]; badge: string | null; stars?: number };

export const GOLD = '#D4A537';

/** Իմ պարգևները (նորերը + գործող նշանը) */
function useMyRewards() {
  const { userId } = useStore();
  const [mine, setMine] = useState<Mine>({ new: [], badge: null });
  useEffect(() => {
    let live = true;
    if (userId) supabase.rpc('my_rewards').then(({ data }) => { if (live && data) setMine(data as Mine); });
    return () => { live = false; };
  }, [userId]);
  return { mine, seen: (id: string) => setMine((m) => ({ ...m, new: m.new.filter((r) => r.id !== id) })) };
}

type TeamStar = { employee_id: string; stars: number; badge: string };
/** Ֆիրմայի աշխատողների աստղերը՝ employee_id → {քանակ, վերջին նշանը} */
export function useTeamBadges() {
  const [map, setMap] = useState<Record<string, TeamStar>>({});
  useEffect(() => {
    let live = true;
    supabase.rpc('team_badges').then(({ data }) => {
      if (live) setMap(Object.fromEntries(((data ?? []) as TeamStar[]).map((x) => [x.employee_id, x])));
    });
    return () => { live = false; };
  }, []);
  return map;
}

/** Փոքր ոսկե նշան (թիմի ցուցակում) */
export function RewardBadge({ star }: { star: TeamStar }) {
  return (
    <View style={{ alignSelf: 'flex-start', backgroundColor: GOLD, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 }}>
      <Text style={{ color: '#2B1D00', fontSize: 11, fontWeight: '800' }} numberOfLines={1}>{star.stars > 1 ? `⭐×${star.stars}` : '⭐'} {star.badge}</Text>
    </View>
  );
}

/** «👤 Ես». ոսկե շրջանակ + ժապավեն, երբ նշան կա */
export function RewardFrame({ children }: { children: ReactNode }) {
  const { mine } = useMyRewards();
  if (!mine.badge) return <>{children}</>;
  return (
    <View style={{ borderWidth: 2.5, borderColor: GOLD, borderRadius: radius.xl, padding: 4, gap: 6 }}>
      <View style={{ backgroundColor: GOLD, borderRadius: radius.lg, paddingVertical: 6, alignItems: 'center' }}>
        <Text style={{ color: '#2B1D00', fontWeight: '800' }}>{(mine.stars ?? 1) > 1 ? `⭐×${mine.stars}` : '⭐'} {mine.badge}</Text>
      </View>
      {children}
    </View>
  );
}

/** Ամբողջ էկրանով անիմացիա՝ հերթով ամեն նոր պարգևի համար (արմատային էջում) */
export function RewardOverlay() {
  const { mine, seen } = useMyRewards();
  const r = mine.new[0];
  const pop = useSharedValue(0);
  const spin = useSharedValue(0);
  const text = useSharedValue(0);
  useEffect(() => {
    if (!r) return;
    pop.value = 0; text.value = 0;
    pop.value = withSpring(1, { damping: 9, stiffness: 120 });
    spin.value = withRepeat(withTiming(360, { duration: 9000, easing: Easing.linear }), -1, false);
    text.value = withDelay(150, withTiming(1, { duration: 300 }));
    playLevelUp();
    Vibration.vibrate(80);
  }, [r, pop, spin, text]);
  const cup = useAnimatedStyle(() => ({ transform: [{ scale: pop.value }], opacity: pop.value }));
  const rays = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }, { scale: 0.6 + pop.value * 0.4 }], opacity: pop.value * 0.9 }));
  const words = useAnimatedStyle(() => ({ opacity: text.value, transform: [{ translateY: (1 - text.value) * 16 }] }));
  if (!r) return null;
  const close = () => {
    supabase.rpc('reward_seen', { p_id: r.id }).then(() => {});
    seen(r.id);
  };
  return (
    <Modal transparent animationType="fade" visible onRequestClose={close}>
      <Pressable accessibilityLabel="Փակել" onPress={close} style={{ flex: 1, backgroundColor: 'rgba(10,8,2,0.92)', alignItems: 'center', justifyContent: 'center', padding: 28, gap: 18 }}>
        <View style={{ width: 220, height: 220, alignItems: 'center', justifyContent: 'center' }}>
          <Animated.View style={[{ position: 'absolute', width: 220, height: 220, alignItems: 'center', justifyContent: 'center' }, rays]}>
            {Array.from({ length: 12 }, (_, i) => (
              <View key={i} style={{ position: 'absolute', width: 6, height: 220, borderRadius: 3, backgroundColor: 'rgba(212,165,55,0.35)', transform: [{ rotate: `${i * 15}deg` }] }} />
            ))}
          </Animated.View>
          <View style={{ position: 'absolute', width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(212,165,55,0.25)' }} />
          <Animated.Text style={[{ fontSize: 110 }, cup]}>🏆</Animated.Text>
        </View>
        <Animated.View style={[{ alignItems: 'center', gap: 10 }, words]}>
          <Text style={{ color: GOLD, fontSize: 14, fontWeight: '800' }}>«ՄԱՏԱԿԱՐԱՐ»-Ի ԹԻՄԻՑ</Text>
          {r.badge ? <Text style={{ color: '#FFFFFF', fontSize: 22, fontWeight: '800', textAlign: 'center' }}>⭐ {r.badge}</Text> : null}
          <Text style={{ color: '#FFFFFF', fontSize: 17, textAlign: 'center', lineHeight: 24 }}>{r.message}</Text>
          {r.points > 0 ? <Text style={{ color: GOLD, fontSize: 28, fontWeight: '800' }}>+{r.points} միավոր</Text> : null}
        </Animated.View>
        <Pressable accessibilityRole="button" onPress={close}
          style={{ marginTop: 8, backgroundColor: GOLD, borderRadius: 999, paddingHorizontal: 28, paddingVertical: 14 }}>
          <Text style={[styles.strong, { color: '#2B1D00', fontSize: 16 }]}>🙏 Շնորհակալություն</Text>
        </Pressable>
        {mine.new.length > 1 ? <Text style={{ color: colors.onDarkMuted }}>Եվս {mine.new.length - 1}</Text> : null}
      </Pressable>
    </Modal>
  );
}
