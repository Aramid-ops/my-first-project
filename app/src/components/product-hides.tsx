// §163. Ապրանքի փակում/թաքցում կոնկրետ գնորդի համար (աղյուսակ product_hides)
// FirmHides՝ ֆիրման փակում է (գնորդը չի տեսնում, չի պատվիրում); useShopHides՝ գնորդն ինքն է թաքցնում իր ցանկից
import { t } from '@/lib/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Switch, Text, View } from 'react-native';

import { matches } from '@/lib/search';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Card, Field, styles } from '@/lib/ui';

function useHides(shopId: string, byFirm: boolean) {
  const [ids, setIds] = useState<Set<string>>(new Set());
  useEffect(() => {
    if (!shopId) return;
    let on = true;
    supabase.from('product_hides').select('product_id').eq('shop_id', shopId).eq('by_firm', byFirm)
      .then(({ data }) => { if (on) setIds(new Set((data ?? []).map((r) => r.product_id as string))); });
    return () => { on = false; };
  }, [shopId, byFirm]);
  /** միանգամից էկրանին, հետո՝ բազայում; սխալի դեպքում՝ ետ */
  const set = useCallback(async (productId: string, hide: boolean): Promise<string | null> => {
    const flip = (h: boolean) => setIds((s) => { const n = new Set(s); if (h) n.add(productId); else n.delete(productId); return n; });
    flip(hide);
    const { error } = hide
      ? await supabase.from('product_hides').insert({ shop_id: shopId, product_id: productId, by_firm: byFirm })
      : await supabase.from('product_hides').delete().eq('shop_id', shopId).eq('product_id', productId).eq('by_firm', byFirm);
    if (error) flip(!hide);
    return error?.message ?? null;
  }, [shopId, byFirm]);
  return { ids, set };
}

/** Գնորդի թաքցրածները (միայն իր տեսքի համար) */
export const useShopHides = (shopId: string) => useHides(shopId, false);

/** Ֆիրմայի կողմից՝ «🚫 Փակ ապրանքներ» (գնորդի քարտում) */
export function FirmHides({ shopId, firmId }: { shopId: string; firmId: string }) {
  const { products } = useStore();
  const { ids, set } = useHides(shopId, true);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const mine = products.filter((p) => p.firmId === firmId && !p.archived);
  const list = mine
    .filter((p) => matches(p.name, q))
    .sort((a, b) => Number(ids.has(b.id)) - Number(ids.has(a.id)) || a.name.localeCompare(b.name, 'hy'));
  return (
    <Card style={{ gap: 8 }}>
      <Pressable accessibilityRole="button" onPress={() => setOpen(!open)} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={styles.strong}>{t('🚫 Փակ ապրանքներ')} · {ids.size}</Text>
        <Text style={styles.muted}>{open ? '⌃' : '⌄'}</Text>
      </Pressable>
      {open ? (
        <>
          <Text style={styles.muted}>{t('Փակ ապրանքը այս գնորդը չի տեսնում և չի կարող պատվիրել։ Մյուսների մոտ այն մնում է։')}</Text>
          {mine.length > 8 ? <Field label={t("Փնտրել")} value={q} onChangeText={setQ} autoComplete="off" /> : null}
          {list.map((p) => {
            const hidden = ids.has(p.id);
            return (
              <View key={p.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Text style={[styles.body, { flex: 1, opacity: hidden ? 0.6 : 1 }]} numberOfLines={2}>{p.name}</Text>
                <Text style={{ fontSize: 12, color: hidden ? colors.warnText : colors.textMuted }}>{hidden ? t('Փակ') : t('Բաց')}</Text>
                <Switch value={!hidden} onValueChange={async (v) => setErr(await set(p.id, !v))} accessibilityLabel={`${p.name}՝ ${hidden ? t('Փակ') : t('Բաց')}`} />
              </View>
            );
          })}
          {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
        </>
      ) : null}
    </Card>
  );
}
