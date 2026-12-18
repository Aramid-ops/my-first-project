// §162. Մենեջերի էջի պատվերի քարտը, առաքման կոճակներ, տպել, միանալու հայտ (առանձնացված manager/index.tsx-ից)

import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Pressable, Text, TextInput, View } from 'react-native';
import { ItemChange, OrderEdit } from '@/components/order-edit';
import { formatQty, formatTime } from '@/lib/rules';
import { flowLine, hasDept, staffKind } from '@/lib/flow';
import { useStore } from '@/lib/store';
import { printInternalOrders } from '@/lib/print';
import { colors, radius } from '@/lib/theme';
import { issueLabel, type Order } from '@/lib/types';
import { Button, Chips, CopyRow, Pill, styles } from '@/lib/ui';

export function printOrders(list: Order[], s: ReturnType<typeof useStore>) {
  return printInternalOrders(list.map((o) => ({
    shop: s.shops.find((x) => x.id === o.shopId)?.name ?? '', warehouse: s.firms.find((f) => f.id === o.firmId)?.name ?? '', created_at: o.createdAt,
    items: o.items.map((i) => { const p = s.products.find((x) => x.id === i.productId); return { name: p?.name ?? '', unit: p?.unit ?? null, qty: i.sentQty ?? i.qty }; }),
  })));
}

// §115, §127. «🚚 Ճանապարհին» / «✓ Առաքված» (մենեջեր և պահեստ)՝ միշտ, որ պատվերը չկախվի
export function DeliverButtons({ order: o }: { order: Order }) {
  const { setStatus } = useStore();
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      {o.status !== 'on_the_way' ? <Button kind="outline" label={t("🚚 Ճանապարհին")} onPress={() => setStatus(o.id, 'on_the_way')} style={{ flex: 1 }} /> : null}
      <Button kind="outline" label={t("✅ Առաքված")} onPress={() => setStatus(o.id, 'delivered')} style={{ flex: 1 }} />
    </View>
  );
}

