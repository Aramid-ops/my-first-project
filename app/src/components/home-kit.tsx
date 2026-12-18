// Գլխավոր էջերի ընդհանուր մասեր (սուպերմարկետի կայքի պես). մեծ կոճակներ, արագ անցումներ, բաժիններ «Բոլորը →»-ով,
// ներքևի մշտական ընտրացանկ, խնդրի քարտ։
import { t } from '@/lib/i18n';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, Modal, Pressable, Text, TextInput, View } from 'react-native';

import { AppIcon, splitIcon } from '@/components/app-icon';
import { useConversations } from '@/lib/chat';
import { formatAmd, formatDayTime } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { issueLabel, type Issue } from '@/lib/types';
import { styles } from '@/lib/ui';
import { thin } from '@/components/thin';

/** Պարզ տող-քարտ (սեղմելի)՝ «նուրբ» ոճ (§195) */
export function RowCard({ title, sub, left, right, onPress }: { title: string; sub?: string; left?: ReactNode; right?: ReactNode; onPress?: () => void }) {
  const [ic, text] = left ? [null, title] : splitIcon(title);
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={sub ? `${title}, ${sub}` : title} disabled={!onPress} onPress={onPress} style={[thin(), { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
      {left ?? (ic ? <AppIcon emoji={ic} size={24} /> : null)}
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 16, color: colors.text }}>{text}</Text>
        {sub ? <Text style={styles.muted}>{sub}</Text> : null}
      </View>
      {right ?? (onPress ? <Text style={{ color: colors.textMuted }}>›</Text> : null)}
    </Pressable>
  );
}

/** 💬 Չաթ՝ չկարդացվածների թվով (ներքևի ընտրացանկի համար) */
export function useChatBadge() {
  return useConversations().unreadTotal;
}

/** Խնդրի վիճակը՝ մարդկային լեզվով (SPEC §47) */
export function issueStatusText(i: Issue): string {
  switch (i.status) {
    case 'return': return t('↩️ Վերադարձն ընդունված է · վարորդը կվերցնի');
    case 'rejected': return `${t('✕ Մերժված')}${i.rejectReason ? `՝ ${i.rejectReason}` : ''}`;
    case 'picked': return t('✓ Վերադարձը վերցված է · պարտքը −{sum}', { sum: formatAmd(i.amount ?? 0) });
    case 'replace_next': return t('🔄 Կբերեն հաջորդ պատվերով (0 ֏)');
    case 'replaced': return t('🔄 Փոխարինված է');
    case 'resolved': return t('✓ Լուծված է');
    case 'cancelled': return t('✕ Գնորդը չեղարկեց');
    default: return t('⏳ Սպասում է մատակարարին');
  }
}

