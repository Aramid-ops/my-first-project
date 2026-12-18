// Գաղտնաբառի վերականգնում (SPEC §49). նամակի հղումը բացում է այս էջը՝ #access_token…&type=recovery
// → նիստը վերականգնվում է → մարդը գրում է նոր գաղտնաբառը → գնում է իր գլխավոր էջ
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { ArrowGo, AuthField, AuthTitle, authErr, authOk, authText, GhostButton, GlassCard } from '@/components/auth-kit';
import { Screen } from '@/lib/ui';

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
    if (pw.length < 8) return setError(t('Գաղտնաբառը՝ առնվազն 8 նիշ'));
    if (pw !== pw2) return setError(t('Գաղտնաբառերը չեն համընկնում'));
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
      <View style={{ flex: 1, justifyContent: 'center', gap: 20 }}>
        <AuthTitle title={t("Նոր գաղտնաբառ")} sub="Մատակարար" />
        <GlassCard>
          {state === 'checking' ? <Text style={authText}>{t('Ստուգվում է…')}</Text> : null}
          {state === 'bad' ? (
            <>
              <Text style={authText}>{t('Հղումը սխալ է կամ ժամկետն անցել է։ Մուտքի էջում սեղմեք «Մոռացե՞լ եք գաղտնաբառը» և ստացեք նոր նամակ։')}</Text>
              {error ? <Text style={authErr}>{error}</Text> : null}
              <GhostButton label={t("Մուտքի էջ")} onPress={() => router.replace('/')} />
            </>
          ) : null}
          {state === 'ready' ? (
            <>
              <AuthField label={t("Նոր գաղտնաբառ")} value={pw} onChangeText={setPw} secure autoComplete="new-password" />
              <AuthField label={t("Կրկնեք")} value={pw2} onChangeText={setPw2} secure autoComplete="new-password" />
              {error ? <Text style={authErr}>{error}</Text> : null}
              <ArrowGo on={!busy && !!pw && !!pw2} label={t("Պահպանել")} onPress={save} />
            </>
          ) : null}
          {state === 'done' ? (
            <>
              <Text style={authOk}>{t('✓ Գաղտնաբառը փոխված է')}</Text>
              <ArrowGo on label={t("Շարունակել")} onPress={() => router.replace('/')} />
            </>
          ) : null}
        </GlassCard>
      </View>
    </Screen>
  );
}
