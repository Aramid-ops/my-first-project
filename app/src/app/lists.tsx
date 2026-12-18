// SPEC §125. Գլխավոր քարտի չիպերի ցանկերը. պարտքեր (մեծից փոքր), մատակարարներ (բոլոր ճյուղերի), մենեջերներ։
// kind = debts | suppliers | managers; scope = firm (ամբողջ ֆիրման) | mine (իմ գնորդները) | biz (ճյուղերը՝ ids)
import { t } from '@/lib/i18n';
import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Screen, styles, Title } from '@/lib/ui';

type Row = { key: string; title: string; sub?: string; right?: string; warn?: boolean; go?: () => void };

export default function Lists() {
  const { kind, scope, ids } = useLocalSearchParams<{ kind: 'debts' | 'suppliers' | 'managers'; scope: 'firm' | 'mine' | 'biz'; ids?: string }>();
  const { session, employees, shops, firms, links, debts, orders } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const branchIds = (ids ?? '').split(',').filter(Boolean);
  const mine = (shopId: string) => scope !== 'mine' || links.some((l) => l.shopId === shopId && l.firmId === me?.firmId && l.managerId === me?.id);
  const shopName = (id: string) => shops.find((x) => x.id === id)?.name ?? '';
  const firmName = (id: string) => firms.find((x) => x.id === id)?.name ?? '';

  let title = '';
  let rows: Row[] = [];
  if (kind === 'debts' && scope !== 'biz') {
    title = t('💳 Պարտք');
    rows = debts.filter((d) => d.firmId === me?.firmId && d.debt > 0 && mine(d.shopId)).sort((a, b) => b.debt - a.debt)
      .map((d) => ({ key: d.shopId, title: shopName(d.shopId), right: formatAmd(d.debt), warn: true, go: () => router.push(`/firm/shop/${d.shopId}`) }));
  } else if (kind === 'debts') {
    title = t('💳 Պարտք՝ բոլոր ճյուղերի');
    rows = debts.filter((d) => branchIds.includes(d.shopId) && d.debt > 0).sort((a, b) => b.debt - a.debt)
      .map((d) => ({ key: d.shopId + d.firmId, title: firmName(d.firmId), sub: shopName(d.shopId), right: formatAmd(d.debt), warn: true,
        go: session?.kind === 'shop' && session.shopId === d.shopId ? () => router.push(`/shop/debt/${d.firmId}`) : undefined }));
  } else if (kind === 'suppliers') {
    title = t('🏭 Մատակարարներ՝ բոլոր ճյուղերի');
    const act = links.filter((l) => branchIds.includes(l.shopId) && l.status === 'active');
    rows = [...new Set(act.map((l) => l.firmId))].map((f) => {
      const br = act.filter((l) => l.firmId === f).map((l) => shopName(l.shopId));
      const n = orders.filter((o) => o.firmId === f && branchIds.includes(o.shopId)).length;
      return { key: f, title: firmName(f), sub: t('{a} ճյուղ · {b}', { a: br.length, b: br.join(', ') }), right: n ? t('{n} պատվեր', { n }) : undefined, go: () => router.push(`/shop/firm/${f}`) };
    }).sort((a, b) => a.title.localeCompare(b.title));
  } else if (kind === 'managers') {
    title = t('👔 Մենեջերներ');
    rows = employees.filter((e) => e.firmId === me?.firmId && e.role === 'manager' && e.active !== false).map((m) => {
      const n = links.filter((l) => l.firmId === m.firmId && l.managerId === m.id && l.status === 'active').length;
      const wait = orders.filter((o) => o.managerId === m.id && o.status === 'sent').length;
      const debt = debts.filter((d) => d.firmId === m.firmId && links.some((l) => l.shopId === d.shopId && l.firmId === d.firmId && l.managerId === m.id)).reduce((a, d) => a + Math.max(0, d.debt), 0);
      return { key: m.id, title: m.name, sub: `${t('{n} գնորդ', { n })}${wait ? t(' · {n} սպասում է', { n: wait }) : ''}`, right: debt ? formatAmd(debt) : undefined, warn: debt > 0 };
    }).sort((a, b) => a.title.localeCompare(b.title));
  }

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={rows.length ? `${rows.length}` : undefined}>{title}</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 40 }}>
        {!rows.length ? <Text style={styles.muted}>{kind === 'debts' ? t('✓ Պարտք չկա') : t('Դեռ ոչինչ չկա')}</Text> : null}
        {rows.map((r) => (
          <Pressable key={r.key} accessibilityRole={r.go ? 'button' : undefined} disabled={!r.go} onPress={r.go}
            style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.strong}>{r.title}</Text>
              {r.sub ? <Text style={styles.muted} numberOfLines={2}>{r.sub}</Text> : null}
            </View>
            {r.right ? <Text style={{ fontWeight: '400', color: r.warn ? colors.warnText : colors.text }}>{r.right}</Text> : null}
            {r.go ? <Text style={{ color: colors.textMuted }}>›</Text> : null}
          </Pressable>
        ))}
      </ScrollView>
    </Screen>
  );
}
