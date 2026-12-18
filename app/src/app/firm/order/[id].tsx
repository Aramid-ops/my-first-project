// §103. Ֆիրմայի կողմում պատվերի դիտում (միայն կարդալ). ապրանք, քանակ, գին, ընդամենը, ով/երբ։
// Բացվում է Հաշվետվությունից, Մատյանից և ծանուցումից. տվյալները՝ սերվերից, որ հին պատվերներն էլ բացվեն
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { staffKind } from '@/lib/flow';
import { formatAmd, formatDayTime } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { shopStatusLabel, type OrderStatus } from '@/lib/types';
import { Card, Pill, Screen, styles, Title } from '@/lib/ui';

type Item = { id: string; qty: number; sent_qty: number | null; actual_qty: number | null; price: number | null; final_price: number | null; products: { name: string; unit: string } | null };
type Full = {
  id: string; order_no: number; status: OrderStatus; created_at: string; invoice_number: string | null; shops: { name: string } | null;
  order_items: Item[]; order_events: { id: number; actor_name: string; text: string; at: string }[];
};

export default function FirmOrder() {
  const { session, employees } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  // §74. վարորդը և պահեստի աշխատողը գումարներ չեն տեսնում
  const money = !!me && me.role !== 'driver' && staffKind(me.department) !== 'warehouse';
  const { id } = useLocalSearchParams<{ id: string }>();
  const [o, setO] = useState<Full | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    supabase
      .from('orders')
      .select('id, order_no, status, created_at, invoice_number, shops(name), order_items(id, qty, sent_qty, actual_qty, price, final_price, products!order_items_product_id_fkey(name, unit)), order_events(id, actor_name, text, at)')
      .eq('id', id)
      .maybeSingle()
      .then(({ data }) => live && setO((data as unknown as Full) ?? null));
    return () => {
      live = false;
    };
  }, [id]);
  if (session?.kind !== 'employee') return <Redirect href="/" />;

  const qty = (i: Item) => Number(i.actual_qty ?? i.sent_qty ?? i.qty);
  const price = (i: Item) => Number(i.final_price ?? i.price ?? 0);
  const total = o ? o.order_items.reduce((s, i) => s + qty(i) * price(i), 0) : 0;
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={o ? `№ ${o.order_no} · ${formatDayTime(o.created_at)}` : undefined}>🧾 {o?.shops?.name ?? t('Պատվեր')}</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        {o === undefined ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
        {o === null ? <Text style={styles.muted}>{t('Պատվերը չի գտնվել')}</Text> : null}
        {o ? (
          <>
            <View style={{ flexDirection: 'row' }}>
              <Pill text={o.status === 'delivered' ? t('✓ Առաքված') : shopStatusLabel[o.status]} tone={o.status === 'delivered' ? 'ok' : 'warn'} />
            </View>
            <Card style={{ gap: 6 }}>
              {o.order_items.map((i) => (
                <View key={i.id} style={{ flexDirection: 'row', gap: 8 }}>
                  <Text style={[styles.body, { flex: 1 }]}>{i.products?.name}</Text>
                  <Text style={styles.body}>{+qty(i).toFixed(3)} {t(i.products?.unit ?? '')}{money ? ` × ${formatAmd(price(i)).replace(' ֏', '')}` : ''}</Text>
                </View>
              ))}
              {money ? (
                <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6 }}>
                  <Text style={[styles.strong, { flex: 1 }]}>{t('Ընդամենը')}</Text>
                  <Text style={styles.strong}>{formatAmd(total)}</Text>
                </View>
              ) : null}
            </Card>
            <Card style={{ gap: 4 }}>
              <Text style={head()}>{t('Ով և երբ')}</Text>
              {[...o.order_events].sort((a, b) => a.at.localeCompare(b.at)).map((e) => (
                <Text key={e.id} style={styles.muted}>{formatDayTime(e.at)} · {e.actor_name}՝ {e.text}</Text>
              ))}
              {o.invoice_number ? <Text style={styles.muted}>{t('🧾 Ֆակտուրա № {a}', { a: o.invoice_number })}</Text> : null}
            </Card>
            <Text style={[styles.muted, { textAlign: 'center' }]}>{t('Միայն դիտել')}</Text>
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
