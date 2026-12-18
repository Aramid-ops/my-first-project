// ❤ Առողջ սնունդ ապրանքի տողում (մատակարարի կողմ). որակի թղթի ներբեռնում և վիճակ (SPEC §45)
import { t } from '@/lib/i18n';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { pickAndUpload } from '@/lib/media';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { styles } from '@/lib/ui';

type H = { product_id: string; status: 'pending' | 'approved' | 'rejected' | 'revoked'; valid_until: string | null; note: string | null };

export function useFirmHealth(firmId: string | undefined) {
  const [map, setMap] = useState<Record<string, H>>({});
  const load = useCallback(() => {
    if (!firmId) return;
    supabase.rpc('firm_health', { p_firm: firmId }).then(({ data }) => setMap(Object.fromEntries(((data ?? []) as H[]).map((h) => [h.product_id, h]))));
  }, [firmId]);
  useEffect(load, [load]);
  return { map, reload: load };
}

const today = () => new Date().toISOString().slice(0, 10);
const soon = (d: string) => (new Date(d).getTime() - Date.now()) / 86400000 <= 30;

export function HealthRow({ productId, firmId, h, onChange }: { productId: string; firmId: string; h?: H; onChange: () => void }) {
  const [msg, setMsg] = useState<string | null>(null);
  const valid = h?.status === 'approved' && !!h.valid_until && h.valid_until >= today();
  const upload = async () => {
    const r = await pickAndUpload(`firm/${firmId}`);
    if (r.error) return setMsg(r.error);
    if (!r.url) return;
    const { error } = await supabase.rpc('submit_health_cert', { p_product: productId, p_photo: r.url });
    setMsg(error ? error.message : null);
    onChange();
  };
  let text = t('❤️ Առողջ սնունդ՝ ներբեռնել որակի թուղթը');
  let color = colors.textMuted;
  if (h?.status === 'pending') { text = t('❤️ Թուղթը ստուգման մեջ է ⏳'); color = colors.infoText; }
  else if (valid) { text = t('❤️ Առողջ սնունդ ✓ մինչև {a}{b}', { a: h!.valid_until, b: soon(h!.valid_until!) ? t(' · ներբեռնեք նորը') : '' }); color = soon(h!.valid_until!) ? colors.warnText : colors.primaryText; }
  else if (h?.status === 'rejected') { text = `${t('❤️ Մերժված')}${h.note ? `՝ ${h.note}` : ''} · ${t('ներբեռնել նորից')}`; color = colors.warnText; }
  else if (h?.status === 'revoked' || (h?.status === 'approved' && !valid)) { text = `${t('❤️ Հանված')}${h?.note ? `՝ ${h.note}` : t(' (ժամկետն անցել է)')} · ${t('ներբեռնել նորը')}`; color = colors.warnText; }
  const canUpload = h?.status !== 'pending' && (!valid || soon(h!.valid_until!));
  return (
    <View>
      <Pressable accessibilityRole="button" disabled={!canUpload} onPress={upload} hitSlop={6}>
        <Text style={{ fontSize: 13, color, fontWeight: '400' }}>{text}</Text>
      </Pressable>
      {msg ? <Text style={[styles.muted, { color: colors.warnText }]}>{msg}</Text> : null}
    </View>
  );
}
