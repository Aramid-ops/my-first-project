// Թեմա՝ «Բաց / Մուգ / Ինչպես հեռախոսում» (SPEC §37) + 🔊 Ձայներ (§128) և փոքր ☀️/🌙 կոճակ վերնագրի համար
import { currentLang, setLang, t, type Lang } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import { head } from '@/components/thin';
import { colors, setThemeMode, themeIsDark, themeMode, type ThemeMode } from '@/lib/theme';
import { setSoundsOn, soundsOn } from '@/lib/sounds';
import { Chips, styles } from '@/lib/ui';

const options = (): { value: ThemeMode; label: string }[] => [
  { value: 'light', label: t('☀️ Բաց') },
  { value: 'dark', label: t('🌙 Մուգ') },
  { value: 'system', label: t('📱 Ինչպես հեռախոսում') },
];

export function ThemeSwitch() {
  const [m, setM] = useState<ThemeMode>(themeMode());
  const [sound, setSound] = useState(true);
  useEffect(() => { soundsOn().then(setSound); }, []);
  return (
    <View style={{ gap: 8 }}>
      <Text style={head()}>{t('Լեզու')}</Text>
      <Chips options={[{ value: 'hy', label: 'Հայերեն' }, { value: 'ru', label: 'Русский' }]} value={currentLang()} onChange={(v: Lang) => setLang(v)} />
      <Text style={[head(), { marginTop: 4 }]}>{t('Թեմա')}</Text>
      <Chips options={options()} value={m} onChange={(v) => { setM(v); setThemeMode(v); }} />
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
        <Text style={styles.body}>{t('Ձայներ')}</Text>
        <Switch accessibilityLabel={t("Ձայներ")} value={sound} onValueChange={(v) => { setSound(v); setSoundsOn(v); }} />
      </View>
    </View>
  );
}

export function ThemeToggle() {
  const dark = themeIsDark();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={dark ? t('Բաց թեմա') : t('Մուգ թեմա')} hitSlop={8}
      onPress={() => setThemeMode(dark ? 'light' : 'dark')}
      style={{ width: 44, height: 44, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ fontSize: 18 }}>{dark ? '🌙' : '☀️'}</Text>
    </Pressable>
  );
}
