// 🏷 Ապրանքի կատեգորիայի ընտրություն հարթակի ցանկից (առաջարկը՝ ըստ անվան, առաջինը)։
// Նոր կատեգորիա ավելացնում է միայն հարթակը (🛡 → Կատեգորիաներ)։
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { CategorySelect } from '@/components/category-select';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import type { Product } from '@/lib/types';
import { Button, styles } from '@/lib/ui';

export function CategoryPicker({ product: p, onDone }: { product: Product; onDone: (saved: boolean) => void }) {
  const { saveProduct } = useStore();
  const [value, setValue] = useState<string>(p.categoryAuto === false && p.category ? p.category : p.category && p.category !== 'Այլ' ? p.category : '');
  const [msg, setMsg] = useState<string | null>(null);

  const save = async () => {
    const category = value;
    if (!category) return setMsg(t('Ընտրեք կատեգորիան'));
    const err = await saveProduct({ ...p, category, categoryAuto: false });
    if (err) return setMsg(err);
    onDone(true);
  };

  return (
    <View style={{ gap: 8, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
      <Text style={styles.body}>
        {t('🏷 Ընտրեք «{name}»-ի կատեգորիան', { name: p.name })}
        {p.categoryAuto !== false && p.category && p.category !== 'Այլ' ? <Text style={styles.muted}> {t('(առաջարկ՝ {a})', { a: p.category })}</Text> : null}
      </Text>
      <CategorySelect value={value ? [value] : []} onChange={(v) => { setMsg(null); setValue(v[0] ?? ''); }}
        suggest={p.categoryAuto !== false && p.category && p.category !== 'Այլ' ? p.category : null} />
      <Text style={styles.muted}>{t('Չգտա՞ք հարմարը՝ ընտրեք «Այլ», մենք կավելացնենք նոր կատեգորիա։')}</Text>
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button kind="outline" label={t("Չեղարկել")} onPress={() => onDone(false)} style={{ flex: 1 }} />
        <Button label={t("Պահել")} onPress={save} style={{ flex: 1 }} />
      </View>
    </View>
  );
}
