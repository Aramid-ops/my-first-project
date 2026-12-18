import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppNav } from '@/components/app-nav';
import { RewardOverlay } from '@/components/reward';
import { BrandSplash } from '@/components/brand-splash';
import { applyLang, onLangChange } from '@/lib/i18n';
import { usePushTap } from '@/lib/push';
import { StoreProvider, useStore } from '@/lib/store';
import { applyTheme, colors, onThemeChange, switchColors, themeIsDark } from '@/lib/theme';
import { rebuildStyles } from '@/lib/ui';

/** Բացելիս բրենդի էկրանը՝ մինչև թեման և (պահված կամ թարմ) տվյալները պատրաստ են, հետո՝ սլաքների թռիչք (§196) */
function App() {
  const { ready, session, repaint } = useStore();
  usePushTap(ready ? session?.kind : undefined);
  const [themed, setThemed] = useState(false);
  // թեման և լեզուն՝ մինչ էջերը կնկարվեն (գույներ + ընդհանուր ոճեր)
  useEffect(() => {
    // ինչ էլ լինի՝ առավելագույնը 1.5 վրկ հետո շարունակում ենք (բաց թեմայով)
    const done = () => {
      rebuildStyles();
      setThemed(true);
    };
    const t = setTimeout(done, 1500);
    Promise.all([applyTheme(), applyLang()])
      .catch(() => {})
      .finally(() => {
        clearTimeout(t);
        done();
      });
    return () => clearTimeout(t);
  }, []);
  // §132, §198. թեմայի սահուն փոխում. հին ֆոնի գույնով վարագույր → գույները փոխվում են, էջերը **վերաներկվում են**
  // (`repaint`՝ useStore-ի բոլոր օգտագործողները նորից են նկարվում, բայց չեն կառուցվում զրոյից ու տվյալները չեն բեռնում) → վարագույրը մարում է
  const [veilColor, setVeilColor] = useState('transparent');
  const veil = useSharedValue(0);
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.value }));
  useEffect(() => {
    const swap = () => {
      switchColors();
      rebuildStyles();
      repaint();
      veil.value = withDelay(80, withTiming(0, { duration: 280 }));
    };
    return onThemeChange(() => {
      setVeilColor(colors.bg);
      veil.value = withTiming(1, { duration: 160 }, (ok) => { if (ok) runOnJS(swap)(); });
    });
  }, [veil, repaint]);
  // §201. լեզուն փոխելիս՝ նույն վերաներկումը (տեքստերը `t()`-ով են)
  useEffect(() => onLangChange(repaint), [repaint]);
  const splash = !ready || !themed;
  return (
    <View style={{ flex: 1 }}>
      <StatusBar style={splash || themeIsDark() ? 'light' : 'dark'} />
      {/* Էջերը՝ միայն տվյալները բեռնվելուց հետո, որ ուղիղ հղումով (կամ թարմացնելիս) չվերադառնան գլխավոր էջ */}
      {ready && themed ? (
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <View style={{ flex: 1 }}>
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} />
          </View>
          {/* ներքևի սահող գոտի՝ բոլոր էջերում (SPEC §52) */}
          <AppNav />
          {/* §141. 🏆 ադմինի պարգևը */}
          <RewardOverlay />
        </View>
      ) : null}
      <Animated.View pointerEvents="none" style={[{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: veilColor }, veilStyle]} />
      <BrandSplash visible={splash} main />
    </View>
  );
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <StoreProvider>
        <App />
      </StoreProvider>
    </SafeAreaProvider>
  );
}
