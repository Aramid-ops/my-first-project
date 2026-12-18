// Գնորդի «Վճարել եմ»-ը ֆիրմայի կողմից. եղանակ, չեկ, «Փոխանցել հաշվապահին», «Գումարը ստացվել է» (հարցով) կամ «✕ Չի ստացվել» (պատճառով, §103)
// Ով է հաստատում. ում ղեկավարը տվել է «Վճարումների հաստատում», իսկ այդպիսին չլինելու (կամ ղեկավար չլինելու) դեպքում՝ գնորդի մենեջերը (§163)
import { t } from '@/lib/i18n';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';

import { firmHasAdmin, formatAmd, formatDayTime } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { paymentMethodLabel, type Employee, type Firm, type Payment, type Perm } from '@/lib/types';
import { Button, Chips, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

/** Կարո՞ղ է այս աշխատողը հաստատել այս վճարումը. գնորդի մենեջերի դեպքում՝ բազան է որոշում (can_confirm_payment) */
function useCanConfirm(me: Employee, perms: Perm[], employees: Employee[], firm: Firm | undefined, p: Payment, managerOfShop?: string) {
  const own = perms.includes('payments_confirm') || (!firmHasAdmin(employees, firm) && me.role === 'manager' && managerOfShop === me.id);
  const ask = !own && me.role === 'manager' && managerOfShop === me.id;
  const [server, setServer] = useState(false);
  useEffect(() => {
    if (!ask) return;
    let on = true;
    supabase.rpc('can_confirm_payment', { f: p.firmId, s: p.shopId }).then(({ data }) => { if (on) setServer(data === true); });
    return () => { on = false; };
  }, [ask, p.firmId, p.shopId]);
  return own || (ask && server);
}

export function PaymentCard({ payment: p, me }: { payment: Payment; me: Employee }) {
  const { shops, employees, links, firms, perms, confirmPayment, forwardPayment, reload } = useStore();
  const [ask, setAsk] = useState<'yes' | 'no' | null>(null);
  const [why, setWhy] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const link = links.find((l) => l.shopId === p.shopId && l.firmId === p.firmId);
  const mayConfirm = useCanConfirm(me, perms, employees, firms.find((f) => f.id === me.firmId), p, link?.managerId);
  // ում կարելի է փոխանցել. ներքին աշխատողներ և ղեկավար (իրական թույլտվությունը ստուգում է բազան)
  const confirmers = employees.filter((e) => e.firmId === me.firmId && e.id !== me.id && (e.role === 'staff' || e.role === 'admin') && e.hasAccount);
  const forwarded = employees.find((e) => e.id === p.forwardedTo);
  const shopName = shops.find((x) => x.id === p.shopId)?.name ?? '';

  return (
    <View style={[thin(), { gap: 8 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <Text style={[head(), { flex: 1 }]}>{shopName}</Text>
        <Text style={{ fontSize: 22, fontWeight: '300', color: colors.primaryText }}>{formatAmd(p.amount)}</Text>
      </View>
      <Text style={styles.body}>{paymentMethodLabel[p.method] ?? p.method}</Text>
      <Text style={styles.muted}>
        {p.markedAt ? formatDayTime(p.markedAt) : ''}
        {p.note ? ` · ${p.note}` : ''}
        {forwarded ? t(' · 📨 փոխանցված է՝ {a}', { a: forwarded.name }) : ''}
      </Text>
      {p.receiptPath ? (
        receipt ? (
          <Image source={{ uri: receipt }} style={{ width: '100%', height: 220, borderRadius: 10 }} contentFit="contain" accessibilityLabel={t("Չեկ")} />
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={async () => {
              const { data } = await supabase.storage.from('receipts').createSignedUrl(p.receiptPath!, 600);
              setReceipt(data?.signedUrl ?? null);
            }}
            hitSlop={8}>
            <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('📎 Տեսնել չեկը')}</Text>
          </Pressable>
        )
      ) : null}
      {mayConfirm && ask === 'yes' ? (
        <View style={{ gap: 8 }}>
          <Text style={styles.body}>{t('Ստացե՞լ եք')} <Text style={{ fontWeight: '400' }}>{formatAmd(p.amount)}</Text> {t('{shopName}-ից', { shopName })}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="outline" label={t("Ոչ")} onPress={() => setAsk(null)} style={{ flex: 1 }} />
            <Button label={t("✅ Այո, ստացել եմ")} onPress={async () => { setAsk(null); setErr(await confirmPayment(p.id)); }} style={{ flex: 1 }} />
          </View>
        </View>
      ) : mayConfirm && ask === 'no' ? (
        <View style={{ gap: 8 }}>
          <TextInput accessibilityLabel={t("Պատճառը")} placeholder={t("Պատճառը (օր.՝ գումարը չի եկել, 40 000 է, ոչ 50 000)")} placeholderTextColor={colors.textMuted}
            value={why} onChangeText={setWhy} maxLength={300}
            style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text, fontSize: 15 }} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="outline" label={t("Հետ")} onPress={() => setAsk(null)} style={{ flex: 1 }} />
            <Button label={t("✕ Չի ստացվել")} disabled={why.trim().length < 3} style={{ flex: 1 }} onPress={async () => {
              const { error } = await supabase.rpc('payment_reject', { p_id: p.id, p_reason: why.trim() });
              if (error) return setErr(error.message);
              setAsk(null);
              reload();
            }} />
          </View>
        </View>
      ) : mayConfirm ? (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button kind="outline" label={t("✕ Չի ստացվել")} onPress={() => { setWhy(''); setAsk('no'); }} style={{ flex: 1 }} />
          <Button label={t("✅ Ստացվել է")} onPress={() => setAsk('yes')} style={{ flex: 1 }} />
        </View>
      ) : confirmers.length ? (
        picking ? (
          <>
            <Text style={styles.muted}>{t('Ում փոխանցել (հաշվապահ)')}</Text>
            <Chips
              options={confirmers.map((e) => ({ value: e.id, label: e.name }))}
              value={p.forwardedTo ?? null}
              onChange={async (to) => {
                const e = await forwardPayment(p.id, to);
                setErr(e);
                if (!e) setPicking(false);
              }}
            />
          </>
        ) : (
          <Button kind="outline" label={t("📨 Փոխանցել հաշվապահին")} onPress={() => setPicking(true)} />
        )
      ) : (
        <Text style={styles.muted}>{t('Հաստատում է ֆիրմայի հաշվապահը (ղեկավարը նշում է «🔐 Թույլտվություններ» էջում)')}</Text>
      )}
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
    </View>
  );
}
