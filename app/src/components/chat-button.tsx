// 💬 վերևի անկյունում՝ չկարդացված հաղորդագրությունների քանակով
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { useConversations } from '@/lib/chat';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { styles } from '@/lib/ui';

export function ChatButton() {
  const { unreadTotal } = useConversations();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`Չաթ${unreadTotal ? `, ${unreadTotal} նոր` : ''}`} onPress={() => router.push('/chats')} hitSlop={12}>
      <Text style={[styles.muted, unreadTotal ? { color: colors.brandText, fontWeight: '700' } : null]}>💬{unreadTotal ? ` ${unreadTotal}` : ''}</Text>
    </Pressable>
  );
}

/** 🛡 «Մատակարար»-ի թիմի համար՝ ադմինի էջ (SPEC §90) */
export function PlatformLink() {
  const { isPlatformAdmin } = useStore();
  if (!isPlatformAdmin) return null;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Ադմին" onPress={() => router.push('/platform')} hitSlop={12}>
      <Text style={[styles.muted, { fontWeight: '700' }]}>🛡 Ադմին</Text>
    </Pressable>
  );
}
