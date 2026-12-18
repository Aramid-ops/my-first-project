// §128. 2-րդ դիրք անցնելիս (`docs/design/levelup-anim3.mp4`). էկրանը մթնում է, քարտը պոկվում է իր տեղից,
// պտտվելով գալիս է մեջտեղ, «լողում» է, նորից պտտվելով թափով իջնում է տեղը (զսպանակ), հետո լույսերը վառվում են։
// Ձայն (lib/sounds) և թրթռոց՝ հարվածի պահին։ §164. երկու անգամ արագ (~2.3 վ), ցանկացած սեղմում՝ փակում է։
import { t } from '@/lib/i18n';
import { useEffect, useState, type ReactNode } from 'react';
import { Dimensions, Modal, Pressable, Text, Vibration, View } from 'react-native';
import Animated, { Easing, interpolate, runOnJS, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { playLevelUp } from '@/lib/sounds';

export type Slot = { x: number; y: number; w: number; h: number };

const DUR = 4.6; // վ
const LAND = 2.75; // հարվածի պահը
const SPEED = 2; // նվագարկման արագություն
const cl = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const seg = (t: number, a: number, b: number) => cl((t - a) / (b - a));
const io = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const ic = (t: number) => t * t * t;
const spring = (t: number, w = 18, z = 0.32) => 1 - Math.exp(-z * w * t) * Math.cos(w * Math.sqrt(1 - z * z) * t);

/** Մեկ պահի վիճակը (cy՝ մեջտեղի հեռավորությունը քարտի տեղից) */
function frame(t: number, cy: number) {
  let y = 0, s = 0.94, ry = 0, rx = 0, rz = 0, op = 0;
  if (t < 0.35) op = 0;
  else if (t < 1.45) { const p = seg(t, 0.35, 1.45), e = io(p); op = cl((t - 0.35) / 0.15); y = lerp(0, cy, e); s = lerp(0.94, 1.07, e); ry = 360 * e; rx = Math.sin(p * Math.PI) * 14; rz = Math.sin(p * Math.PI) * -4; }
  else if (t < 2.05) { const p = seg(t, 1.45, 2.05); op = 1; y = cy + Math.sin(p * Math.PI * 2) * -4; s = 1.07 + Math.sin(p * Math.PI) * 0.03; ry = 360 + Math.sin(p * Math.PI * 2) * 8; rx = Math.sin(p * Math.PI * 2) * -5; }
  else if (t < LAND) { const p = seg(t, 2.05, LAND); op = 1; y = lerp(cy, 0, ic(p)); s = lerp(1.07, 1, ic(p)); ry = lerp(360, 720, io(p)); rx = lerp(0, 10, Math.sin(p * Math.PI)); }
  else { const sp = spring(t - LAND); op = 1; y = (1 - sp) * -8; s = 1 - (1 - sp) * 0.025; ry = 720; rx = (1 - sp) * 6; }
  const veil = seg(t, 0.15, 0.7) - seg(t, 2.78, 3.25);
  const flash = seg(t, 2.76, 2.86) - seg(t, 2.9, 3.5);
  const glow = t < LAND ? 0 : 1 - seg(t, LAND, 3.4);
  const badge = seg(t, 2.9, 3.2) - seg(t, 4.2, 4.5);
  return { y, s, ry, rx, rz, op, veil, flash, glow, badge };
}

// 0.05 վ քայլով նմուշներ՝ worklet-ում interpolate-ի համար
const TS = Array.from({ length: Math.round(DUR / 0.05) + 1 }, (_, i) => i * 0.05);
const track = (cy: number) => {
  const fs = TS.map((t) => frame(t, cy));
  const pick = (k: keyof ReturnType<typeof frame>) => fs.map((f) => f[k]);
  return { y: pick('y'), s: pick('s'), ry: pick('ry'), rx: pick('rx'), rz: pick('rz'), op: pick('op'), veil: pick('veil'), flash: pick('flash'), glow: pick('glow'), badge: pick('badge') };
};

const at = (p: SharedValue<number>, ys: number[]) => {
  'worklet';
  return interpolate(p.value, TS, ys);
};

export function LevelUpOverlay({ slot, label, children, onDone }: { slot: Slot; label: string; children: ReactNode; onDone: () => void }) {
  const H = Dimensions.get('window').height;
  const [tr] = useState(() => track(H / 2 - (slot.y + slot.h / 2)));
  const p = useSharedValue(0);

  useEffect(() => {
    playLevelUp();
    const hit = setTimeout(() => Vibration.vibrate(30), (LAND * 1000) / SPEED);
    p.value = withTiming(DUR, { duration: (DUR * 1000) / SPEED, easing: Easing.linear }, (ok) => { if (ok) runOnJS(onDone)(); });
    return () => clearTimeout(hit);
  }, [p, onDone]);

  const veil = useAnimatedStyle(() => ({ opacity: at(p, tr.veil) }));
  const flash = useAnimatedStyle(() => ({ opacity: at(p, tr.flash) * 0.55 }));
  const card = useAnimatedStyle(() => ({
    opacity: at(p, tr.op),
    transform: [{ perspective: 1100 }, { translateY: at(p, tr.y) }, { scale: at(p, tr.s) }, { rotateX: `${at(p, tr.rx)}deg` }, { rotateY: `${at(p, tr.ry)}deg` }, { rotateZ: `${at(p, tr.rz)}deg` }],
  }));
  // լույսը սահում է քարտի վրայով՝ ըստ պտույտի
  const spec = useAnimatedStyle(() => {
    const a = (((at(p, tr.ry) % 360) + 360) % 360) * (Math.PI / 180);
    const after = p.value > 2.85 ? interpolate(p.value, [2.85, 3.35], [-1.2, 1.6], 'clamp') : 0;
    return { transform: [{ translateX: (-Math.cos(a) + after) * slot.w * 0.6 }, { rotate: '18deg' }] };
  });
  const shadow = useAnimatedStyle(() => {
    const s = at(p, tr.s), h = (s - 0.94) / 0.13;
    return { opacity: at(p, tr.op) * (0.55 - h * 0.35), transform: [{ translateY: at(p, tr.y) + 8 + h * 40 }, { scaleX: 0.9 + h * 0.25 }, { scaleY: 1 + h * 0.6 }] };
  });
  const glow = useAnimatedStyle(() => {
    const g = at(p, tr.glow);
    return { opacity: g, transform: [{ scale: 1 + (1 - g) * 0.08 }] };
  });
  const badge = useAnimatedStyle(() => ({ opacity: at(p, tr.badge), transform: [{ translateY: (1 - at(p, tr.badge)) * 10 }] }));

  return (
    <Modal transparent visible statusBarTranslucent animationType="none" onRequestClose={onDone}>
      <Pressable accessibilityRole="button" accessibilityLabel={t("Փակել")} onPress={onDone} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundImage: 'radial-gradient(ellipse at 50% 40%, rgba(6,10,8,0.62) 0%, rgba(3,5,4,0.88) 75%)', backgroundColor: 'rgba(3,5,4,0.75)' }, veil]} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundImage: 'radial-gradient(ellipse at 50% 20%, rgba(255,250,230,1) 0%, rgba(255,250,230,0.4) 60%, rgba(255,250,230,0) 100%)' }, flash]} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: slot.x, top: slot.y + slot.h - 30, width: slot.w, height: 40, borderRadius: 999, backgroundImage: 'radial-gradient(closest-side, rgba(0,0,0,0.45), rgba(0,0,0,0))' }, shadow]} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: slot.x, top: slot.y, width: slot.w, height: slot.h, borderRadius: 30, boxShadow: '0 0 40px 14px rgba(110,230,160,0.8)' }, glow]} />
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', left: slot.x, top: slot.y, width: slot.w }, card]}>
        {children}
        <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, borderRadius: 30, overflow: 'hidden' }}>
          <Animated.View style={[{ position: 'absolute', top: -slot.h, bottom: -slot.h, width: slot.w * 0.35, left: slot.w * 0.32, backgroundImage: 'linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.28) 50%, rgba(255,255,255,0) 100%)' }, spec]} />
        </View>
      </Animated.View>
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: slot.y + slot.h + 14, left: 0, right: 0, alignItems: 'center' }, badge]}>
        <View style={{ backgroundColor: '#14281E', borderRadius: 999, paddingHorizontal: 16, paddingVertical: 9, boxShadow: '0 8px 20px -8px rgba(0,0,0,0.5)' }}>
          <Text style={{ color: '#fff', fontSize: 14, fontWeight: '700' }}>{label}</Text>
        </View>
      </Animated.View>
    </Modal>
  );
}
