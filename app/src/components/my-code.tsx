// Իմ նույնականացման կոդը (P-…) և խանութի/ֆիրմայի կոդը — SPEC §39
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Card, styles } from '@/lib/ui';

export function useMyCode() {
  const [code, setCode] = useState<string | null>(null);
  useEffect(() => {
    supabase.from('user_codes').select('code').maybeSingle().then(({ data }) => setCode(data?.code ?? null));
  }, []);
  return code;
}

/** Կոդը մեծ տառերով + «Կիսվել» (կամ պատճենել). title + hint՝ ինչի համար է կոդը (SPEC §80) */
export function MyCodeCard({ code, label, hint, big }: { code: string | null | undefined; label?: string; hint?: string; big?: boolean }) {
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
    <View style={{ gap: 6 }}>
      {label ? <Text style={styles.strong}>{label}</Text> : null}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Text selectable style={{ flex: 1, fontSize: big ? 30 : 22, fontWeight: '800', letterSpacing: 2, color: colors.text, textAlign: big ? 'center' : 'left',
          paddingVertical: big ? 12 : 0, borderRadius: radius.lg, borderWidth: big ? 1 : 0, borderStyle: 'dashed', borderColor: colors.borderStrong }}>{code}</Text>
        {!big ? (
          <Pressable accessibilityRole="button" accessibilityLabel={`Կիսվել կոդով ${code}`} onPress={send} hitSlop={8}>
            {done ? <Text style={{ color: colors.primaryText, fontWeight: '700' }}>✓</Text> : <AppIcon emoji="📤" size={22} />}
          </Pressable>
        ) : null}
      </View>
      {hint ? <Text style={styles.muted}>{hint}</Text> : null}
      {big ? (
        <Pressable accessibilityRole="button" onPress={send} style={{ minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[styles.strong, { color: colors.text }]}>{done ? '✓ Պատճենվեց' : 'Ուղարկել կոդս'}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** 🪪 Իմ կոդերը՝ վայրի (խանութ/պահեստ/ֆիրմա) և անձնական, ամեն մեկը՝ ինչի համար է */
export function MyCodes() {
  const { session, shops, firms, employees } = useStore();
  const personal = useMyCode();
  const shop = session?.kind === 'shop' ? shops.find((x) => x.id === session.shopId) : undefined;
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const firm = me ? firms.find((f) => f.id === me.firmId) : undefined;
  const whose = shop ? (shop.isWarehouse ? 'պահեստինը' : 'խանութինը') : firm ? 'ֆիրմայինը' : '';
  return (
    <Card style={{ gap: 14 }}>
      <Text style={[styles.strong, { fontSize: 17 }]}>Իմ կոդերը</Text>
      {shop ? (
        <MyCodeCard code={shop.code} label={`${shop.isWarehouse ? '📦 Պահեստի' : '🏪 Խանութի'} կոդ · ${shop.name}`}
          hint={`Ձեր ${shop.isWarehouse ? 'պահեստի' : 'խանութի'} կոդն է։ Տվեք մատակարարին, որ ձեզ գտնի և առաջարկ ուղարկի։`} />
      ) : null}
      {firm ? <MyCodeCard code={firm.code} label={`🏭 Ֆիրմայի կոդ · ${firm.name}`} hint="Ձեր ֆիրմայի կոդն է։ Տվեք խանութին, որ ձեզ գտնի և միանա։" /> : null}
      <MyCodeCard code={personal} label="👤 Ձեր անձնական կոդ"
        hint={`Սա միայն ձերն է${whose ? ` (ոչ թե ${whose})` : ''}։ Տվեք ֆիրմայի ղեկավարին կամ մենեջերին, որ ձեզ գտնի և հրավիրի աշխատանքի։`} />
    </Card>
  );
}
