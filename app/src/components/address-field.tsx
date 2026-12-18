// SPEC §131. Հասցե՝ ինքնալրացումով (Photon, OpenStreetMap, անվճար)։ Գրում ես «Կոմիտաս 5» → տները → ընտրում ես.
// գալիս են նաև քաղաքը, թաղամասը, մարզը և տեղը քարտեզում։ Ցանկում չկա՝ «✏️ գրեմ ձեռքով» (տեղը կճշտվի առաջին առաքմամբ)։
import { t } from '@/lib/i18n';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { photonUrl, toHits, type Hit, type PhotonFeature, type PickedAddress } from '@/lib/photon';
import { colors, radius } from '@/lib/theme';
import { Field, styles } from '@/lib/ui';

export type { PickedAddress };

export function AddressField({ value, onChangeText, onPick, picked }: {
  value: string;
  onChangeText: (v: string) => void;
  onPick: (a: PickedAddress) => void;
  /** ընտրված է ցանկից (տեղը հայտնի է) */
  picked?: boolean;
}) {
  const [hits, setHits] = useState<Hit[]>([]);
  const [manual, setManual] = useState(false);
  const q = value.trim();
  useEffect(() => {
    if (picked || manual || q.length < 3) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      fetch(photonUrl(q), { signal: ctrl.signal })
        .then((r) => r.json())
        .then((d: { features?: PhotonFeature[] }) => setHits(toHits(d.features ?? [])))
        .catch(() => setHits([]));
    }, 400);
    return () => { clearTimeout(t); ctrl.abort(); };
  }, [q, picked, manual]);
  const list = !picked && !manual && q.length >= 3 ? hits : [];
  return (
    <View style={{ gap: 4 }}>
      <Field label={t("Փողոց, տուն")} value={value} onChangeText={(v) => { setManual(false); onChangeText(v); }} placeholder={t("օր.՝ Կոմիտաս 5")} autoComplete="off" />
      {list.length ? (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, overflow: 'hidden', backgroundColor: colors.card }}>
          {list.map((h) => (
            <Pressable key={h.key} accessibilityRole="button" onPress={() => { setHits([]); onPick(h); }}
              style={{ paddingVertical: 9, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: colors.border }}>
              <Text style={styles.body}>📍 {h.address}</Text>
              <Text style={[styles.muted, { fontSize: 12 }]}>{h.sub}</Text>
            </Pressable>
          ))}
          <Pressable accessibilityRole="button" onPress={() => setManual(true)} style={{ paddingVertical: 9, paddingHorizontal: 12 }}>
            <Text style={styles.body}>{t('✏️ Իմ տունը ցանկում չկա՝ գրեմ ձեռքով')}</Text>
          </Pressable>
        </View>
      ) : null}
      {picked ? <Text style={{ color: colors.primaryText, fontSize: 13, fontWeight: '400' }}>{t('✓ Տեղը նշված է քարտեզում')}</Text> : null}
    </View>
  );
}
