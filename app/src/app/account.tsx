// 👤 Ես (աշխատող). իմ տվյալները, 🔑 հրավերի կոդ, 🛡 հարթակ (եթե ադմին եմ), դուրս գալ
import { Redirect, router } from 'expo-router';
import { Pressable, Text, View } from 'react-native';

import { PlatformLink } from '@/components/chat-button';
import { InviteButton } from '@/components/invite-button';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Button, Card, Screen, styles, Title } from '@/lib/ui';

const roleName: Record<string, string> = { admin: 'ղեկավար', manager: 'մենեջեր', staff: 'ներքին աշխատող', driver: 'վարորդ' };

export default function Account() {
  const { session, employees, firms, signOut } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  if (!me) return <Redirect href="/" />;
  const firm = firms.find((f) => f.id === me.firmId);
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24 }}>‹</Text>
        </Pressable>
        <Title sub={`${firm?.name ?? ''} · ${me.department ?? roleName[me.role]}`}>👤 {me.name}</Title>
      </View>
      <Card style={{ gap: 12 }}>
        {me.phone ? <Text style={styles.body}>📞 {me.phone}</Text> : null}
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'center' }}>
          <InviteButton />
          <Text style={styles.muted}>Եթե ուրիշ ֆիրմա ձեզ հրավիրել է՝ գրեք նրա կոդը</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <PlatformLink />
        </View>
      </Card>
      <Button kind="outline" label="Դուրս գալ" onPress={() => { signOut(); router.replace('/'); }} style={{ marginTop: 16 }} />
      <Text style={[styles.muted, { textAlign: 'center', marginTop: 8, color: colors.textMuted }]}>Մատակարար</Text>
    </Screen>
  );
}
