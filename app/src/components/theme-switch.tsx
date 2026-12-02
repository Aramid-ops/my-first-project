// Թեմա՝ «Բաց / Մուգ / Ինչպես հեռախոսում» (SPEC §37) և փոքր ☀️/🌙 կոճակ վերնագրի համար
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { colors, setThemeMode, themeIsDark, themeMode, type ThemeMode } from '@/lib/theme';
import { Chips, styles } from '@/lib/ui';

const options: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: '☀️ Բաց' },
  { value: 'dark', label: '🌙 Մուգ' },
  { value: 'system', label: '📱 Ինչպես հեռախոսում' },
];

export function ThemeSwitch() {
  const [m, setM] = useState<ThemeMode>(themeMode());
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.muted}>Թեմա</Text>
      <Chips options={options} value={m} onChange={(v) => { setM(v); setThemeMode(v); }} />
    </View>
  );
}

export function ThemeToggle() {
  const dark = themeIsDark();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={dark ? 'Բաց թեմա' : 'Մուգ թեմա'} hitSlop={8}
      onPress={() => setThemeMode(dark ? 'light' : 'dark')}
      style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 18 }}>{dark ? '🌙' : '☀️'}</Text>
    </Pressable>
  );
}
