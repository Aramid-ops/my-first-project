import { Redirect, router } from 'expo-router';
import { t } from '@/lib/i18n';
import { ShopBlocked } from '@/components/shop-blocked';
import { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { formatAmd, formatQty } from '@/lib/rules';
import { AgentCard } from '@/components/agent-card';
import { CreditBar } from '@/components/credit-bar';
import { useScoreCard } from '@/lib/scores';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { Button, Logo, Pill, Screen, styles, Title } from '@/lib/ui';

export default function Cart() {
  const { session, shops, cart, products, firms, links, employees, sendCart, deliveryText, priceOf, saveList, savedLists, applyList, moneyHidden } = useStore();
  const [listName, setListName] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // §125. չստուգվածը՝ միայն դիտել
  const card = useScoreCard('shop', session?.kind === 'shop' ? session.shopId : undefined);
  if (session?.kind !== 'shop') return <Redirect href="/" />;

  const groups = firms
    .map((f) => {
      const items = Object.entries(cart)
        .map(([pid, qty]) => ({ p: products.find((x) => x.id === pid)!, qty }))
        .filter((x) => x.p && x.p.firmId === f.id);
      const link = links.find((l) => l.shopId === session.shopId && l.firmId === f.id);
      const manager = employees.find((e) => e.id === link?.managerId);
      return { f, items, link, manager };
    })
    .filter((g) => g.items.length > 0 && g.link);

  const total = groups.reduce((s, g) => s + g.items.reduce((a, x) => a + priceOf(x.p) * x.qty, 0), 0);

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title>{t('Զամբյուղ')}</Title>
      </View>
      <ShopBlocked shop={shops.find((s) => s.id === session.shopId)} />
      <View style={{ marginBottom: 10 }}>
        <AgentCard shopId={session.shopId} />
      </View>
      {/* Պահված ցուցակներ՝ մեկ սեղմումով լցնել զամբյուղը */}
      {savedLists.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0, flexShrink: 0, marginBottom: 10 }} contentContainerStyle={{ gap: 8 }}>
          {savedLists.map((l) => (
            <Pressable key={l.id} accessibilityRole="button" onPress={() => applyList(l)} style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card }}>
              <Text style={styles.body}>📋 {l.name} · {l.items.length}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {groups.length === 0 ? (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }}>
          <Text style={styles.muted}>{t('Զամբյուղը դատարկ է')}</Text>
          <Button kind="outline" label={t("Մատակարարներ")} onPress={() => router.replace('/shop/suppliers')} />
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
            {groups.map(({ f, items, link, manager }) => (
              <View key={f.id} style={[styles.card, { gap: 8 }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <Logo name={f.name} uri={f.logoUrl} bg={f.color.bg} fg={f.color.fg} size={38} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.strong}>{f.name}</Text>
                    <Text style={styles.muted}>{t('Մենեջեր՝ {name}', { name: manager?.name ?? '' })}</Text>
                  </View>
                  <Pill text={t('Առաքում՝ {d}', { d: deliveryText(link!.shopId, link!.firmId) })} />
                </View>
                {!moneyHidden ? <CreditBar shopId={session.shopId} firmId={f.id} adding={items.reduce((a, x) => a + priceOf(x.p) * x.qty, 0)} /> : null}
                {items.map(({ p, qty }) => (
                  <View key={p.id} style={{ flexDirection: 'row', justifyContent: 'space-between', borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
                    <Text style={[styles.body, { flex: 1 }]}>{p.name}</Text>
                    <Text style={styles.muted}>{formatQty(p, qty)}</Text>
                  </View>
                ))}
              </View>
            ))}
          </ScrollView>

          <View style={{ gap: 8, paddingBottom: 20 }}>
            {listName === null ? (
              <Pressable accessibilityRole="button" onPress={() => setListName('')} style={{ paddingVertical: 6 }}>
                <Text style={{ color: colors.primaryText, textAlign: 'center', fontWeight: '400' }}>{t('Պահել որպես ցուցակ')}</Text>
              </Pressable>
            ) : (
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput placeholderTextColor={colors.textMuted} importantForAutofill="no"
                  accessibilityLabel={t("Ցուցակի անուն")}
                  placeholder={t("Օր.՝ Շաբաթական")}
                  value={listName}
                  onChangeText={setListName}
                  style={{ flex: 1, minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }}
                />
                <Button kind="outline" label={t("Պահել")} disabled={!listName?.trim()} onPress={async () => { setError(await saveList(listName!.trim())); setListName(null); }} />
              </View>
            )}
            {error ? <Text style={{ color: colors.warnText, textAlign: 'center' }}>{error}</Text> : null}
            <Text style={[styles.muted, { textAlign: 'center' }]}>
              {t('Մոտավոր գումար՝ {sum} · ամեն մատակարար կստանա միայն իր մասը', { sum: formatAmd(total) })}
            </Text>
            {card?.level === 0 ? (
              <Button kind="dark" label={t("🪪 Նախ նույնականացրեք ֆիրման →")} onPress={() => router.push('/shop/profile')} />
            ) : <Button
              label={t('Ուղարկել {n} մատակարարին', { n: groups.length })}
              disabled={busy}
              onPress={async () => {
                setBusy(true);
                setError(null);
                const err = await sendCart();
                setBusy(false);
                if (err) setError(err);
                else router.replace('/shop/orders');
              }}
            />}
          </View>
        </>
      )}
    </Screen>
  );
}

