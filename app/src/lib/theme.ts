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
  // «4» կապտավուն մուգ (SPEC §42)
  bg: '#161B22',
  card: '#21262D',
  border: '#30363D',
  borderStrong: '#3D444D',
  text: '#E6EDF3',
  textMuted: '#8B949E',
  primary: '#1C8A5C',
  primarySoft: '#1B3A2F',
  dark: '#4F1C27',
  darkSoft: '#5E2230',
  onDarkMuted: '#EBCFD6',
  accent: '#F59E0B',
  warnBg: '#3A2A1A',
  warnText: '#F5B363',
  infoBg: '#1F2A3D',
  infoText: '#A9C1F2',
  warmBg: '#262B33',
  muteBg: '#2A3038',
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
  let saved: ThemeMode | null = null;
  try {
    saved = (await AsyncStorage.getItem(KEY)) as ThemeMode | null;
  } catch {
    saved = null; // պահոցը հասանելի չէ (օր.՝ որոշ դիտարկիչներում)
  }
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

// «Ինչպես հեռախոսում»՝ հեռախոսի թեման կիրառվում է հաջորդ բացելիս (ոչ թե անմիջապես վերաբեռնելով, որ վերաբեռնումների շղթա չլինի)

export const radius = { sm: 10, md: 14, lg: 18, xl: 24 };

/** Մատչելի (touch) նվազագույն բարձրություն */
export const touch = 44;
