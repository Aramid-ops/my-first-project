// SPEC §73. 📣 Գովազդ. բալանս, միացում 7/14/30 օրով, լիցքավորում բանկով, պատմություն։
// Գովազդվող ֆիրման «Բոլոր մատակարարները» ցանկում և որոնման մեջ երևում է առաջինը (նշան չկա)։
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { AD_DAYS, netOf, useAdSettings } from '@/lib/ads';
import { company } from '@/lib/company';
import { formatAmd, toISODate } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Chips, CopyRow, Field, Screen, styles, Title } from '@/lib/ui';
import { HelpBox } from '@/components/guide';

type Move = { id: string; delta: number; reason: 'activation' | 'topup' | 'ad'; days: number | null; created_at: string };
type Topup = { id: string; amount: number; status: 'pending' | 'approved' | 'rejected'; created_at: string };

const reasonLabel: Record<Move['reason'], string> = { activation: '🏦 Ակտիվացում', topup: '🏦 Լիցքավորում', ad: '📣 Գովազդ' };
const fmtDate = (d: string) => d.slice(0, 10).split('-').reverse().join('.');

function confirm(text: string): Promise<boolean> {
  if (Platform.OS === 'web') return Promise.resolve(window.confirm(text));
  return new Promise((ok) => Alert.alert('📣 Գովազդ', text, [{ text: 'Ոչ', style: 'cancel', onPress: () => ok(false) }, { text: 'Այո', onPress: () => ok(true) }]));
}

