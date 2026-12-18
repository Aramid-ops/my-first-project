// SPEC §145. 💲 Գների փոփոխություններ. գնորդի գնած ապրանքների ▼▲ գները և 🏷 զեղչերը (վերջին 7 օր)։
// 18:00-ի ծանուցումը բացում է այս էջը։ Իմ մատակարարի ապրանքը՝ «+ զամբյուղ», մյուսները՝ մատակարարի էջ։
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { ProductPhoto } from '@/components/product-photo';
import { changeMark, offPct, saleUntilText, usePriceChanges, type PriceChange } from '@/lib/prices';
import { formatAmd, incQty } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Button, Screen, styles, Title } from '@/lib/ui';
import {  thin } from '@/components/thin';

const day = (iso: string) => new Date(iso).toLocaleDateString('hy-AM', { day: 'numeric', month: 'long' });

export default function Prices() {
  const { session, products, cart, setQty } = useStore();
  const rows = usePriceChanges(session?.kind === 'shop' ? session.shopId : undefined);
  if (session?.kind !== 'shop') return <Redirect href="/" />;

  const row = (c: PriceChange, i: number) => {
    const mark = changeMark(c);
    const p = products.find((x) => x.id === c.product_id);
    const qty = cart[c.product_id] ?? 0;
    return (
      <View key={`${c.product_id}-${i}`} style={[thin(), { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
        {c.image_url ? <ProductPhoto uri={c.image_url} width={56} height={56} radius={10} off={c.kind === 'sale' ? offPct(c.new_price, c.old_price) : undefined} /> : null}
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.strong} numberOfLines={2}>{c.name}</Text>
          <Text style={styles.muted}>{c.firm_name}</Text>
          <Text style={{ fontWeight: '400', color: mark === '▲' ? colors.warnText : mark === '▼' ? colors.primaryText : colors.danger }}>
            {mark} {formatAmd(c.old_price)} → {formatAmd(c.new_price)} / {t(c.unit ?? '')}
            {c.kind === 'sale' && c.sale_until ? ` · ${saleUntilText(c.sale_until)}` : ''}
          </Text>
        </View>
        {c.linked && p?.inStock ? (
          <Button kind={qty ? 'outline' : undefined} label={qty ? `🛒 ${qty}` : t('+ զամբյուղ')} onPress={() => setQty(p.id, incQty(p, qty))} />
        ) : (
          <Pressable accessibilityRole="button" onPress={() => router.push(`/shop/firm/${c.firm_id}`)} hitSlop={8}>
            <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('Դիտել →')}</Text>
          </Pressable>
        )}
      </View>
    );
  };

  const days = [...new Set((rows ?? []).map((r) => day(r.at)))];
  return (
    <Screen>
      <Title sub={t("Ձեր գնած ապրանքները · վերջին 7 օր")}>{t('💲 Գների փոփոխություններ')}</Title>
      <ScrollView contentContainerStyle={{ gap: 8, paddingBottom: 24 }}>
        {rows === null ? <Text style={styles.muted}>{t('Բեռնվում է…')}</Text> : null}
        {rows?.length === 0 ? <Text style={styles.muted}>{t('Վերջին 7 օրում ձեր գնած ապրանքների գները չեն փոխվել։')}</Text> : null}
        {days.map((d) => (
          <View key={d} style={{ gap: 8 }}>
            <Text style={[styles.strong, { marginTop: 6 }]}>{d}</Text>
            {(rows ?? []).filter((r) => day(r.at) === d).map(row)}
          </View>
        ))}
        <Text style={styles.muted}>{t('Մատակարարները գները փոխում են 12:00–17:00, նոր գները գործում են 18:00-ից։ Պատվերը միշտ ընդունվում է այն գնով, որով պատվիրել եք։')}</Text>
        {Object.keys(cart).length ? <Button label={t("🛒 Զամբյուղ")} onPress={() => router.push('/shop/cart')} /> : null}
      </ScrollView>
    </Screen>
  );
}