/** ⚠️ Խնդրի քարտ (մատակարարի կողմ). [↩️ Վերադարձ] [🔄 Տեղում] [🔄 Հաջորդ պատվերին] [✕ Մերժել] → վարորդը «✓ Վերցրի» */
export function IssueCard({ issue: i }: { issue: Issue }) {
  const { orders, shops, products, employees, sync } = useStore();
  const [big, setBig] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [mode, setMode] = useState<null | 'return' | 'reject'>(null);
  const [reason, setReason] = useState('');
  const o = orders.find((x) => x.id === i.orderId);
  const shop = shops.find((x) => x.id === o?.shopId);
  const drivers = employees.filter((e) => e.firmId === o?.firmId && e.role === 'driver' && e.active !== false);
  const [driver, setDriver] = useState<string>(o?.driverId ?? drivers[0]?.id ?? '');
  const done = !['open', 'return', 'replace_next'].includes(i.status);
  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    const { error } = await supabase.rpc('decide_issue', { p_issue: i.id, p_action: action, ...extra });
    setMsg(error?.message ?? null);
    if (!error) { setMode(null); setReason(''); }
    sync();
  };
  return (
    <View style={[styles.card, { gap: 8, opacity: done ? 0.6 : 1 }]}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        {i.photoUrl ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Մեծացնել նկարը")} onPress={() => setBig(true)}>
            <Image source={{ uri: i.photoUrl }} style={{ width: 48, height: 48, borderRadius: 10 }} contentFit="cover" />
          </Pressable>
        ) : (
          <View style={{ width: 48, height: 48, borderRadius: 10, backgroundColor: colors.warmBg, alignItems: 'center', justifyContent: 'center' }}>
            <Text style={{ fontSize: 20 }}>⚠️</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.strong}>{shop?.name}</Text>
          <Text style={styles.muted}>
            {[products.find((p) => p.id === i.productId)?.name, `${i.qty ? `${i.qty} ` : ''}${issueLabel[i.kind].toLowerCase()}`, formatDayTime(i.createdAt)].filter(Boolean).join(' · ')}
          </Text>
          {i.note ? <Text style={styles.body}>{i.note}</Text> : null}
        </View>
      </View>
      {i.status !== 'open' ? (
        <Text style={{ color: i.status === 'rejected' ? colors.warnText : colors.primaryText }}>{issueStatusText(i)}{i.resolvedBy ? ` · ${i.resolvedBy}` : ''}</Text>
      ) : null}
      {i.status === 'return' ? (
        <SmallBtn primary label={t("✓ Վերցրի")} onPress={async () => { const { error } = await supabase.rpc('pick_return', { p_issue: i.id }); setMsg(error?.message ?? null); sync(); }} />
      ) : null}
      {i.status === 'open' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <SmallBtn label={t("↩️ Վերադարձ")} onPress={() => setMode(mode === 'return' ? null : 'return')} />
            <SmallBtn label={t("🔄 Տեղում")} onPress={() => act('replace_now')} />
            <SmallBtn label={t("🔄 Հաջորդ պատվերին")} onPress={() => act('replace_next')} />
            <SmallBtn label={t("✕ Մերժել")} onPress={() => setMode(mode === 'reject' ? null : 'reject')} />
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {shop?.phone ? <SmallBtn label={t("📞 Զանգել")} onPress={() => Linking.openURL(`tel:${shop.phone}`)} /> : null}
            <SmallBtn label={t("💬 Գրել")} onPress={() => router.push('/chats')} />
          </View>
        </>
      ) : null}
      {mode === 'return' ? (
        <View style={{ gap: 6, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
          <Text style={styles.muted}>{t('Ո՞վ վերցնի (վերցնելիս պարտքը կնվազի)')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {drivers.map((d) => (
              <SmallBtn key={d.id} primary={driver === d.id} label={`🚗 ${d.name}`} onPress={() => setDriver(d.id)} />
            ))}
            <SmallBtn primary={driver === ''} label={t("Ինքս")} onPress={() => setDriver('')} />
          </View>
          <SmallBtn primary label={t("↩️ Ընդունել վերադարձը")} onPress={() => act('return', { p_driver: driver || null })} />
        </View>
      ) : null}
      {mode === 'reject' ? (
        <View style={{ gap: 6, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
          <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel={t("Մերժման պատճառ")} placeholder={t("Պատճառ (գնորդը կտեսնի)")} value={reason} onChangeText={setReason}
            style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }} />
          <SmallBtn primary label={t("✕ Մերժել")} onPress={() => (reason.trim() ? act('reject', { p_reason: reason }) : setMsg(t('Գրեք պատճառը')))} />
        </View>
      ) : null}
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <Modal visible={big} transparent animationType="fade" onRequestClose={() => setBig(false)}>
        <Pressable accessibilityLabel={t("Փակել")} onPress={() => setBig(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 12 }}>
          {i.photoUrl ? <Image source={{ uri: i.photoUrl }} style={{ width: '100%', height: '80%' }} contentFit="contain" /> : null}
        </Pressable>
      </Modal>
    </View>
  );
}

function SmallBtn({ label, onPress, primary }: { label: string; onPress: () => void; primary?: boolean }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress}
      style={{ flex: 1, alignItems: 'center', paddingVertical: 9, borderRadius: radius.sm, borderWidth: 1, borderColor: primary ? colors.primary : colors.borderStrong, backgroundColor: primary ? colors.primary : colors.card }}>
      <Text style={{ color: primary ? '#FFFFFF' : colors.text, fontWeight: '400', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}
