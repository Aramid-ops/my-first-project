import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { AppNav } from '@/components/app-nav';
import { BrandSplash } from '@/components/brand-splash';
import { usePushTap } from '@/lib/push';
import { StoreProvider, useStore } from '@/lib/store';
import { applyTheme, colors, themeIsDark } from '@/lib/theme';
import { rebuildStyles } from '@/lib/ui';

/** Բացելիս բրենդի էկրանը մնում է առնվազն 1.2 վրկ կամ մինչև տվյալները բեռնվեն */
function App() {
  const { ready, session } = useStore();
  usePushTap(ready ? session?.kind : undefined);
  const [minDone, setMinDone] = useState(false);
  const [themed, setThemed] = useState(false);
  // թեման՝ մինչ էջերը կնկարվեն (գույներ + ընդհանուր ոճեր)
  useEffect(() => {
    // ինչ էլ լինի՝ առավելագույնը 1.5 վրկ հետո շարունակում ենք (բաց թեմայով)
    const done = () => {
      rebuildStyles();
      setThemed(true);
    };
    const t = setTimeout(done, 1500);
    applyTheme()
      .catch(() => {})
      .finally(() => {
        clearTimeout(t);
        done();
      });
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    const t = setTimeout(() => setMinDone(true), 1200);
    return () => clearTimeout(t);
  }, []);
  const splash = !ready || !minDone || !themed;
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
        </View>
      ) : null}
      <BrandSplash visible={splash} />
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
