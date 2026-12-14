// §162. Վարորդի էջի մասեր՝ թիմի քայլերի կոճակներ, երթուղի (առանձնացված driver/index.tsx-ից)

import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Text, TextInput, View } from 'react-native';
import { openRoute } from '@/lib/driver-offline';
import { colors, radius } from '@/lib/theme';
import type { Order, Shop } from '@/lib/types';
import { Button } from '@/lib/ui';

export type Step = 'loaded' | 'checked' | 'both' | 'wrong';

export function CrewButtons({ o, loader, meId, hasLoader, wrong, setWrong, onStep, onUnload }: {
  o: Order; loader: boolean; meId: string; hasLoader: boolean; wrong: string | null; setWrong: (v: string | null) => void;
  onStep: (k: Step, note?: string) => void; onUnload: () => void;
}) {
  const dim = { color: colors.onDarkMuted, fontSize: 13, textAlign: 'center' as const };
  if (o.status === 'on_the_way') return <Button label="✓ Իջեցված է" onPress={onUnload} />;
  if (loader) return <Button label={o.loadNote ? '✓ Ուղղեցի, բարձված է' : '✓ Բարձված է'} onPress={() => onStep('loaded')} />;
  if (wrong !== null) {
    return (
      <View style={{ gap: 8 }}>
        <TextInput
          value={wrong} onChangeText={setWrong} autoFocus placeholder="Ինչն է սխալ (օր.՝ Կաթ՝ 8, ոչ թե 10)" placeholderTextColor="#9A8F86"
          style={{ backgroundColor: '#FFFFFF', borderRadius: radius.md, padding: 12, fontSize: 15, color: '#2A2018' }}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button kind="outline" label="Չեղարկել" onPress={() => setWrong(null)} style={{ flex: 1 }} />
          <Button kind="warn" label="↩ Ուղարկել" disabled={!wrong.trim()} onPress={() => onStep('wrong', wrong.trim())} style={{ flex: 1 }} />
        </View>
      </View>
    );
  }
  if (o.checkedAt) return <Text style={dim}>✓ Ստուգված է · սեղմեք «🚚 Մեկնեցի», երբ պատրաստ լինեք</Text>;
  // բանվորը բարձել է → ստուգում
  if (o.loadedAt && o.loadedBy !== meId) {
    return (
      <View style={{ gap: 8 }}>
        <Button kind="primary" label={`✓ Հաստատում եմ՝ ներսում կա ${o.items.length} ապրանք`} onPress={() => onStep('checked')} />
        <Button kind="warn" label="↩ Սխալ է բարձված" onPress={() => setWrong('')} />
      </View>
    );
  }
  // պահեստը հավաքել է (ոչ ⏱) → սխալը վերադարձվում է պահեստին
  const canReturn = !!o.packedAt && !o.packedAuto && !!o.packedBy;
  return (
    <View style={{ gap: 8 }}>
      {hasLoader ? <Text style={dim}>💪 Բանվորը դեռ բարձում է</Text> : null}
      <Button kind={hasLoader ? 'outline' : 'primary'} label={hasLoader ? '✓ Ես եմ բարձել և ստուգել' : '✓ Բարձված և ստուգված'} onPress={() => onStep('both')} />
      {canReturn ? <Button kind="warn" label="↩ Սխալ է հավաքված" onPress={() => setWrong('')} /> : null}
    </View>
  );
}

/** Ներքևի գոտու «🧭 Ճանապարհ» (?tab=route). բացում է ընթացիկ սպառողի ճանապարհը և մաքրում պարամետրը (SPEC §52) */
export function RouteOpener({ shop }: { shop?: Shop }) {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    if (tab !== 'route') return;
    if (shop) openRoute(shop);
    // replace-ը հաստատ հանում է ?tab=route-ը. հաջորդ կանգառին անցնելիս քարտեզը ինքն իրեն չի բացվի, իսկ կոճակը նորից կաշխատի
    router.replace('/driver');
  }, [tab, shop]);
  return null;
}
