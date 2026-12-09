// Հրավերի հղում (SPEC §84.6). /join?code=123456
//   մուտք գործած՝ միանում է ինքնաբերաբար և բացում այդ տեղը
//   նոր մարդ՝ կոդը պահվում է, գրանցվում է, իսկ մուտքից հետո հավելվածը ինքն է միանում (store.tsx)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';

import { BrandSplash } from '@/components/brand-splash';
import { INVITE_KEY, joinedText } from '@/lib/invites';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Button, Card, Screen, styles } from '@/lib/ui';

export default function Join() {
  const { code = '' } = useLocalSearchParams<{ code?: string }>();
  const { ready, userEmail, session, joinByCode } = useStore();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const started = useRef(false);
  const logged = !!userEmail && !!session;

  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    if (!logged) {
      AsyncStorage.setItem(INVITE_KEY, code);
      return;
    }
    joinByCode(code).then((r) => {
      setMsg(r.info ? { ok: true, text: joinedText(r.info) } : { ok: false, text: r.error ?? 'Չստացվեց' });
      if (r.info) setTimeout(() => router.replace('/'), 1500);
    });
  }, [ready, logged, code, joinByCode]);

  if (!ready) return <BrandSplash />;
  if (!logged) return <Redirect href={`/signup?code=${encodeURIComponent(code)}`} />;
  return (
    <Screen>
      <View style={{ flex: 1, justifyContent: 'center' }}>
        <Card style={{ gap: 12 }}>
          <Text style={[styles.strong, { fontSize: 18 }]}>🔑 Հրավեր · {code}</Text>
          {msg ? (
            <Text style={{ color: msg.ok ? colors.primaryText : colors.danger, fontWeight: '700', fontSize: 16 }}>{msg.ok ? '' : '⚠ '}{msg.text}</Text>
          ) : (
            <Text style={styles.muted}>Միանում է…</Text>
          )}
          {msg && !msg.ok ? <Button label="Գլխավոր էջ" onPress={() => router.replace('/')} /> : null}
        </Card>
      </View>
    </Screen>
  );
}
