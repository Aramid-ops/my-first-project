// 🗄 Արխիվ (SPEC §55, մաս 2). արխիվացնելու կոճակ՝ զգուշացմամբ և սեփական կոդով (P-…)
import { t } from '@/lib/i18n';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Field, styles } from '@/lib/ui';

export type ArchiveKind = 'product' | 'link' | 'staff' | 'warehouse' | 'shop' | 'employee';

/** Զգուշացում + կոդ. onConfirm-ը ստանում է կոդը և վերադարձնում սխալը (կամ null) */
export function CodeConfirm({ open, title, lines, action, onClose, onConfirm }: {
  open: boolean; title: string; lines: string[]; action: string; onClose: () => void; onConfirm: (code: string) => Promise<string | null>;
}) {
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const close = () => { setCode(''); setErr(null); onClose(); };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <Pressable accessibilityLabel={t("Փակել")} onPress={close} style={{ flex: 1, backgroundColor: 'rgba(23,32,28,0.45)', justifyContent: 'center', padding: 20 }}>
        <Pressable onPress={() => {}} style={{ backgroundColor: colors.bg, borderRadius: 20, padding: 20, gap: 10, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
          <Text style={[styles.strong, { fontSize: 18 }]}>{title}</Text>
          <Text style={{ color: colors.warnText, fontWeight: '400' }}>{t('⚠️ Ուշադրություն')}</Text>
          {lines.map((l) => <Text key={l} style={styles.body}>• {l}</Text>)}
          <Field label={t("Հաստատելու համար գրեք ձեր կոդը (P-…)")} value={code} onChangeText={(v) => setCode(v.toUpperCase())} />
          {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="outline" label={t("Չեղարկել")} onPress={close} style={{ flex: 1 }} />
            <Button kind="dark" label={busy ? '…' : action} disabled={busy || code.trim().length < 3} style={{ flex: 1 }}
              onPress={async () => {
                setBusy(true);
                const e = await onConfirm(code.trim());
                setBusy(false);
                if (e) return setErr(e);
                close();
              }} />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const warnFor: Record<ArchiveKind, string[]> = {
  product: ['Ապրանքը կթաքցվի գնորդներից, պատվիրել չեն կարողանա', 'Պատվերների պատմությունը մնում է', 'Կարող եք վերականգնել «🗄 Արխիվ»-ից', 'Ջնջել կարող է միայն ղեկավարը՝ 30 օր հետո'],
  link: ['Այս մատակարարից այլևս չեք կարողանա պատվիրել', 'Նրա պատվերները ձեր մոտ կգնան արխիվ', 'Մատակարարի մոտ պատմությունն ու պարտքը մնում են', 'Կարող եք վերականգնել 6 ամսվա ընթացքում, հետո՝ կջնջվի'],
  employee: ['Աշխատողը այլևս մուտք չի ունենա ֆիրմային', 'Նրա արած գործերը և պատմությունը մնում են', 'Կարող եք վերականգնել «🗄 Արխիվ»-ից'],
  staff: ['Աշխատողը այլևս մուտք չի ունենա ձեր բիզնեսին', 'Կարող եք վերականգնել 6 ամսվա ընթացքում, հետո՝ կջնջվի'],
  shop: ['Գնորդը կթաքցվի, այնտեղից այլևս չեք պատվիրի', 'Մատակարարների մոտ պատմությունն ու պարտքը մնում են', 'Բաց պատվերներ ունենալու դեպքում՝ նախ ավարտեք դրանք', 'Կարող եք վերականգնել 6 ամսվա ընթացքում, հետո՝ կջնջվի'],
  warehouse: ['Պահեստից այլևս չեք կարողանա պատվիրել և վերադարձնել', 'Մնացորդը չի երևա', 'Կարող եք վերականգնել 6 ամսվա ընթացքում, հետո՝ կջնջվի'],
};

/** «🗄 Արխիվացնել» կոճակ (կամ ցանկացած տեքստով) */
export function ArchiveButton({ kind, refId, shopId, title, children }: { kind: ArchiveKind; refId: string; shopId?: string; title: string; children?: ReactNode }) {
  const { reload } = useStore();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable accessibilityRole="button" onPress={() => setOpen(true)} hitSlop={8}>
        {children ?? <Text style={{ color: colors.warnText, fontWeight: '400' }}>{t('🗄 Արխիվացնել')}</Text>}
      </Pressable>
      <CodeConfirm open={open} title={title} lines={warnFor[kind].map((x) => t(x))} action={t("🗄 Արխիվացնել")} onClose={() => setOpen(false)}
        onConfirm={async (code) => {
          const { error } = await supabase.rpc('archive_item', { p_kind: kind, p_ref: refId, p_code: code, p_shop: shopId ?? null });
          if (error) return error.message;
          await reload();
          return null;
        }} />
    </>
  );
}
