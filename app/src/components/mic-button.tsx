// §155. 🎤 Թելադրել. ձայնը → տեքստ (հեռախոսի ներքին ճանաչում, hy-AM)։ Ձայնը չենք պահում։
// Սեղմել → լսում է (🔴), խոսքը ավելանում է դաշտի տեքստին, կրկին սեղմել → կանգ։
// Ճանաչում չկա (հին APK, iPhone-ի հայերեն և այլն)՝ կոճակը չի երևում։
import { t } from '@/lib/i18n';
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from 'expo-speech-recognition';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { colors } from '@/lib/theme';

/** §156. «Ուղարկել»-ից առաջ՝ կանգնեցնել թելադրումը, որ ուշացած տեքստը նորից չլցվի դաշտ */
let cancelActive: (() => void) | null = null;
export function stopDictation() {
  cancelActive?.();
}

function available() {
  try {
    return ExpoSpeechRecognitionModule.isRecognitionAvailable();
  } catch {
    return false; // մոդուլը չկա (հին build)
  }
}

export function MicButton({ value, onText, size = 44 }: { value: string; onText: (t: string) => void; size?: number }) {
  const [ok] = useState(available);
  const [on, setOn] = useState(false);
  const [err, setErr] = useState(false);
  const base = useRef('');
  // մի էկրանում մի քանի 🎤 կարող է լինել. իրադարձությունները՝ միայն սեղմվածին
  const mine = useRef(false);
  const cancel = () => {
    if (!mine.current) return;
    mine.current = false;
    cancelActive = null;
    setOn(false);
    try { ExpoSpeechRecognitionModule.abort(); } catch { /* արդեն կանգնած է */ }
  };

  useSpeechRecognitionEvent('result', (e) => {
    if (!mine.current) return;
    const said = e.results[0]?.transcript ?? '';
    onText(`${base.current}${base.current && said ? ' ' : ''}${said}`);
  });
  useSpeechRecognitionEvent('end', () => {
    if (!mine.current) return;
    mine.current = false;
    cancelActive = null;
    setOn(false);
  });
  useSpeechRecognitionEvent('error', () => {
    if (mine.current) setErr(true);
  });
  useEffect(() => () => cancel(), []);

  if (!ok) return null;
  const toggle = async () => {
    if (on) return ExpoSpeechRecognitionModule.stop();
    setErr(false);
    const p = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
    if (!p.granted) return setErr(true);
    base.current = value.trim();
    cancelActive?.();
    mine.current = true;
    cancelActive = cancel;
    setOn(true);
    ExpoSpeechRecognitionModule.start({ lang: 'hy-AM', interimResults: true, continuous: false, addsPunctuation: true });
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={on ? t('Կանգնեցնել թելադրումը') : t('Թելադրել')} accessibilityState={{ selected: on }} onPress={toggle} hitSlop={6}
      style={{ width: size, height: size, borderRadius: size / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 1,
        borderColor: on ? colors.danger : err ? colors.warnText : colors.borderStrong, backgroundColor: on ? colors.danger : colors.card }}>
      <Text style={{ fontSize: size * 0.42 }}>{on ? '⏹' : '🎤'}</Text>
    </Pressable>
  );
}
