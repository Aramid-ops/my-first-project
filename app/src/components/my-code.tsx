// Իմ նույնականացման կոդը (P-…) և խանութի/ֆիրմայի կոդը — SPEC §39
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

export function useMyCode() {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    supabase.from('user_codes').select('code').maybeSingle().then(({ data }) => setCode(data?.code ?? null));
  }, []);
  return code;
}

/** Կոդը մեծ տառերով + «📤 Ուղարկել» (կամ պատճենել) */
export function MyCodeCard({ code, label = 'Ձեր կոդը', big }: { code: string | null | undefined; label?: string; big?: boolean }) {
  const [done, setDone] = useState(false);
  if (!code) return null;
  const send = async () => {
    const text = `Իմ կոդը «Մատակարար»-ում՝ ${code}`;
    try {
      await Share.share({ message: text });
    } catch {
      await Clipboard.setStringAsync(code);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    }
  };
  return (
    <View style={{ gap: 8 }}>
      <Text style={styles.muted}>{label}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text selectable style={{ flex: 1, fontSize: big ? 30 : 20, fontWeight: '800', letterSpacing: 2, color: colors.text, textAlign: big ? 'center' : 'left',
          paddingVertical: big ? 12 : 0, borderRadius: radius.lg, borderWidth: big ? 1 : 0, borderStyle: 'dashed', borderColor: colors.borderStrong }}>{code}</Text>
        {!big ? (
          <Pressable accessibilityRole="button" accessibilityLabel="Ուղարկել կոդը" onPress={send} hitSlop={8}>
            <Text style={{ fontSize: 18 }}>{done ? '✓' : '📤'}</Text>
          </Pressable>
        ) : null}
      </View>
      {big ? (
        <Pressable accessibilityRole="button" onPress={send} style={{ minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[styles.strong, { color: colors.text }]}>{done ? '✓ Պատճենվեց' : '📤 Ուղարկել կոդս'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
