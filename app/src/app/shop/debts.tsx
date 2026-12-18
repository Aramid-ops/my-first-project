// Հաշիվներ. պարտքը ամեն մատակարարին և «Վճարել եմ» (եղանակ, չեկի նկար). պարտքից հանվում է, երբ մատակարարը հաստատում է
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { pickPrivateDoc } from '@/lib/media';
import { formatAmd } from '@/lib/rules';
import { CreditBar } from '@/components/credit-bar';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { paymentMethodLabel, type PaymentMethod } from '@/lib/types';
import { Button, Chips, Field, Logo, Screen, styles, Title } from '@/lib/ui';
import { PageHead, StatRow, thin, big } from '@/components/thin';

type Draft = { firmId: string; amount: string; method: PaymentMethod; receipt?: string; note: string };

export default function ShopDebts() {
  const { session, debts, firms, links, markPaid, moneyHidden } = useStore();
  const [draft, setDraft] = useState<Draft | null>(null);
  // §182. պատասխանը՝ հենց այդ մատակարարի քարտում (ոչ էջի ներքևում), որ չսեղմեն կրկին
  const [msg, setMsg] = useState<{ firmId: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  if (session?.kind !== 'shop') return <Redirect href="/" />;
  // §83. պահեստի աշխատողը գումարները չի տեսնում
  if (moneyHidden) return <Screen><Title>{t('Հաշիվներ')}</Title><Text style={styles.muted}>{t('🔒 Պարտքերը տեսնելու թույլտվություն չունեք. խնդրեք տնօրենից («Իմ բիզնեսը» → 🔐 Թույլտվություններ)')}</Text></Screen>;
  const shopId = session.shopId;
  const rows = links
    .filter((l) => l.shopId === shopId && l.status === 'active')
    .map((l) => ({ firm: firms.find((f) => f.id === l.firmId)!, days: l.paymentDays, d: debts.find((x) => x.firmId === l.firmId && x.shopId === shopId) }))
    .filter((r) => r.firm);
  const total = rows.reduce((s, r) => s + (r.d?.debt ?? 0), 0);
  const overdue = rows.reduce((s, r) => s + (r.d?.overdue ?? 0), 0);
  // Կարելի է նշել միայն չհաստատված վճարումներից դուրս մնացած պարտքը
  const openDebt = (d?: (typeof rows)[number]['d']) => Math.max(0, Math.floor((d?.debt ?? 0) - (d?.pending ?? 0)));
  const set = (patch: Partial<Draft>) => setDraft((x) => (x ? { ...x, ...patch } : x));

  return (
    <Screen>
      <PageHead title={t("Հաշիվներ")} onBack={() => router.back()} />
      <View style={{ marginBottom: 12 }}>
        <StatRow side="shop" items={[
          { label: total < 0 ? t('կանխավճար') : t('պարտք'), value: formatAmd(Math.abs(total)), color: total > 0 ? colors.brandText : colors.primaryText },
          { label: t('մատակարար'), value: String(rows.length) },
          { label: t('ժամկետանց'), value: formatAmd(overdue), color: overdue > 0 ? colors.warnText : colors.text },
        ]} />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {rows.map(({ firm, d, days }) => {
          const open = openDebt(d);
          const editing = draft?.firmId === firm.id;
          return (
            <View key={firm.id} style={[thin(), { gap: 8 }]}>
              {/* սեղմելիս՝ քաղվածք (SPEC §52, կետ 9) */}
              <Pressable accessibilityRole="button" accessibilityLabel={t('{name}՝ քաղվածք', { name: firm.name })} onPress={() => router.push(`/shop/debt/${firm.id}`)} style={{ gap: 6 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                  <Logo name={firm.name} uri={firm.logoUrl} bg={firm.color.bg} fg={firm.color.fg} size={40} />
                  <Text style={[big(), { flex: 1 }]} numberOfLines={1}>{firm.name}</Text>
                  <Text style={{ fontSize: 20, fontWeight: '300', color: (d?.debt ?? 0) > 0 ? colors.brandText : colors.primaryText }}>{(d?.debt ?? 0) < 0 ? t('կանխավճար {sum}', { sum: formatAmd(-(d?.debt ?? 0)) }) : formatAmd(d?.debt ?? 0)}</Text>
                </View>
                {d?.delivered ? <Text style={styles.muted}>{t('Առաքված՝ {a} · վճարված՝ {b}', { a: formatAmd(d.delivered), b: formatAmd(d.paid) })}</Text> : null}
                {days != null ? <Text style={styles.muted}>{t('Վճարման ժամկետ՝ առաքումից {n} օր', { n: days })}</Text> : null}
                <CreditBar shopId={shopId} firmId={firm.id} />
                <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('📄 Քաղվածք ›')}</Text>
              </Pressable>
              {d?.overdue ? <Text style={{ color: colors.warnText, fontWeight: '400' }}>{t('⏰ Ժամկետանց՝ {sum} · {n} օր ուշացում', { sum: formatAmd(d.overdue), n: d.daysLate ?? 0 })}</Text> : null}
              {d?.pending ? <Text style={styles.muted}>{t('⏳ Սպասում է մատակարարի հաստատման՝ {sum}', { sum: formatAmd(d.pending) })}</Text> : null}

              {editing && draft ? (
                <View style={{ gap: 10 }}>
                  <Field label={t('Գումար (առավելագույնը՝ {sum})', { sum: formatAmd(open) })} value={draft.amount} onChangeText={(v) => set({ amount: v.replace(/\D/g, '') })} keyboardType="number-pad" />
                  <Text style={styles.muted}>{t('Ինչպես եք վճարել')}</Text>
                  <Chips
                    options={(Object.keys(paymentMethodLabel) as PaymentMethod[]).filter((m) => m !== 'admin').map((m) => ({ value: m, label: paymentMethodLabel[m] }))}
                    value={draft.method}
                    onChange={(m) => set({ method: m })}
                  />
                  <Field label={t("Նշում (օր.՝ ում եք տվել)")} value={draft.note} onChangeText={(v) => set({ note: v })} autoComplete="off" />
                  <Button
                    kind="outline"
                    label={draft.receipt ? t('📎 Չեկը կցված է ✓') : t('📎 Կցել չեկ / սքրինշոթ')}
                    onPress={async () => {
                      const r = await pickPrivateDoc(shopId, 'receipt', 'library', 'receipts');
                      if (r.path) set({ receipt: r.path });
                      if (r.error) setMsg({ firmId: firm.id, text: r.error });
                    }}
                  />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button kind="outline" label={t("Չեղարկել")} onPress={() => setDraft(null)} style={{ flex: 1 }} />
                    <Button
                      label={busy ? t('Ուղարկվում է…') : t('Ուղարկել')}
                      disabled={busy || !Number(draft.amount) || Number(draft.amount) > open}
                      onPress={async () => {
                        setBusy(true);
                        const err = await markPaid(firm.id, Number(draft.amount), draft.note.trim(), draft.method, draft.receipt);
                        setBusy(false);
                        setMsg({ firmId: firm.id, text: err ?? t('✓ Ուղարկված է {sum}։ {name}-ը կհաստատի, երբ գումարը ստանա։', { sum: formatAmd(Number(draft.amount)), name: firm.name }) });
                        if (!err) setDraft(null);
                      }}
                      style={{ flex: 1 }}
                    />
                  </View>
                </View>
              ) : open > 0 ? (
                <Button kind="outline" label={d?.pending || msg?.firmId === firm.id ? t('➕ Եվս մեկ վճարում') : t('Վճարել եմ')}
                  onPress={() => { setMsg(null); setDraft({ firmId: firm.id, amount: String(open), method: 'transfer', note: '' }); }} />
              ) : null}
              {msg?.firmId === firm.id ? (
                <View style={{ padding: 12, borderRadius: 12, backgroundColor: msg.text.startsWith('✓') ? colors.primarySoft : colors.warmBg }}>
                  <Text style={{ color: msg.text.startsWith('✓') ? colors.primaryText : colors.warnText, fontWeight: '400' }}>{msg.text}</Text>
                </View>
              ) : null}
            </View>
          );
        })}
        <Text style={[styles.muted, { textAlign: 'center' }]}>{t('Վճարումը պարտքից հանվում է, երբ մատակարարը հաստատում է, որ գումարը ստացել է')}</Text>
      </ScrollView>
    </Screen>
  );
}
