import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { BrandSplash } from '@/components/brand-splash';
import { StoreProvider, useStore } from '@/lib/store';
import { applyTheme, colors, themeIsDark, watchSystemTheme } from '@/lib/theme';
import { rebuildStyles } from '@/lib/ui';

/** Բացելիս բրենդի էկրանը մնում է առնվազն 1.2 վրկ կամ մինչև տվյալները բեռնվեն */
function App() {
  const { ready } = useStore();
  const [minDone, setMinDone] = useState(false);
  const [themed, setThemed] = useState(false);
  // թեման՝ մինչ էջերը կնկարվեն (գույներ + ընդհանուր ոճեր)
  useEffect(() => {
    applyTheme().then(() => {
      rebuildStyles();
      setThemed(true);
    });
    return watchSystemTheme();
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
      {ready && themed ? <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.bg } }} /> : null}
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
