// ⇄ Որտեղ եմ ես (SPEC §111). մի քանի տեղ ունեցողին՝ ամեն էջի վերևում գունավոր շերտ
// (կանաչ՝ խանութ, նարնջագույն՝ պահեստ) + տեղերի ընտրություն + փոխելիս մեծ հաղորդագրություն։
// ui.tsx-ից չի ներմուծում (Screen-ն է սա ներմուծում)։
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { PLACE_KEY } from '@/lib/data';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';

const SHOP = '#1A8456';
const WAREHOUSE = '#D9820B';
const pending: { msg: string | null } = { msg: null };
const take = () => { const m = pending.msg; pending.msg = null; return m; };
const remember = (m: string) => { pending.msg = m; }; // նոր էջը ցույց է տալիս հաղորդագրությունը մեկ անգամ

export function PlaceStrip() {
  const { myPlaces, shops, session, reload } = useStore();
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  useEffect(() => {
    const m = take();
    if (!m) return;
    const a = setTimeout(() => setToast(m), 0);
    const b = setTimeout(() => setToast(null), 2500);
    return () => { clearTimeout(a); clearTimeout(b); };
  }, []);
  if (session?.kind !== 'shop' || myPlaces.length < 2) return null;
  const cur = shops.find((x) => x.id === session.shopId);
  const kind = (w?: boolean) => (w ? { icon: '📦', word: 'պահեստ', color: WAREHOUSE } : { icon: '🏪', word: 'խանութ', color: SHOP });
  const k = kind(cur?.isWarehouse);
  const go = async (id: string) => {
    setOpen(false);
    if (id === session.shopId) return;
    const p = shops.find((x) => x.id === id);
    const pk = kind(p?.isWarehouse);
    remember(`${pk.icon} Դուք հիմա ${p?.isWarehouse ? 'պահեստում' : 'խանութում'} եք\n${p?.name ?? ''}`);
    await AsyncStorage.setItem(PLACE_KEY, id);
    await reload();
    router.replace('/');
  };
  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`${k.word}՝ ${cur?.name ?? ''}. ⇄ փոխել տեղը`} onPress={() => setOpen(true)}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: k.color, paddingHorizontal: 16, paddingVertical: 9 }}>
        <Text style={{ fontSize: 16 }}>{k.icon}</Text>
        <Text style={{ flex: 1, color: '#fff', fontWeight: '800', fontSize: 15 }} numberOfLines={1}>
          {cur?.name ?? '…'} <Text style={{ fontWeight: '600', fontSize: 12 }}>· {k.word}</Text>
        </Text>
        <Text style={{ color: '#fff', fontWeight: '700', fontSize: 13, backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden' }}>⇄ փոխել</Text>
      </Pressable>
      <Modal transparent visible={open} animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel="Փակել" onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', paddingTop: 70, paddingHorizontal: 12 }}>
          <View style={{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 8, gap: 4 }}>
            {myPlaces.map((id) => {
              const p = shops.find((x) => x.id === id);
              const pk = kind(p?.isWarehouse);
              const on = id === session.shopId;
              return (
                <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={() => go(id)}
                  style={{ padding: 12, borderRadius: radius.md, backgroundColor: on ? colors.primarySoft : 'transparent', flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: pk.color }} />
                  <Text style={{ flex: 1, color: colors.text, fontWeight: '700', fontSize: 15 }}>{pk.icon} {p?.name ?? '…'} · {pk.word}</Text>
                  {on ? <Text style={{ color: colors.primaryText, fontWeight: '800' }}>✓</Text> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
      {toast ? (
        <Modal transparent visible animationType="fade" onRequestClose={() => setToast(null)}>
          <Pressable accessibilityLabel="Փակել" onPress={() => setToast(null)} style={{ flex: 1, justifyContent: 'center', padding: 24 }}>
            <View style={{ backgroundColor: '#17201C', borderRadius: 18, padding: 20, alignItems: 'center', gap: 4 }}>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 18, textAlign: 'center' }}>{toast.split('\n')[0]}</Text>
              <Text style={{ color: '#fff', opacity: 0.75, fontWeight: '600' }}>{toast.split('\n')[1]}</Text>
            </View>
          </Pressable>
        </Modal>
      ) : null}
    </>
  );
}
