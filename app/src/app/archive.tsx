// 🗄 Արխիվ (SPEC §55, մաս 2). ինչ է արխիվացված, վերականգնել, ջնջել
// Ձեռքով ջնջել՝ 30 օրից հետո, ինքնաբերաբար (purge_archive)՝ 90 օր հետո (SPEC §180)
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { CodeConfirm, type ArchiveKind } from '@/components/archive-kit';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Screen, styles, Title } from '@/lib/ui';
import {  head, thin } from '@/components/thin';
import { HelpBox } from '@/components/guide';

type Row = { id: string; kind: ArchiveKind; label: string; firm_id: string | null; archived_at: string };

const DAY = 86400000;
const fmt = (d: Date) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
const kindName: Record<ArchiveKind, string> = { product: '🛒 Ապրանք', link: '👋 Մատակարար', staff: '👤 Աշխատող', warehouse: '📦 Պահեստ', shop: '🏪 Գնորդ', employee: '👤 Աշխատող' };

export default function Archive() {
  const { session, sync } = useStore();
  const [rows, setRows] = useState<Row[] | null>(null);
  const [del, setDel] = useState<Row | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [now] = useState(() => Date.now());
  const isAdmin = session?.kind === 'employee' && session.role === 'admin';

  const load = useCallback(async () => {
    const { data } = await supabase.from('archive_items').select('id, kind, label, firm_id, archived_at').is('deleted_at', null).order('archived_at', { ascending: false });
    setRows((data ?? []) as Row[]);
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);
  if (!session) return <Redirect href="/" />;
  const delLines = [t('Վերականգնել այլևս հնարավոր չի լինի')];
  if (del && del.firm_id) delLines.push(t('Հին պատվերներում անունը կմնա (պատմություն)'));
  const delTitle = del ? t('🗑 Ջնջել՝ {a}', { a: del.label }) : '';

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t("Թաքցված է, կարելի է վերականգնել")}>{t('🗄 Արխիվ')}</Title>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 32 }}>
        <HelpBox id="archive" />
        {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
        {rows === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
        {rows && !rows.length ? <Text style={styles.muted}>{t('Արխիվը դատարկ է')}</Text> : null}
        {(rows ?? []).map((r) => {
          const at = new Date(r.archived_at);
          const firm = !!r.firm_id;
          const canDeleteAt = new Date(at.getTime() + 30 * DAY);
          const purgeAt = new Date(at); purgeAt.setMonth(purgeAt.getMonth() + 6);
          const canDelete = firm ? isAdmin && now >= canDeleteAt.getTime() : true;
          return (
            <View key={r.id} style={[thin(), { gap: 8 }]}>
              <Text style={styles.muted}>{t(kindName[r.kind])} · {t('արխիվացված {d}', { d: fmt(at) })}</Text>
              <Text style={head()}>{r.label}</Text>
              <Text style={styles.muted}>
                {firm
                  ? isAdmin
                    ? canDelete ? t('Կարող եք ջնջել') : t('Ջնջել՝ {a}-ից (30 օր հետո)', { a: fmt(canDeleteAt) })
                    : t('Ֆիրմայի պատմություն է. ջնջել կարող է միայն ղեկավարը')
                  : t('Ինքնիրեն կջնջվի {a}', { a: fmt(purgeAt) })}
              </Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button kind="outline" label={t("↩️ Վերականգնել")} style={{ flex: 1 }} onPress={async () => {
                  setErr(null);
                  const { error } = await supabase.rpc('restore_item', { p_id: r.id });
                  if (error) return setErr(error.message);
                  sync();
                  load();
                }} />
                {canDelete ? <Button kind="dark" label={t("🗑 Ջնջել")} style={{ flex: 1 }} onPress={() => setDel(r)} /> : null}
              </View>
            </View>
          );
        })}
      </ScrollView>
      <CodeConfirm open={!!del} title={delTitle} action={t("Ջնջել ընդմիշտ")} onClose={() => setDel(null)}
        lines={delLines}
        onConfirm={async (code) => {
          if (!del) return null;
          const { error } = await supabase.rpc('delete_item', { p_id: del.id, p_code: code });
          if (error) return error.message;
          load();
          return null;
        }} />
    </Screen>
  );
}
