// Գլխավոր էջերի ընդհանուր մասեր (սուպերմարկետի կայքի պես). մեծ կոճակներ, արագ անցումներ, բաժիններ «Բոլորը →»-ով,
// ներքևի մշտական ընտրացանկ, խնդրի քարտ։
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, Modal, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useConversations } from '@/lib/chat';
import { formatDayTime } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { issueLabel, type Issue } from '@/lib/types';
import { styles } from '@/lib/ui';

/** Մեծ գլխավոր կոճակ (2 հատ՝ կողք կողքի) */
export function BigTile({ title, value, sub, tone = 'dark', onPress }: { title: string; value?: string | number; sub?: string; tone?: 'dark' | 'primary'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onPress}
      style={{ flex: 1, minHeight: 96, borderRadius: 18, padding: 14, justifyContent: 'space-between', backgroundColor: tone === 'dark' ? colors.dark : colors.primary }}>
      <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>{title}</Text>
      {value !== undefined ? <Text style={{ color: '#FFFFFF', fontWeight: '800', fontSize: 28 }}>{value}</Text> : null}
      {sub ? <Text style={{ color: '#FFFFFF', opacity: 0.85, fontSize: 13 }}>{sub}</Text> : null}
    </Pressable>
  );
}

/** Արագ անցման փոքր կոճակ (4 հատ՝ մեկ շարքում) */
export function QuickTile({ icon, label, count, onPress }: { icon: string; label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress}
      style={{ flex: 1, minWidth: 0, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingVertical: 10, paddingHorizontal: 2, alignItems: 'center', gap: 2 }}>
      <Text style={{ fontSize: 20 }}>{icon}</Text>
      <Text style={{ fontSize: 12, color: colors.text, textAlign: 'center' }} numberOfLines={2}>
        {label}
        {count ? ` · ${count}` : ''}
      </Text>
    </Pressable>
  );
}

/** Բաժին՝ վերնագիր + «Բոլորը →» */
export function Section({ title, onAll, children }: { title: string; onAll?: () => void; children: ReactNode }) {
  return (
    <View style={{ gap: 8, marginTop: 8 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
        <Text style={[styles.strong, { fontSize: 17, flex: 1 }]}>{title}</Text>
        {onAll ? (
          <Pressable accessibilityRole="button" onPress={onAll} hitSlop={8}>
            <Text style={{ color: colors.primary, fontWeight: '600' }}>Բոլորը →</Text>
          </Pressable>
        ) : null}
      </View>
      {children}
    </View>
  );
}

/** Պարզ տող-քարտ (սեղմելի) */
export function RowCard({ title, sub, right, onPress }: { title: string; sub?: string; right?: ReactNode; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.strong}>{title}</Text>
        {sub ? <Text style={styles.muted}>{sub}</Text> : null}
      </View>
      {right ?? (onPress ? <Text style={{ color: colors.textMuted }}>›</Text> : null)}
    </Pressable>
  );
}

export type NavItem = { key: string; icon: string; label: string; onPress: () => void; badge?: number };

/** Ներքևի մշտական ընտրացանկ */
export function BottomNav({ items, active }: { items: NavItem[]; active: string }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 8), marginHorizontal: -20 }}>
      {items.map((it) => (
        <Pressable key={it.key} accessibilityRole="tab" accessibilityState={{ selected: active === it.key }} accessibilityLabel={it.label} onPress={it.onPress} style={{ flex: 1, alignItems: 'center', gap: 1 }}>
          <Text style={{ fontSize: 20 }}>
            {it.icon}
            {it.badge ? <Text style={{ fontSize: 11, color: colors.brandText, fontWeight: '800' }}> {it.badge}</Text> : null}
          </Text>
          <Text style={{ fontSize: 11, color: active === it.key ? colors.brandText : colors.textMuted, fontWeight: active === it.key ? '700' : '400' }}>{it.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

/** 💬 Չաթ՝ չկարդացվածների թվով (ներքևի ընտրացանկի համար) */
export function useChatBadge() {
  return useConversations().unreadTotal;
}

/** ⚠️ Խնդրի փոքր քարտ. փոքր նկար (սեղմելով՝ մեծ), [📞 Զանգել] [💬 Գրել] [✓ Լուծված է] */
export function IssueCard({ issue: i }: { issue: Issue }) {
  const { orders, shops, products, reload } = useStore();
  const [big, setBig] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const o = orders.find((x) => x.id === i.orderId);
  const shop = shops.find((x) => x.id === o?.shopId);
  return (
    <View style={[styles.card, { gap: 8, opacity: i.resolvedAt ? 0.6 : 1 }]}>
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
      {i.resolvedAt ? (
        <Text style={{ color: colors.primary }}>✓ Լուծված է{i.resolvedBy ? ` · ${i.resolvedBy}` : ''}</Text>
      ) : (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {shop?.phone ? <SmallBtn label="📞 Զանգել" onPress={() => Linking.openURL(`tel:${shop.phone}`)} /> : null}
          <SmallBtn label="💬 Գրել" onPress={() => router.push('/chats')} />
          <SmallBtn
            primary
            label="✓ Լուծված է"
            onPress={async () => {
              const { error } = await supabase.rpc('resolve_issue', { p_issue: i.id });
              setMsg(error?.message ?? null);
              reload();
            }}
          />
        </View>
      )}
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
