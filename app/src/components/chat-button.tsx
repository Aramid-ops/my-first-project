// 💬 վերևի անկյունում՝ չկարդացված հաղորդագրությունների քանակով
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { Pressable, Text } from 'react-native';

import { useConversations } from '@/lib/chat';
import { colors } from '@/lib/theme';
import { styles } from '@/lib/ui';

export function ChatButton() {
  const { unreadTotal } = useConversations();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${t('Չաթ')}${unreadTotal ? t(', {n} նոր', { n: unreadTotal }) : ''}`} onPress={() => router.push('/chats')} hitSlop={12}>
      <Text style={[styles.muted, unreadTotal ? { color: colors.brandText, fontWeight: '400' } : null]}>💬{unreadTotal ? ` ${unreadTotal}` : ''}</Text>
    </Pressable>
  );
}

