// §211, §212 («Վճարել եմ»՝ «💳 վճարել» թույլտվությամբ). Գնորդի բիզնեսի հաշվետար. պարտքերը բոլոր կետերի և մատակարարների, սեղմելիս՝ քաղվածք (ամիս/ամսաթվեր, Excel)
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { DebtStatement } from '@/components/debt-statement';
import { PayForm } from '@/components/pay-form';
import { PageHead, StatRow, thin, big, head } from '@/components/thin';
import { formatAmd } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Screen, styles } from '@/lib/ui';

type Place = { id: string; name: string; pay: boolean };
type Biz = { places: { id: string; name: string }[]; my_perms?: string[] | null; role?: string };

export default function BizDebts() {
  const { session, debts, firms } = useStore();
  const [places, setPlaces] = useState<Place[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [paying, setPaying] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ key: string; text: string } | null>(null);
  useEffect(() => {
    supabase.rpc('my_businesses').then(({ data }) => setPlaces(((data ?? []) as Biz[]).flatMap((b) =>
      b.places.map((p) => ({ ...p, pay: b.role === 'owner' || !!b.my_perms?.includes('pay') })))));
  }, []);
  if (session?.kind !== 'biz') return <Redirect href="/" />;
  const total = debts.reduce((s, d) => s + d.debt, 0);
  const overdue = debts.reduce((s, d) => s + (d.overdue ?? 0), 0);
  const byPlace = places.map((p) => ({ p, rows: debts.filter((d) => d.shopId === p.id && (d.debt || d.pending)) })).filter((x) => x.rows.length);

  return (
    <Screen>
      <PageHead title={t('Հաշիվներ')} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <StatRow side="shop" items={[
          { value: formatAmd(total), label: t('ընդհանուր պարտք') },
          { value: formatAmd(overdue), label: t('ժամկետանց'), color: overdue > 0 ? colors.warnText : undefined },
        ]} />
        {!byPlace.length ? <Text style={styles.muted}>{t('Պարտքեր չկան (կամ տնօրենը չի տվել «💳 պարտքեր» թույլտվությունը)')}</Text> : null}
        {byPlace.map(({ p, rows }) => (
          <Card key={p.id} style={{ ...thin(), gap: 8 }}>
            <Text style={head()}>{`🏪 ${p.name}`}</Text>
            {rows.map((d) => {
              const key = `${d.shopId}-${d.firmId}`;
              const firm = firms.find((f) => f.id === d.firmId);
              return (
                <View key={key} style={{ gap: 8 }}>
                  <Pressable accessibilityRole="button" onPress={() => setOpen(open === key ? null : key)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text style={[styles.body, { flex: 1 }]} numberOfLines={1}>{firm?.name ?? '—'}</Text>
                    <Text style={[big(), { fontSize: 17, color: (d.overdue ?? 0) > 0 ? colors.warnText : colors.text }]}>{formatAmd(d.debt)}</Text>
                    <Text style={styles.muted}>{open === key ? '⌃' : '›'}</Text>
                  </Pressable>
                  {open === key ? <DebtStatement shopId={d.shopId} firmId={d.firmId} side="shop" name={firm?.name ?? ''} /> : null}
                  {d.pending ? <Text style={styles.muted}>{t('⏳ Սպասում է մատակարարի հաստատման՝ {sum}', { sum: formatAmd(d.pending) })}</Text> : null}
                  {msg?.key === key ? <Text style={{ color: colors.primaryText }}>{msg.text}</Text> : null}
                  {!p.pay ? null : paying === key ? (
                    <PayForm shopId={d.shopId} firmId={d.firmId} firmName={firm?.name ?? ''} max={Math.max(0, Math.floor(d.debt - (d.pending ?? 0)))}
                      onCancel={() => setPaying(null)} onDone={(text, ok) => { setMsg({ key, text }); if (ok) setPaying(null); }} />
                  ) : d.debt - (d.pending ?? 0) >= 1 ? (
                    <Button kind="outline" label={t('Վճարել եմ')} onPress={() => { setMsg(null); setPaying(key); }} />
                  ) : null}
                </View>
              );
            })}
          </Card>
        ))}
      </ScrollView>
    </Screen>
  );
}
