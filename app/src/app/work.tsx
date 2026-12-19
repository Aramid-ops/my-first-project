// 💼 Աշխատանք — որոնում գնորդի/ֆիրմայի անունով կամ կոդով, մարդ՝ միայն ճշգրիտ P- կոդով → չաթ (SPEC §39)
// + 🔑 Հրավերի կոդ և «Իմ կոդերը»՝ բացատրությամբ (SPEC §80), §218 «🔍 Գտնել վարորդ» (տնօրեն, մենեջեր)
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { RowCard } from '@/components/home-kit';
import { InviteCodeCard } from '@/components/invite-button';
import { MyCodes } from '@/components/my-code';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Card, Field, Screen, styles, Title } from '@/lib/ui';
import { useStore } from '@/lib/store';

type Row = { kind: 'shop' | 'firm' | 'person'; id: string; name: string; subtitle: string | null; code: string | null };
const icon = { shop: '🏪', firm: '🏢', person: '👤' };

export default function Work() {
  const { session, employees } = useStore(); // §205. թեմա/լեզու փոխելիս՝ վերանկարվի
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  // հղումով (?invite=123456)՝ կոդը դաշտում, միանում է ինքնաբերաբար (SPEC §94)
  const { invite } = useLocalSearchParams<{ invite?: string | string[] }>();
  const [q, setQ] = useState(String((Array.isArray(invite) ? invite[0] : invite) ?? '').replace(/\D/g, '').slice(0, 6));
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const t = q.trim();
    if (t.length < 2 || /^\d{6}$/.test(t)) return;   // 6 թիվ՝ հրավերի կոդ
    let stale = false;
    const h = setTimeout(async () => {
      const { data, error: e } = await supabase.rpc('work_search', { q: t });
      if (stale) return; // ավելի նոր հարցում կա
      setRows((data ?? []) as Row[]);
      setError(e ? e.message : null);
    }, 300);
    return () => {
      stale = true;
      clearTimeout(h);
    };
  }, [q]);
  const open = async (r: Row) => {
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase.rpc('work_open_chat', { p_kind: r.kind, p_id: r.id, p_code: r.kind === 'person' ? r.code : null });
    setBusy(false);
    if (e) setError(e.message);
    else router.push(`/chat/${data}`);
  };
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t("Գտնել գնորդ, ֆիրմա կամ մարդ")}>{t('💼 Աշխատանք')}</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <Field label={t("🔑 Կոդ կամ անուն")} value={q} onChangeText={setQ} placeholder={t("օր.՝ 123456, P-48213, F-30566, Կետ")} />
        <Text style={[styles.muted, { fontSize: 13 }]}>{t('Կոդերը՝')} <Text style={styles.strong}>{t('6 թիվ')}</Text> {t('հրավեր ·')} <Text style={styles.strong}>S-</Text> {t('գնորդ ·')} <Text style={styles.strong}>F-</Text> {t('ֆիրմա ·')} <Text style={styles.strong}>W-</Text> {t('պահեստ ·')} <Text style={styles.strong}>P-</Text> {t('մարդ')}</Text>
        {/^\d{6}$/.test(q.trim()) ? <InviteCodeCard value={q.trim()} /> : null}
        {error ? <Text style={{ color: colors.warnText }}>{error}</Text> : null}
        {/^\d{6}$/.test(q.trim()) ? null : q.trim().length >= 2 && rows.length ? (
          <Card style={{ padding: 0 }}>
            {rows.map((r, i) => (
              <Pressable key={`${r.kind}-${r.id}`} accessibilityRole="button" accessibilityLabel={t('Գրել՝ {a}', { a: r.name })} disabled={busy} onPress={() => open(r)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderTopWidth: i ? 1 : 0, borderTopColor: colors.border }}>
                <Text style={{ fontSize: 22 }}>{icon[r.kind]}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong}>{r.name}{r.subtitle ? <Text style={styles.muted}> · {r.subtitle}</Text> : null}</Text>
                  {r.code ? <Text style={styles.muted}>{r.code}</Text> : null}
                </View>
                <Text style={{ fontSize: 18 }}>💬</Text>
              </Pressable>
            ))}
          </Card>
        ) : (
          <Text style={styles.muted}>
            {q.trim().length >= 2 ? t('Ոչինչ չգտնվեց։ ') : ''}{t('Մարդուն կարելի է գտնել միայն իր ճշգրիտ կոդով (P-…), որ անձնական տվյալները պաշտպանված լինեն։')}
          </Text>
        )}
        {me?.role === 'admin' || me?.role === 'manager' ? (
          <RowCard title={t('🔍 Գտնել վարորդ')} sub={t('Վարորդներ, որոնք փնտրում են աշխատանք')} onPress={() => router.push('/firm/drivers')} />
        ) : null}
        <MyCodes />
      </ScrollView>
    </Screen>
  );
}
