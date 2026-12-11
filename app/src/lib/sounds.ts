// §128. Ձայներ (անջատվում են «👤 Ես» → «🔊 Ձայներ»)։ Հեռախոսի անձայն ռեժիմում չեն հնչում։
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';

const KEY = 'sounds';

export const soundsOn = async () => (await AsyncStorage.getItem(KEY).catch(() => null)) !== 'off';
export const setSoundsOn = (on: boolean) => AsyncStorage.setItem(KEY, on ? 'on' : 'off').catch(() => {});

/** 2-րդ դիրքի անիմացիայի ձայնը (վուշ → թուխկ → դզինգ)՝ անիմացիայի հետ համաժամ, ~4,6 վ */
export async function playLevelUp() {
  if (!(await soundsOn())) return;
  try {
    await setAudioModeAsync({ playsInSilentMode: false });
    const p = createAudioPlayer(require('../../assets/sounds/levelup.m4a'));
    p.play();
    setTimeout(() => p.remove(), 6000);
  } catch {
    // ձայնը պարտադիր չէ
  }
}
