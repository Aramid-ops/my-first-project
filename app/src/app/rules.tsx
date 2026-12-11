// SPEC §125. 📜 Կանոնադրություն. դիրքերը և ինչ են տալիս (բոլոր դերերին՝ նույն կանոնները)
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { colors } from '@/lib/theme';
import { Card, Screen, styles, Title } from '@/lib/ui';
import { HelpBox } from '@/components/guide';

const levels: { mark: string; name: string; bg: string; how: string; gives: string[] }[] = [
  { mark: '🔒', name: 'Չստուգված', bg: '#B3261E', how: 'Գրանցվելուց հետո', gives: ['Կարող եք միայն դիտել', 'Պատվեր, առաջարկ, միանալու հայտ՝ փակ է', 'Լրացրեք «👤 Ես» էջի կետերը (ժամկետ չկա)'] },
  { mark: '✓', name: 'Ստուգված', bg: '#228E5C', how: 'Բոլոր կետերը լրացված են. ֆիրմայի հրավիրած աշխատողը՝ միանգամից', gives: ['Պատվեր, առաջարկ, համագործակցություն', 'Ձեր անվան կողքին՝ ✓ նշան', 'Պարզ քարտ՝ կլոր օղակով'] },
  { mark: '✦', name: 'Ակտիվ', bg: '#4F1C27', how: 'Առաջին իրական գործից հետո (պատվեր, առաքում, գրանցված վճարում)', gives: ['Նոր գլխավոր քարտ', '🤖 ԱԲ օգնական (խանութ՝ 28 օրում 8 պատվեր)', 'Ցանկերում՝ ✦ նշան'] },
  { mark: '🥇', name: 'Ոսկե', bg: '#D4A537', how: '🛡 Վստահության ինդեքս ≥ 90 (հաշվվում է ամեն գիշեր, վերջին 90 օրով)', gives: ['🥇 Ոսկե մատակարար / գնորդ / հաշվապահ', 'Ոսկե քարտ և նշան բոլորի մոտ', 'Ինդեքսն իջնելիս՝ Ոսկեն հանվում է'] },
];

const trust: { who: string; rows: string[] }[] = [
  { who: '🏪 Խանութ', rows: ['կանոնավոր պատվերներ', 'ուշացած պարտք չկա', 'վերադարձ ≤ 3%', '👍 մատակարարներից'] },
  { who: '🏭 Մատակարար', rows: ['շատ պատվեր համակարգով', 'վերադարձ ≤ 2%', 'ժամանակին առաքում ≥ 95%', 'խնդիրներ ≤ 2%', '👍 խանութներից'] },
  { who: '🧾 Հաշվապահ', rows: ['≥ 95% վճարումները՝ 24 ժամում', 'միջին ժամանակը ≤ 4 ժամ', '👍 խանութներից'] },
];

export default function Rules() {
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title>📜 Կանոնադրություն</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <HelpBox id="rules" />
        {levels.map((l) => (
          <Card key={l.name} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: l.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#fff', fontSize: 18, fontWeight: '800' }}>{l.mark}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.strong, { fontSize: 17 }]}>{l.name}</Text>
                <Text style={styles.muted}>{l.how}</Text>
              </View>
            </View>
            {l.gives.map((g) => <Text key={g} style={styles.body}>• {g}</Text>)}
          </Card>
        ))}
        <Text style={[styles.strong, { fontSize: 16, marginTop: 6 }]}>🛡 Վստահության ինդեքս (0–100)</Text>
        {trust.map((t) => (
          <Card key={t.who} style={{ gap: 4 }}>
            <Text style={styles.strong}>{t.who}</Text>
            {t.rows.map((r) => <Text key={r} style={styles.body}>• {r}</Text>)}
          </Card>
        ))}
        <Card style={{ gap: 4 }}>
          <Text style={styles.strong}>👍 / 👎 և միավորներ</Text>
          <Text style={styles.body}>• 👍 կարելի է դնել ամեն պատվերի և ամեն վճարման համար (մեկ անգամ)</Text>
          <Text style={styles.body}>• 👎՝ միայն պատճառը գրելով</Text>
          <Text style={styles.body}>• ✨ Ամեն օր առաջին բացելիս՝ երեկվա «+N» միավորը</Text>
          <Text style={styles.body}>• 🕵️ Հետախույզ՝ տնօրեն ունեցող ֆիրմայի մենեջերներին</Text>
        </Card>
      </ScrollView>
    </Screen>
  );
}
