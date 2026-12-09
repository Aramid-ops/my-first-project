// 💼 Աշխատանք (SPEC §39, §80, §84.7). մեկ «🔑 Կոդ» դաշտ՝ հրավերի կոդ, S-/W-/F-/P- կամ անուն → չաթ; ներքևում՝ «Իմ կոդերը»
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { CodeCard } from '@/components/code-card';
import { MyCodes } from '@/components/my-code';
import { colors } from '@/lib/theme';
import { Screen, Title } from '@/lib/ui';

export default function Work() {
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub="Հրավերի կոդ, խանութ, ֆիրմա կամ մարդ">💼 Աշխատանք</Title>
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <CodeCard search />
        <MyCodes />
      </ScrollView>
    </Screen>
  );
}
