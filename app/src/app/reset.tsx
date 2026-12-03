// Գաղտնաբառի վերականգնում (SPEC §49). նամակի հղումը բացում է այս էջը՝ #access_token…&type=recovery
// → նիստը վերականգնվում է → մարդը գրում է նոր գաղտնաբառը → գնում է իր գլխավոր էջ
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Field, Screen, styles } from '@/lib/ui';

/** Հղման #… մասից՝ access_token, refresh_token, type կամ error_description */
const readHash = (): Record<string, string> => {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return {};
  return Object.fromEntries(new URLSearchParams(window.location.hash.replace(/^#/, '')));
};

export default function ResetPassword() {
  const { reload } = useStore();
  const [hash] = useState(readHash);
  const hasToken = !!(hash.access_token && hash.refresh_token);
  const [state, setState] = useState<'checking' | 'ready' | 'bad' | 'done'>(hasToken ? 'checking' : 'bad');
  const [error, setError] = useState<string | null>(hash.error_description?.replace(/\+/g, ' ') ?? null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!hasToken) return;
    supabase.auth.setSession({ access_token: hash.access_token, refresh_token: hash.refresh_token }).then(({ error: e }) => {
      // հղումը մեկ անգամյա է. մաքրում ենք հասցեից, որ էջը թարմացնելիս token-ը չերևա
      if (typeof window !== 'undefined') window.history.replaceState(null, '', window.location.pathname);
      setState(e ? 'bad' : 'ready');
    });
  }, [hasToken, hash]);

  const save = async () => {
    if (pw.length < 8) return setError('Գաղտնաբառը՝ առնվազն 8 նիշ');
    if (pw !== pw2) return setError('Գաղտնաբառերը չեն համընկնում');
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.auth.updateUser({ password: pw });
    setBusy(false);
    if (e) return setError(e.message);
    setState('done');
    await reload();
  };

  return (
    <Screen bg={colors.dark}>
      {/* բորդո ֆոն (SPEC §50). ժամ/մարտկոց՝ սպիտակ */}
      <StatusBar style="light" />
      <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
        <View style={{ gap: 2 }}>
          <Text style={{ color: colors.onDarkMuted, fontSize: 14 }}>Մատակարար</Text>
          <Text style={{ color: '#FFFFFF', fontSize: 26, fontWeight: '800' }}>🔑 Նոր գաղտնաբառ</Text>
        </View>
        <Card style={{ gap: 12 }}>
          {state === 'checking' ? <Text style={styles.muted}>Ստուգվում է…</Text> : null}
          {state === 'bad' ? (
            <>
              <Text style={styles.body}>Հղումը սխալ է կամ ժամկետն անցել է։ Մուտքի էջում սեղմեք «Մոռացե՞լ եք գաղտնաբառը» և ստացեք նոր նամակ։</Text>
              {error ? <Text style={styles.muted}>{error}</Text> : null}
              <Button label="Մուտքի էջ" onPress={() => router.replace('/')} />
            </>
          ) : null}
          {state === 'ready' ? (
            <>
              <Field label="Նոր գաղտնաբառ" value={pw} onChangeText={setPw} secure />
              <Field label="Կրկնեք" value={pw2} onChangeText={setPw2} secure />
              {error ? <Text style={{ color: colors.warnText }}>{error}</Text> : null}
              <Button label={busy ? 'Պահվում է…' : '✓ Պահպանել'} disabled={busy || !pw || !pw2} onPress={save} />
            </>
          ) : null}
          {state === 'done' ? (
            <>
              <Text style={[styles.body, { color: colors.primaryText }]}>✓ Գաղտնաբառը փոխված է</Text>
              <Button label="Շարունակել →" onPress={() => router.replace('/')} />
            </>
          ) : null}
        </Card>
      </View>
    </Screen>
  );
}
