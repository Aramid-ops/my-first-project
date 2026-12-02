// Գույներ՝ SPEC §9, §37 (Դ). Երկու թեմա՝ բաց և մուգ («Գ» միջին); կարևոր գույները (բորդո, կանաչ, նարնջագույն) նույնն են։
// `colors`-ը փոփոխվող օբյեկտ է. թեման կիրառվում է հավելվածի բացվելիս (applyTheme), փոխելիս՝ հավելվածը վերաբեռնվում է։
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Appearance, DevSettings, Platform } from 'react-native';

const light = {
  bg: '#F6F3EE',
  card: '#FFFFFF',
  border: '#E7E2D8',
  borderStrong: '#DEDCD3',
  text: '#17201C',
  textMuted: '#5B635F',
  primary: '#1C8A5C', // կանաչ՝ «Ընդունել», կոճակներ
  primarySoft: '#E3F1E9',
  dark: '#4F1C27', // բորդո (Dark Cherry)
  darkSoft: '#5E2230',
  onDarkMuted: '#EBCFD6',
  accent: '#F59E0B',
  warnBg: '#FBE7DA',
  warnText: '#8A3A0E',
  infoBg: '#E2E8F4',
  infoText: '#2C4A8A',
  warmBg: '#FBF3EC', // տաք ֆոն (ձևեր, նշումներ)
  muteBg: '#F2F1EC', // մոխրագույն տեղապահ
  live: '#2E9E5B',
  brandText: '#4F1C27', // բորդո տեքստ ֆոնի վրա
};
export type Palette = typeof light;

const dark: Palette = {
  bg: '#1E2623',
  card: '#2A3430',
  border: '#3A4540',
  borderStrong: '#46514C',
  text: '#F4F1EA',
  textMuted: '#A3ACA7',
  primary: '#1C8A5C',
  primarySoft: '#21423A',
  dark: '#4F1C27',
  darkSoft: '#5E2230',
  onDarkMuted: '#EBCFD6',
  accent: '#F59E0B',
  warnBg: '#45311F',
  warnText: '#F5B363',
  infoBg: '#24324A',
  infoText: '#A9C1F2',
  warmBg: '#33302B',
  muteBg: '#333D39',
  live: '#3DBA72',
  brandText: '#E8A0B0',
};

export const colors: Palette = { ...light };

export type ThemeMode = 'light' | 'dark' | 'system';
const KEY = 'matakarar.theme';
let mode: ThemeMode = 'light';
let isDark = false;

export const themeMode = () => mode;
export const themeIsDark = () => isDark;

function resolve(m: ThemeMode) {
  return m === 'dark' || (m === 'system' && Appearance.getColorScheme() === 'dark');
}

/** Կարդում է պահված ընտրությունը և կիրառում գույները (մինչ էջերը կնկարվեն) */
export async function applyTheme() {
  const saved = (await AsyncStorage.getItem(KEY).catch(() => null)) as ThemeMode | null;
  mode = saved === 'dark' || saved === 'system' ? saved : 'light'; // լռելյայն՝ բաց
  isDark = resolve(mode);
  Object.assign(colors, isDark ? dark : light);
  if (Platform.OS === 'web' && typeof document !== 'undefined') document.body.style.backgroundColor = colors.bg;
}

/** Ընտրությունը պահում է և վերաբեռնում հավելվածը, որ բոլոր էջերը նոր գույներով լինեն */
export async function setThemeMode(m: ThemeMode) {
  await AsyncStorage.setItem(KEY, m).catch(() => {});
  if (resolve(m) === isDark) {
    mode = m;
    return;
  }
  reloadApp();
}

export function reloadApp() {
  if (Platform.OS === 'web') {
    window.location.reload();
    return;
  }
  // արտադրական տարբերակում՝ expo-updates, մշակման ժամանակ՝ DevSettings
  import('expo-updates')
    .then((U) => U.reloadAsync())
    .catch(() => DevSettings.reload());
}

/** «Ինչպես հեռախոսում»՝ հեռախոսի թեման փոխվելիս */
export function watchSystemTheme() {
  const sub = Appearance.addChangeListener(() => {
    if (mode === 'system' && resolve('system') !== isDark) reloadApp();
  });
  return () => sub.remove();
}

export const radius = { sm: 10, md: 14, lg: 18, xl: 24 };

/** Մատչելի (touch) նվազագույն բարձրություն */
export const touch = 44;
