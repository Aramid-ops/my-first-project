// Իմ նույնականացման կոդը (P-…) և գնորդի/ֆիրմայի կոդը — SPEC §39
import { t } from '@/lib/i18n';
import * as Clipboard from 'expo-clipboard';
import { useEffect, useState } from 'react';
import { Pressable, Share, Text, View } from 'react-native';

import { AppIcon } from '@/components/app-icon';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Card, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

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
    const text = t('Իմ կոդը «Մատակարար»-ում՝ {code}', { code });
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
        <Text selectable style={{ flex: 1, fontSize: big ? 32 : 26, fontWeight: '300', letterSpacing: 3, color: colors.text, textAlign: big ? 'center' : 'left',
          paddingVertical: big ? 12 : 0, borderRadius: radius.lg, borderWidth: big ? 1 : 0, borderStyle: 'dashed', borderColor: colors.borderStrong }}>{code}</Text>
        {!big ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t('Կիսվել կոդով {code}', { code })} onPress={send} hitSlop={8}>
            {done ? <Text style={{ color: colors.primaryText, fontWeight: '400' }}>✓</Text> : <AppIcon emoji="📤" size={22} />}
          </Pressable>
        ) : null}
      </View>
      {hint ? <Text style={styles.muted}>{hint}</Text> : null}
      {big ? (
        <Pressable accessibilityRole="button" onPress={send} style={{ minHeight: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={[styles.strong, { color: colors.text }]}>{done ? t('✓ Պատճենվեց') : t('Ուղարկել կոդս')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/** 🪪 Իմ կոդերը՝ վայրի (գնորդ/պահեստ/ֆիրմա) և անձնական, ամեն մեկը՝ ինչի համար է */
export function MyCodes() {
  const { session, shops, firms, employees, myPlaces } = useStore();
  const personal = useMyCode();
  const shop = session?.kind === 'shop' ? shops.find((x) => x.id === session.shopId) : undefined;
  // §111. մի քանի տեղ ունեցողին՝ բոլոր տեղերի կոդերը միասին (գնորդ, պահեստ)
  const places = shop ? [shop, ...myPlaces.filter((id) => id !== shop.id).map((id) => shops.find((x) => x.id === id)).filter((x) => !!x)] : [];
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const firm = me ? firms.find((f) => f.id === me.firmId) : undefined;
  return (
    <Card style={{ ...thin(), gap: 14 }}>
      <Text style={head()}>{t('Իմ կոդերը')}</Text>
      {places.map((p) => (
        <MyCodeCard key={p.id} code={p.code} label={`${p.isWarehouse ? t('📦 Պահեստ') : t('🏪 Գնորդ')} · ${p.name}`} />
      ))}
      {firm ? <MyCodeCard code={firm.code} label={`${t('Ֆիրմա')} · ${firm.name}`} /> : null}
      <MyCodeCard code={personal} label={t("Անձնական")} />
      <Text style={styles.muted}>{firm ? t('Ֆիրմայի կոդը տվեք գնորդին, որ ձեզ գտնի։ ') : places.length ? t('Տեղի կոդը տվեք մատակարարին, որ ձեզ գտնի։ ') : ''}{t('Անձնականը՝ ղեկավարին, որ հրավիրի աշխատանքի։')}</Text>
    </Card>
  );
}