export default function Ads() {
  const { session, employees, firms, sync } = useStore();
  const ads = useAdSettings();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const firm = me ? firms.find((f) => f.id === me.firmId) : undefined;
  const [balance, setBalance] = useState<number | null>(null);
  const [moves, setMoves] = useState<Move[]>([]);
  const [topups, setTopups] = useState<Topup[]>([]);
  const [days, setDays] = useState<'7' | '14' | '30'>('7');
  const [amount, setAmount] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const firmId = firm?.id;

  const load = useCallback(async () => {
    if (!firmId) return;
    const [{ data: b }, { data: m }, { data: t }] = await Promise.all([
      supabase.rpc('ad_balance', { p_firm: firmId }),
      supabase.from('ad_moves').select('id, delta, reason, days, created_at').eq('firm_id', firmId).order('created_at', { ascending: false }).limit(30),
      supabase.from('ad_topups').select('id, amount, status, created_at').eq('firm_id', firmId).order('created_at', { ascending: false }).limit(5),
    ]);
    setBalance(Number(b ?? 0));
    setMoves((m ?? []) as Move[]);
    setTopups((t ?? []) as Topup[]);
  }, [firmId]);
  useEffect(() => {
    load();
  }, [load]);

  if (!me || me.role !== 'admin' || !firm) return <Redirect href="/" />;

  const today = toISODate(new Date());
  const activeTill = firm.featuredUntil && firm.featuredUntil >= today ? firm.featuredUntil : null;
  const price = Number(ads[`days_${days}` as 'days_7']) || 0;
  const pending = topups.find((t) => t.status === 'pending');
  const lastRejected = topups[0]?.status === 'rejected' ? topups[0] : null;
  const sum = Number(amount.replace(/\D/g, '')) || 0;
  const ready = !!company.account;

  const buy = async () => {
    if (!(await confirm(`Միացնե՞լ գովազդը ${days} օրով՝ ${formatAmd(price)}`))) return;
    setBusy(true);
    const { error } = await supabase.rpc('buy_ad', { p_days: Number(days) });
    setBusy(false);
    setMsg(error ? error.message : `✓ Գովազդը միացված է`);
    if (!error) sync();
    load();
  };
  const topup = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('request_ad_topup', { p_amount: sum });
    setBusy(false);
    setMsg(error ? error.message : '⏳ Ստուգում ենք փոխանցումը (1–2 օր), կստանաք ծանուցում');
    if (!error) setAmount('');
    load();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={firm.name}>📣 Գովազդ</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 24 }}>
        <HelpBox id="ads" />
        {msg ? <Text style={{ color: msg.startsWith('✓') || msg.startsWith('⏳') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}

        <Card style={{ gap: 6 }}>
          <Text style={styles.muted}>Գովազդի բալանս</Text>
          <Text style={[styles.strong, { fontSize: 28 }]}>{balance == null ? '…' : formatAmd(balance)}</Text>
          <Text style={{ color: activeTill ? colors.primaryText : colors.textMuted, fontWeight: '600' }}>
            {activeTill ? `📣 Միացված է մինչև ${fmtDate(activeTill)} ներառյալ` : 'Գովազդը միացված չէ'}
          </Text>
          <Text style={styles.muted}>Գովազդվող ֆիրման «Բոլոր մատակարարները» ցանկում և ապրանքների որոնման մեջ երևում է առաջինը։ Բալանսը ծախսվում է միայն գովազդի վրա։</Text>
        </Card>

        <Card style={{ gap: 10 }}>
          <Text style={styles.strong}>{activeTill ? 'Երկարացնել' : 'Միացնել'}</Text>
          <Chips
            options={AD_DAYS.map((d) => ({ value: String(d) as '7', label: `${d} օր`, hint: formatAmd(Number(ads[`days_${d}` as 'days_7']) || 0) }))}
            value={days}
            onChange={setDays}
          />
          <Button
            label={`📣 ${activeTill ? 'Երկարացնել' : 'Միացնել'} · ${formatAmd(price)}`}
            disabled={busy || !price || balance == null || balance < price}
            onPress={buy}
          />
          {balance != null && price > 0 && balance < price ? <Text style={{ color: colors.warnText }}>Բալանսը բավարար չէ. լիցքավորեք ներքևում։</Text> : null}
        </Card>

        <Card style={{ gap: 10 }}>
          <Text style={styles.strong}>🏦 Լիցքավորել բալանսը</Text>
          {pending ? (
            <Text style={{ color: colors.primaryText, fontWeight: '600' }}>⏳ {formatAmd(pending.amount)}՝ ստուգում ենք փոխանցումը (1–2 օր)։</Text>
          ) : (
            <>
              {lastRejected ? <Text style={{ color: colors.warnText }}>Նախորդ փոխանցումը ({formatAmd(lastRejected.amount)}) չգտանք։ Ստուգեք կոդը և գումարը։</Text> : null}
              <Text style={styles.body}>
                <Text style={{ fontWeight: '700' }}>Ֆիրմայի բանկային հաշվից</Text> փոխանցեք գումարը մեր հաշվին՝ նպատակում նշելով ֆիրմայի կոդը, հետո սեղմեք «Վճարել եմ»։
                {ads.tax_pct ? ` Բալանսին կնստի հարկը (${ads.tax_pct}%) հանած գումարը${sum ? `՝ ${formatAmd(netOf(sum, ads.tax_pct))}` : ''}։` : ''}
              </Text>
              <CopyRow label="Կոդ (նպատակ)" value={firm.code ?? '—'} />
              {ready ? (
                <>
                  <CopyRow label="Ստացող" value={company.name} />
                  <CopyRow label="Բանկ" value={company.bank} />
                  <CopyRow label="Հաշիվ" value={company.account} />
                </>
              ) : (
                <Text style={{ color: colors.warnText }}>Մեր բանկային հաշվի տվյալները շուտով կավելացվեն (մանրամասները՝ ադմինից)։</Text>
              )}
              <Field label="Գումար, ֏" value={amount} onChangeText={(v) => setAmount(v.replace(/\D/g, ''))} keyboardType="number-pad" placeholder="օր.՝ 20000" />
              <Button label="Վճարել եմ ✓" disabled={busy || !ready || sum < 1000} onPress={topup} />
            </>
          )}
        </Card>

        {moves.length ? (
          <Card style={{ gap: 8 }}>
            <Text style={styles.strong}>Պատմություն</Text>
            {moves.map((m) => (
              <View key={m.id} style={{ flexDirection: 'row', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]}>
                  {reasonLabel[m.reason]}
                  {m.days ? ` · ${m.days} օր` : ''}
                  <Text style={styles.muted}> · {fmtDate(m.created_at)}</Text>
                </Text>
                <Text style={{ fontWeight: '700', color: m.delta > 0 ? colors.primaryText : colors.text }}>{m.delta > 0 ? '+' : '−'}{formatAmd(Math.abs(m.delta))}</Text>
              </View>
            ))}
          </Card>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
