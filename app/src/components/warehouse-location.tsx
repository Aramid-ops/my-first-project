// 📍 Պահեստ (որտեղից են գնում ապրանքները). վարորդի կիլոմետրերը և երթուղին հաշվվում են այստեղից։
// Նշել՝ «Ես հիմա պահեստում եմ» (GPS) կամ հասցեով որոնելով; ստուգել՝ «Բացել քարտեզում»։
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { useState } from 'react';
import { Linking, Pressable, Text, View } from 'react-native';

import { addressOf, currentPoint, mapLink, searchAddress, type Place } from '@/lib/geo';
import { formatDayTime } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import type { Firm } from '@/lib/types';
import { Button, Field, styles } from '@/lib/ui';

export function WarehouseLocation({ firm }: { firm: Firm }) {
  const { updateFirm } = useStore();
  const [q, setQ] = useState('');
  const [found, setFound] = useState<Place[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const set = firm.baseLat != null && firm.baseLng != null;

  const save = async (p: Place) => {
    const err = await updateFirm({ base_lat: p.lat, base_lng: p.lng, base_address: p.label.slice(0, 200) });
    setMsg(err ?? t('✓ Պահեստի տեղը թարմացվեց · {a}', { a: formatDayTime(new Date().toISOString()) }));
    if (!err) {
      setFound(null);
      setQ('');
    }
  };

  return (
    <View style={{ gap: 8, backgroundColor: set ? colors.primarySoft : colors.warmBg, borderRadius: radius.md, padding: 12 }}>
      <Text style={head()}>{t('Պահեստ (որտեղից են գնում ապրանքները)')}</Text>
      <Text style={styles.muted}>{t('Վարորդի կիլոմետրերը և երթուղին հաշվվում են այստեղից։')}</Text>
      {set ? (
        <View style={{ gap: 2 }}>
          <Text style={styles.body}>✓ {firm.baseAddress ?? t('Տեղը նշված է')}</Text>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(mapLink({ lat: firm.baseLat!, lng: firm.baseLng! }))} hitSlop={6}>
            <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('🗺 Բացել քարտեզում՝ ստուգելու համար →')}</Text>
          </Pressable>
        </View>
      ) : (
        <Text style={{ color: colors.warnText, fontWeight: '400' }}>{t('Պահեստի տեղը նշված չէ. վարորդի կիլոմետրերը և երթուղին չեն հաշվվի')}</Text>
      )}
      <Button
        kind="outline"
        label={busy === 'gps' ? t('Որոշվում է…') : t('📍 Ես հիմա պահեստում եմ')}
        disabled={!!busy}
        onPress={async () => {
          setMsg(null);
          setBusy('gps');
          const p = await currentPoint();
          if (!p) {
            setBusy(null);
            return setMsg(t('Չհաջողվեց որոշել տեղը. թույլ տվեք տեղորոշումը կամ գտեք հասցեով'));
          }
          await save({ ...p, label: (await addressOf(p)) ?? t('Նշված է GPS-ով') });
          setBusy(null);
        }}
      />
      <Text style={styles.muted}>{t('Համակարգչով GPS-ը կարող է անճշգրիտ լինել. ավելի լավ է գտնել հասցեով։')}</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <View style={{ flex: 1 }}>
          <Field label={t("🔎 Գտնել հասցեով")} value={q} onChangeText={(v) => { setQ(v); setFound(null); }} placeholder={t("Օր.՝ Երևան, Իսահակյան 5")} autoComplete="off" />
        </View>
        <Button
          label={busy === 'search' ? '…' : t('Գտնել')}
          disabled={q.trim().length < 3 || !!busy}
          onPress={async () => {
            setMsg(null);
            setBusy('search');
            setFound(await searchAddress(q.trim()));
            setBusy(null);
          }}
        />
      </View>
      {found && !found.length ? <Text style={{ color: colors.warnText }}>{t('Չգտնվեց. գրեք ավելի մանրամասն (քաղաք, փողոց, շենք)')}</Text> : null}
      {found?.map((p) => (
        <Pressable key={`${p.lat},${p.lng}`} accessibilityRole="button" onPress={() => save(p)}
          style={{ padding: 10, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: colors.card }}>
          <Text style={styles.body}>📍 {p.label}</Text>
          <Text style={{ color: colors.primaryText, fontSize: 13 }}>{t('Ընտրել որպես պահեստ')}</Text>
        </Pressable>
      ))}
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primary : colors.warnText, fontWeight: '400' }}>{msg}</Text> : null}
    </View>
  );
}
