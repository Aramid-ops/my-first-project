import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Linking, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { PriceTag, ProductPhoto } from '@/components/product-photo';
import { changeMark, offPct, usePriceChanges } from '@/lib/prices';
import { matches } from '@/lib/search';
import { xnum, type Col, type XRow } from '@/lib/excel';
import { decQty, formatAmd, incQty, isValidQty, orderDeadlineLabel } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { ArchiveButton } from '@/components/archive-kit';
import { ExcelImport } from '@/components/excel-import';
import { WarehouseHint } from '@/components/warehouse-hint';
import { colors, radius } from '@/lib/theme';
import { useShopHides } from '@/components/product-hides';
import { Button, Logo, Pill, Screen, styles } from '@/lib/ui';
import { head, StatRow, thin } from '@/components/thin';

const ORDER_COLS: Col[] = [
  { key: 'sku', label: 'Կոդ', alias: ['sku', 'արտիկուլ'] },
  { key: 'name', label: 'Ապրանք', alias: ['անվանում', 'name'], required: true },
  { key: 'unit', label: 'Միավոր', alias: ['unit'] },
  { key: 'price', label: 'Գին', alias: ['price'] },
  { key: 'qty', label: 'Քանակ', alias: ['qty'], num: true, fill: true },
];

export default function SupplierCatalog() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { session, firms, links, employees, products, cart, setQty, deliveryDate, deliveryText, cutoffOf, priceOf, debts, moneyHidden } = useStore();
  const [filter, setFilter] = useState('');
  // §145. ▼▲🏷 վերջին 7 օրվա փոփոխությունները
  const changes = usePriceChanges(session?.kind === 'shop' ? session.shopId : undefined);
  // §163. 🙈 գնորդի թաքցրածները (միայն իր տեսքի համար)
  const hides = useShopHides(session?.kind === 'shop' ? session.shopId : '');
  const [showHidden, setShowHidden] = useState(false);
  if (session?.kind !== 'shop') return <Redirect href="/" />;
  const firm = firms.find((f) => f.id === id);
  const link = links.find((l) => l.shopId === session.shopId && l.firmId === id);
  if (!firm || !link) return null;
  // մենեջեր կարող է դեռ չլինել (ֆիրման աշխատում է առանց մենեջերի)
  const manager = employees.find((e) => e.id === link.managerId);
  const list = products.filter((p) => p.firmId === firm.id && !p.archived && !hides.ids.has(p.id) && (matches(`${p.name} ${p.packNote ?? ''}`, filter) || (p.sku ?? '').toLowerCase().startsWith(filter.trim().toLowerCase())));
  const inCart = Object.keys(cart).length;
  const debt = debts.find((d) => d.shopId === link.shopId && d.firmId === firm.id)?.debt ?? 0;
  const all = products.filter((p) => p.firmId === firm.id && !p.archived);
  const hidden = all.filter((p) => hides.ids.has(p.id));
  const find = (r: XRow) => all.find((p) => (r.sku && p.sku === r.sku) || p.name.toLowerCase() === r.name.toLowerCase());

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 14 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} style={backBtn()}>
          <Text style={{ fontSize: 20, color: colors.text }}>‹</Text>
        </Pressable>
        <Logo name={firm.name} uri={firm.logoUrl} bg={firm.color.bg} fg={firm.color.fg} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={{ fontSize: 22, fontWeight: '300', color: colors.text }} numberOfLines={2}>{firm.name}</Text>
          <Text style={styles.muted}>
            {manager ? `${manager.name} · ` : ''}{t('առաքում՝ {d}', { d: deliveryText(link.shopId, link.firmId) })}
            {cutoffOf(link) ? t(' · պատվիրեք {d}', { d: orderDeadlineLabel(deliveryDate(link), cutoffOf(link)) }) : ''}
          </Text>
        </View>
        {manager?.phone ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('Զանգել մենեջերին ({name})', { name: manager?.name ?? '' })}
            onPress={() => Linking.openURL(`tel:${manager?.phone}`)}
            style={[backBtn(), { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }]}>
            <Text style={{ fontSize: 16 }}>📞</Text>
          </Pressable>
        ) : null}
      </View>

      {/* §191. պարտք · զեղչ · վճարման ժամկետ՝ մեկ թվերի տող */}
      <View style={{ marginBottom: 10 }}>
        <StatRow side="shop" items={[
          ...(moneyHidden ? [] : [{ label: t('պարտք'), value: formatAmd(Math.max(0, debt)), color: debt > 0 ? colors.brandText : colors.text }]),
          { label: t('զեղչ'), value: `${link.discountPct ?? 0}%`, color: link.discountPct ? colors.primaryText : colors.text },
          { label: t('վճ. ժամկետ'), value: link.paymentDays != null ? t('{n} օր', { n: link.paymentDays }) : '—' },
        ]} />
      </View>
      <WarehouseHint firmId={firm.id} productCats={[...new Set([...(firm.categories ?? []), ...all.map((p) => p.category ?? '')].filter(Boolean))]} />
      {link.blocked ? (
        <View style={{ backgroundColor: colors.warmBg, borderColor: colors.border, borderWidth: 1, borderRadius: radius.md, padding: 12, marginBottom: 10 }}>
          <Text style={{ color: colors.warnText }}>{t('Այս մատակարարից պատվերը ժամանակավորապես անհասանելի է. կապվեք մենեջերի հետ։')}</Text>
        </View>
      ) : null}
      <TextInput placeholderTextColor={colors.textMuted} importantForAutofill="no"
        value={filter}
        onChangeText={setFilter}
        placeholder={t("Որոնել այս մատակարարի մոտ")}
        accessibilityLabel={t("Որոնել այս մատակարարի մոտ")}
        autoCorrect={false}
        autoCapitalize="none"
        style={{ minHeight: 46, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 15, backgroundColor: colors.card, marginBottom: 10, color: colors.text }}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/shop/dictate/${firm.id}`)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: colors.primarySoft, marginBottom: 10 }}>
        <Text style={{ fontSize: 20 }}>🎤</Text>
        <View style={{ flex: 1 }}>
          <Text style={head()}>{t('Գրել կամ թելադրել պատվերը')}</Text>
          <Text style={styles.muted}>{t('Ասեք ձայնով, ստուգեք տեքստը և ուղարկեք մենեջերին')}</Text>
        </View>
        <Text style={{ fontSize: 18, color: colors.textMuted }}>›</Text>
      </Pressable>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        {!link.blocked ? (
          <ExcelImport name={firm.name} cols={ORDER_COLS} hint={t("Մեծ պատվեր՝ Excel-ով. ներբեռնեք ապրանքների ցանկը, գրեք քանակները և բեռնեք զամբյուղ")}
            template={all.filter((p) => p.inStock).map((p) => [p.sku ?? '', p.name, p.unit, priceOf(p), ''])}
            check={(r) => {
              const p = find(r);
              if (!p) return t('«{name}» ապրանքը չկա այս մատակարարի մոտ', { name: r.name });
              if (!p.inStock) return t('«{name}»՝ չկա պահեստում', { name: p.name });
              return isValidQty(p, xnum(r.qty)) ? null : t('«{name}»՝ նվազագույնը {min}, քայլը {step} {unit}', { name: p.name, min: p.minQty, step: p.step, unit: p.unit });
            }}
            onImport={async (rows) => {
              for (const r of rows) setQty(find(r)!.id, xnum(r.qty));
              router.push('/shop/cart');
              return null;
            }} />
        ) : null}
        {list.map((p) => {
          const qty = cart[p.id] ?? 0;
          return (
            <View key={p.id} style={[thin(), { padding: 14, gap: 6, opacity: p.inStock ? 1 : 0.55 }]}>
              {p.imageUrl ? <ProductPhoto uri={p.imageUrl} width="100%" height={140} radius={radius.md} label={p.name} off={offPct(priceOf(p), p.price)} /> : null}
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                <Text style={{ flex: 1, fontSize: 16, fontWeight: '500', color: colors.text }}>{p.name}</Text>
                {p.sku ? <Text style={{ fontSize: 12, fontWeight: '400', color: colors.brandText }}>{p.sku}</Text> : null}
                <Pressable accessibilityRole="button" accessibilityLabel={t('Թաքցնել՝ {name}', { name: p.name })} hitSlop={8} onPress={() => hides.set(p.id, true)}>
                  <Text style={{ fontSize: 15 }}>🙈</Text>
                </Pressable>
              </View>
              {p.packNote ? <Text style={styles.muted}>{p.packNote}</Text> : null}
              <Text style={styles.muted}>
                {p.weighed ? t('Կշռվող · ') : ''}{t('Նվազագույնը՝ {n} {unit}', { n: p.minQty, unit: p.unit })}
                {p.step !== p.minQty ? t(', քայլը՝ {n}', { n: p.step }) : ''}
              </Text>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 4 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                  <PriceTag price={priceOf(p)} base={p.price} suffix={` / ${t(p.unit ?? '')}`} />
                  {(() => {
                    const c = changes?.find((x) => x.product_id === p.id);
                    return c ? <Text style={{ fontWeight: '400', color: changeMark(c) === '▲' ? colors.warnText : colors.primaryText }}>{changeMark(c)}</Text> : null;
                  })()}
                </View>
                {p.inStock ? (
                  <View style={stepper()}>
                    <Pressable accessibilityRole="button" accessibilityLabel={t("Պակասեցնել")} onPress={() => setQty(p.id, decQty(p, qty))} style={stepBtn()}>
                      <Text style={{ fontSize: 20, color: colors.text }}>−</Text>
                    </Pressable>
                    <Text style={{ minWidth: 64, textAlign: 'center', fontWeight: '400', color: colors.text }}>
                      {qty} {t(p.unit ?? '')}
                    </Text>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={t("Ավելացնել")}
                      onPress={() => setQty(p.id, incQty(p, qty))}
                      style={[stepBtn(), { backgroundColor: colors.primary }]}>
                      <Text style={{ fontSize: 20, color: '#FFFFFF' }}>+</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Pill text={t("Չկա")} tone="warn" />
                )}
              </View>
            </View>
          );
        })}
        {/* §163. 🙈 թաքցվածները՝ ներքևում, սեղմելով՝ նորից ցույց տալ */}
        {hidden.length > 0 ? (
          <View style={[thin(), { gap: 8 }]}>
            <Pressable accessibilityRole="button" onPress={() => setShowHidden(!showHidden)} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
              <Text style={head()}>{t('Թաքցված')} · {hidden.length}</Text>
              <Text style={styles.muted}>{showHidden ? '⌃' : '⌄'}</Text>
            </Pressable>
            {showHidden
              ? hidden.map((p) => (
                  <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                    <Text style={[styles.body, { flex: 1 }]} numberOfLines={2}>{p.name}</Text>
                    <Pressable accessibilityRole="button" hitSlop={6} onPress={() => hides.set(p.id, false)}>
                      <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('Ցույց տալ')}</Text>
                    </Pressable>
                  </View>
                ))
              : null}
          </View>
        ) : null}
        {/* 🔁 Ավտոմատ պատվեր՝ այս մատակարարի համար (SPEC §74) */}
        {session?.kind === 'shop' ? (
          <Pressable accessibilityRole="button" onPress={() => router.push(`/shop/auto?firm=${firm.id}`)} style={[thin(), { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <Text style={{ fontSize: 22 }}>🔁</Text>
            <View style={{ flex: 1 }}>
              <Text style={head()}>{t('Ավտոմատ պատվեր')}</Text>
              <Text style={styles.muted}>{t('նույն ապրանքները ինքն է գնում ձեր ընտրած օրերին')}</Text>
            </View>
            <Text style={{ fontSize: 20, color: colors.textMuted }}>›</Text>
          </Pressable>
        ) : null}
        {/* 👋 Հեռանալ մատակարարից (SPEC §55). պատվերները՝ արխիվ, մատակարարի մոտ պատմությունը մնում է */}
        {session?.kind === 'shop' ? (
          <View style={{ alignItems: 'center', paddingVertical: 16 }}>
            <ArchiveButton kind="link" refId={firm.id} shopId={session.shopId} title={t('👋 Հեռանալ՝ {name}', { name: firm.name })}>
              <Text style={{ color: colors.warnText, fontWeight: '400' }}>{t('👋 Հեռանալ այս մատակարարից')}</Text>
            </ArchiveButton>
          </View>
        ) : null}
      </ScrollView>

      <View style={{ paddingBottom: 20 }}>
        <Button kind="dark" label={t('Զամբյուղ · {n} ապրանք →', { n: inCart })} onPress={() => router.push('/shop/cart')} />
      </View>
    </Screen>
  );
}

const backBtn = () => ({
  width: 44,
  height: 44,
  borderRadius: 22,
  borderWidth: 1,
  borderColor: colors.borderStrong,
  backgroundColor: colors.card,
  alignItems: 'center',
  justifyContent: 'center',
}) as const;

const stepper = () => ({
  flexDirection: 'row',
  alignItems: 'center',
  gap: 4,
  backgroundColor: colors.muteBg,
  borderRadius: radius.md,
  padding: 2,
}) as const;

const stepBtn = () => ({
  width: 40,
  height: 40,
  borderRadius: radius.sm,
  backgroundColor: colors.card,
  alignItems: 'center',
  justifyContent: 'center',
}) as const;
