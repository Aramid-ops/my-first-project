// Գլխավոր էջերի ընդհանուր մասեր (սուպերմարկետի կայքի պես). մեծ կոճակներ, արագ անցումներ, բաժիններ «Բոլորը →»-ով,
// ներքևի մշտական ընտրացանկ, խնդրի քարտ։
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

/** Պարզ տող-քարտ (սեղմելի) */
/** `thin`՝ «նուրբ» ոճ (§190, «Ես» էջեր) */
export function RowCard({ title, sub, left, right, onPress, thin: t }: { title: string; sub?: string; left?: ReactNode; right?: ReactNode; onPress?: () => void; thin?: boolean }) {
  const [ic, text] = left ? [null, title] : splitIcon(title);
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={sub ? `${title}, ${sub}` : title} disabled={!onPress} onPress={onPress} style={[t ? thin() : styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
      {left ?? (ic ? <AppIcon emoji={ic} size={24} /> : null)}
      <View style={{ flex: 1 }}>
        <Text style={t ? { fontSize: 16, color: colors.text } : styles.strong}>{text}</Text>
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
    case 'return': return '↩️ Վերադարձն ընդունված է · վարորդը կվերցնի';
    case 'rejected': return `✕ Մերժված${i.rejectReason ? `՝ ${i.rejectReason}` : ''}`;
    case 'picked': return `✓ Վերադարձը վերցված է · պարտքը −${formatAmd(i.amount ?? 0)}`;
    case 'replace_next': return '🔄 Կբերեն հաջորդ պատվերով (0 ֏)';
    case 'replaced': return '🔄 Փոխարինված է';
    case 'resolved': return '✓ Լուծված է';
    case 'cancelled': return '✕ Գնորդը չեղարկեց';
    default: return '⏳ Սպասում է մատակարարին';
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
          <Pressable accessibilityRole="button" accessibilityLabel="Մեծացնել նկարը" onPress={() => setBig(true)}>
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
        <SmallBtn primary label="✓ Վերցրի" onPress={async () => { const { error } = await supabase.rpc('pick_return', { p_issue: i.id }); setMsg(error?.message ?? null); sync(); }} />
      ) : null}
      {i.status === 'open' ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <SmallBtn label="↩️ Վերադարձ" onPress={() => setMode(mode === 'return' ? null : 'return')} />
            <SmallBtn label="🔄 Տեղում" onPress={() => act('replace_now')} />
            <SmallBtn label="🔄 Հաջորդ պատվերին" onPress={() => act('replace_next')} />
            <SmallBtn label="✕ Մերժել" onPress={() => setMode(mode === 'reject' ? null : 'reject')} />
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {shop?.phone ? <SmallBtn label="📞 Զանգել" onPress={() => Linking.openURL(`tel:${shop.phone}`)} /> : null}
            <SmallBtn label="💬 Գրել" onPress={() => router.push('/chats')} />
          </View>
        </>
      ) : null}
      {mode === 'return' ? (
        <View style={{ gap: 6, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
          <Text style={styles.muted}>Ո՞վ վերցնի (վերցնելիս պարտքը կնվազի)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {drivers.map((d) => (
              <SmallBtn key={d.id} primary={driver === d.id} label={`🚗 ${d.name}`} onPress={() => setDriver(d.id)} />
            ))}
            <SmallBtn primary={driver === ''} label="Ինքս" onPress={() => setDriver('')} />
          </View>
          <SmallBtn primary label="↩️ Ընդունել վերադարձը" onPress={() => act('return', { p_driver: driver || null })} />
        </View>
      ) : null}
      {mode === 'reject' ? (
        <View style={{ gap: 6, backgroundColor: colors.warmBg, borderRadius: radius.md, padding: 10 }}>
          <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Մերժման պատճառ" placeholder="Պատճառ (գնորդը կտեսնի)" value={reason} onChangeText={setReason}
            style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }} />
          <SmallBtn primary label="✕ Մերժել" onPress={() => (reason.trim() ? act('reject', { p_reason: reason }) : setMsg('Գրեք պատճառը'))} />
        </View>
      ) : null}
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <Modal visible={big} transparent animationType="fade" onRequestClose={() => setBig(false)}>
        <Pressable accessibilityLabel="Փակել" onPress={() => setBig(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.85)', justifyContent: 'center', padding: 12 }}>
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
      <Text style={{ color: primary ? '#FFFFFF' : colors.text, fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}