export function OrderCard({ order: o, action, withInvoice, focus }: { order: Order; action: React.ReactNode; withInvoice: boolean; focus?: boolean }) {
  const store = useStore();
  const { shops, products, issues, setInvoice, deliveryText, perms, employees, session, packOrder } = store;
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const flow = flowLine(o, employees);
  // SPEC §70, §115. 📦 նշում է պահեստը (իրեն փոխանցվածը), մենեջերն ու ղեկավարը (եթե ֆիրման «Պահեստ» բաժին ունի)
  const canPack = ['accepted', 'preparing'].includes(o.status) && o.packState !== 'review'
    && ((me?.role === 'staff' && staffKind(me.department) !== 'accounting') || ((me?.role === 'admin' || me?.role === 'manager') && hasDept(employees, o.firmId, t('Պահեստ'))));
  const [inv, setInv] = useState(o.invoiceNumber ?? '');
  const [editing, setEditing] = useState(false);
  // §115. պահեստը հավաքելուց հետո (կամ մենեջերին սպասելիս) չի փոխում
  const staffLocked = me?.role === 'staff' && (!!o.packedAt || o.packState === 'review');
  const canEdit = perms.includes('order_edit') && !staffLocked && ['sent', 'accepted', 'preparing', 'on_the_way'].includes(o.status) && o.items.every((i) => i.id);
  const shop = shops.find((x) => x.id === o.shopId);
  const orderIssues = issues.filter((i) => i.orderId === o.id);
  return (
    <View style={[styles.card, { gap: 10 }, focus ? { borderColor: colors.dark, borderWidth: 2 } : null]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text style={[styles.strong, { flex: 1 }]}>№ {o.orderNo} · {shop?.name}{o.autoOrderId ? t(' · 🔁 ավտոմատ') : ''}</Text>
        <Text style={styles.muted}>{formatTime(o.createdAt)}</Text>
      </View>
      <Text style={styles.muted}>
        {t(shop?.district ?? '')} · {t('առաքում՝ {d}', { d: deliveryText(o.shopId, o.firmId, o.deliveryDate) })}
      </Text>
      {editing ? (
        <OrderEdit order={o} onDone={() => setEditing(false)} />
      ) : (
        o.items.map((it) => {
          const p = products.find((x) => x.id === it.productId);
          return (
            <View key={it.id ?? it.productId}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text style={[styles.body, { flex: 1 }]}>{p?.name}</Text>
                <Text style={styles.muted}>{p ? formatQty(p, it.sentQty ?? it.qty) : it.qty}</Text>
              </View>
              <ItemChange item={it} unit={t(p?.unit ?? '')} />
              {it.subStatus === 'proposed' ? <Text style={styles.muted}>{t('🔄 Փոխարինումը սպասում է գնորդի պատասխանին')}</Text> : null}
              {it.subStatus === 'rejected' ? <Text style={{ color: colors.warnText, fontSize: 13 }}>{t('❌ Գնորդը մերժեց փոխարինումը')}</Text> : null}
            </View>
          );
        })
      )}
      {canEdit && !editing ? (
        <Pressable accessibilityRole="button" onPress={() => setEditing(true)} hitSlop={8}>
          <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('✏️ Փոխել քանակ / գին / փոխարինել')}</Text>
        </Pressable>
      ) : null}
      {orderIssues.map((i) => (
        <Pill key={i.id} tone="warn" text={`${issueLabel[i.kind]}${i.qty ? ` · ${i.qty}` : ''}`} />
      ))}
      {flow && o.status !== 'sent' ? <Text style={styles.muted}>{flow}</Text> : null}
      <Pressable accessibilityRole="button" onPress={() => void printOrders([o], store)} hitSlop={8}>
        <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('🖨 Տպել')}</Text>
      </Pressable>
      {o.packNote ? <Text style={{ color: colors.infoText, fontSize: 13 }}>{t('↩ Մենեջերից․ 💬 {a}', { a: o.packNote })}</Text> : null}
      {canPack ? (
        o.packedAt ? (
          <Text style={{ color: colors.textMuted, fontSize: 13 }}>{t('📦 Հավաքված է{a}', { a: o.packedAuto ? t(' · ⏱ ինքնաբերաբար') : '' })}</Text>
        ) : (
          <Button label={t("📦 ✓ Հավաքված է")} onPress={() => void packOrder(o.id)} />
        )
      ) : null}
      {withInvoice ? (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <TextInput placeholderTextColor={colors.textMuted} importantForAutofill="no"
            accessibilityLabel={t("Ֆակտուրայի համար")}
            placeholder={t("Ֆակտուրա №")}
            value={inv}
            onChangeText={setInv}
            style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }}
          />
          <Button kind="outline" label={t("Պահել")} disabled={!inv || inv === o.invoiceNumber} onPress={() => setInvoice(o.id, inv)} />
        </View>
      ) : null}
      {action}
    </View>
  );
}

export function JoinRequest({ shopId }: { shopId: string }) {
  const { shops, lines, session, employees, perms, acceptRequest } = useStore();
  const [line, setLine] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const shop = shops.find((x) => x.id === shopId);
  const me = employees.find((e) => session?.kind === 'employee' && e.id === session.employeeId);
  if (!shop) return null;
  return (
    <View style={[styles.card, { gap: 8 }]}>
      <Text style={styles.muted}>{t('🆕 Միանալու հայտ')}</Text>
      <Text style={[styles.strong, { fontSize: 18 }]}>{shop.name}</Text>
      <CopyRow label={t("Անվանում")} value={shop.legalName} />
      <CopyRow label={t("ՀՎՀՀ")} value={shop.taxId} />
      <CopyRow label={t("Հասցե")} value={[shop.city, shop.district, shop.address].filter(Boolean).join(', ')} />
      <CopyRow label={t("Հեռախոս")} value={shop.phone} />
      <CopyRow label={t("Էլ. փոստ")} value={shop.email} />
      <CopyRow label={t("Կոնտակտ")} value={shop.contactPerson} />
      <Text style={styles.muted}>{t('Գիծ՝')}</Text>
      <Chips options={lines.filter((x) => x.firmId === me?.firmId).map((x) => ({ value: x.id, label: x.name }))} value={line} onChange={setLine} />
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      {perms.includes('shops_new') ? (
        <Button label={t("Ընդունել")} onPress={async () => setErr(await acceptRequest(shopId, line))} />
      ) : (
        <Text style={styles.muted}>{t('Հայտը կընդունի ղեկավարը կամ թույլտվություն ունեցող աշխատողը')}</Text>
      )}
    </View>
  );
}
