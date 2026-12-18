// Վարորդի նույնականացում. 3 լուսանկար → ստուգում (մենք)։ Փաստաթղթերը տեսնում են միայն վարորդը և ստուգողները։
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { Image } from 'expo-image';
import { Redirect, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { pickPrivateDoc } from '@/lib/media';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Screen, styles, Title } from '@/lib/ui';

type Slot = 'front' | 'back' | 'selfie';
const slots: { key: Slot; title: string; hint: string; camera: boolean }[] = [
  { key: 'front', title: '1. Վարորդական իրավունք՝ առջևի կողմը', hint: 'Ամբողջ քարտը, լավ լուսավորությամբ, առանց փայլի', camera: false },
  { key: 'back', title: '2. Վարորդական իրավունք՝ հետևի կողմը', hint: 'Կարգերը (B, C...) պետք է ընթեռնելի լինեն', camera: false },
];

export default function Verify() {
  const { session, driverProfile, reload } = useStore();
  const [paths, setPaths] = useState<Partial<Record<Slot, string>>>({});
  const [previews, setPreviews] = useState<Partial<Record<Slot, string>>>({});
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [doc, setDoc] = useState<'passport' | 'id_card'>('id_card');
  const docName = doc === 'passport' ? t('Անձնագիրը') : t('Նույնականացման քարտը');
  const allSlots = [
    ...slots,
    { key: 'selfie' as Slot, title: t('3. {docName} դեմքի մոտ (սելֆի)', { docName }), hint: t('Պահեք {a} դեմքի կողքին. և՛ դեմքը, և՛ փաստաթուղթը պետք է պարզ երևան', { a: doc === 'passport' ? t('անձնագրի լուսանկարով էջը') : t('նույնականացման քարտը') }), camera: true },
  ];
  if (!driverProfile) return <Redirect href="/" />;

  const pick = async (slot: Slot, source: 'camera' | 'library') => {
    const uid = (await supabase.auth.getSession()).data.session?.user.id;
    if (!uid) return;
    const r = await pickPrivateDoc(uid, slot, source);
    if (r.error) setMsg({ ok: false, text: r.error });
    if (r.path) {
      setPaths((p) => ({ ...p, [slot]: r.path }));
      setPreviews((p) => ({ ...p, [slot]: r.previewUri }));
    }
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t("Որ ֆիրմաները վստահեն ձեզ")}>{t('Նույնականացում')}</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <Card style={{ gap: 8 }}>
          <Text style={head()}>{t('Ո՞ր փաստաթուղթն ունեք')}</Text>
          <Chips options={[{ value: 'id_card', label: t('Նույնականացման քարտ (ID)') }, { value: 'passport', label: t('Անձնագիր') }]} value={doc} onChange={setDoc} />
        </Card>
        {allSlots.map((s) => (
          <Card key={s.key} style={{ gap: 8 }}>
            <Text style={styles.strong}>{t(s.title)}</Text>
            <Text style={styles.muted}>{t(s.hint)}</Text>
            {previews[s.key] ? <Image source={{ uri: previews[s.key] }} style={{ width: '100%', height: 180, borderRadius: radius.md }} contentFit="cover" accessibilityLabel={s.title} /> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button kind={paths[s.key] ? 'outline' : 'primary'} label={paths[s.key] ? t('📷 Նորից') : t('📷 Լուսանկարել')} onPress={() => pick(s.key, 'camera')} style={{ flex: 1 }} />
              {!s.camera ? <Button kind="outline" label={t("Պատկերասրահից")} onPress={() => pick(s.key, 'library')} style={{ flex: 1 }} /> : null}
            </View>
          </Card>
        ))}
        <Text style={[styles.muted, { textAlign: 'center' }]}>{t('🔒 Լուսանկարները տեսնում են միայն դուք և «Մատակարար»-ի ստուգողները. ֆիրմաները տեսնում են միայն «Նույնականացված է» նշանը')}</Text>
        {msg ? <Text style={{ color: msg.ok ? colors.primary : colors.warnText, textAlign: 'center' }}>{msg.text}</Text> : null}
        <Button
          label={busy ? t('Ուղարկվում է…') : t('Ուղարկել ստուգման')}
          disabled={busy || !paths.front || !paths.back || !paths.selfie}
          onPress={async () => {
            setBusy(true);
            const { error } = await supabase.rpc('submit_driver_verification', { p_front: paths.front, p_back: paths.back, p_selfie: paths.selfie, p_doc: doc });
            setBusy(false);
            if (error) setMsg({ ok: false, text: error.message });
            else {
              await reload();
              router.replace(session?.kind === 'employee' ? '/driver' : '/me');
            }
          }}
        />
      </ScrollView>
    </Screen>
  );
}
