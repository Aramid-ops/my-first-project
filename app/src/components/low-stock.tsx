// §103. Քանակով ապրանքները, որ պակասում են (≤10%) կամ վերջացել են՝ «⚠️ Խնդիրներ»-ում
// Տեսնում են ղեկավարը, «📦 Պահեստ» թույլտվություն ունեցողը և ինքնուրույն մենեջերը (perms.stock)
import { t } from '@/lib/i18n';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { stockLow } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import type { Product } from '@/lib/types';
import { styles } from '@/lib/ui';

export type LowItem = { p: Product; left: number; state: 'low' | 'out' };

export function useLowStock(): LowItem[] {
  const { products, perms } = useStore();
  const on = perms.includes('stock');
  const [bal, setBal] = useState<Record<string, number>>({});
  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      let live = true;
      supabase.rpc('stock_balance').then(({ data }) => {
        if (live) setBal(Object.fromEntries(((data ?? []) as { product_id: string; balance: number }[]).map((b) => [b.product_id, Number(b.balance)])));
      });
      return () => {
        live = false;
      };
    }, [on]),
  );
  if (!on) return [];
  return products.flatMap((p) => {
    const state = !p.archived && bal[p.id] !== undefined ? stockLow(p, bal[p.id]) : null;
    return state ? [{ p, left: bal[p.id], state }] : [];
  });
}

/** «Լրացնել»՝ ապրանքի էջը (քանակի դաշտով), իսկ առանց «Ապրանքներ» իրավունքի՝ պահեստը */
export function refill(id: string, canProducts: boolean) {
  router.push(canProducts ? `/firm/products?edit=${id}` : `/firm/stock?product=${id}`);
}

export function lowText({ p, left, state }: LowItem) {
  return state === 'out'
    ? t('⛔ {a}-ն վերջացավ · գնորդները չեն տեսնում', { a: p.name })
    : `${t('🔴 {name}-ն պակասում է · մնացել է {n} {u}', { name: p.name, n: +left.toFixed(3), u: t(p.unit ?? '') })}${p.stockBase ? t(' ({n}-ից)', { n: +p.stockBase.toFixed(3) }) : ''}`;
}

export function LowStockRow({ item }: { item: LowItem }) {
  const { perms } = useStore();
  return (
    <Pressable accessibilityRole="button" onPress={() => refill(item.p.id, perms.includes('products'))}
      style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, borderLeftWidth: 5, borderLeftColor: colors.danger, borderRadius: radius.md }]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.strong}>{lowText(item)}</Text>
      </View>
      <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('Լրացնել ›')}</Text>
    </Pressable>
  );
}
