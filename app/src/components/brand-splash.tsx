// Բացման էկրան (SPEC §196, §197). բորդո ֆոն և սլաքներ (առանց գրության)։ Պատրաստ լինելուն պես՝ սլաքները թափ են առնում,
// մեծանում և «թռչում» դեպի օգտատերը (1.8 վրկ), բորդոն բացվում է, և երևում է էջը։
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet } from 'react-native';

import { colors } from '@/lib/theme';

let replay: (() => void) | null = null;
/** մուտքից հետո՝ թռիչքը կրկին (ընդհանուր էկրանը `_layout`-ում, `main`) */
export const playSplash = () => replay?.();

export function BrandSplash({ visible = true, main }: { visible?: boolean; main?: boolean }) {
  const [p] = useState(() => new Animated.Value(0));
  const [gone, setGone] = useState(false);
  const [run, setRun] = useState(0);
  useEffect(() => {
    if (!main) return;
    replay = () => {
      p.setValue(0);
      setGone(false);
      setRun((r) => r + 1);
    };
    return () => {
      replay = null;
    };
  }, [main, p]);
  useEffect(() => {
    if (visible) return;
    Animated.timing(p, { toValue: 1, duration: 1800, easing: Easing.bezier(0.6, 0, 0.3, 1), useNativeDriver: true }).start(({ finished }) => finished && setGone(true));
  }, [visible, p, run]);
  if (gone) return null;
  const at = (input: number[], output: number[]) => p.interpolate({ inputRange: input, outputRange: output, extrapolate: 'clamp' });
  return (
    <Animated.View pointerEvents={visible ? 'auto' : 'none'} style={[StyleSheet.absoluteFill, s.wrap]}>
      <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: colors.dark, opacity: at([0, 0.45, 0.9], [1, 1, 0]) }]} />
      <Animated.View style={{ opacity: at([0, 0.25, 1], [1, 1, 0]), transform: [{ scale: at([0, 0.25, 1], [1, 0.85, 16]) }, { translateX: at([0, 0.25, 1], [0, -6, 6]) }] }}>
        <Image source={require('../../assets/images/splash-icon.png')} style={s.logo} contentFit="contain" accessibilityLabel="Մատակարար" />
      </Animated.View>
      {visible ? <ActivityIndicator color="#FFFFFF" style={{ position: 'absolute', bottom: '30%' }} /> : null}
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  logo: { width: 96, height: 96 },
});
