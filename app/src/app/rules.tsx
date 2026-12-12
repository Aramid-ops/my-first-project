// SPEC §125, §135, §139. 📜 Կանոնադրություն. ամեն դեր տեսնում է միայն իրեն վերաբերողը
import { router } from 'expo-router';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { HelpBox } from '@/components/guide';
import { staffKind } from '@/lib/flow';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Card, Screen, styles, Title } from '@/lib/ui';

/** shop՝ սպառող, sup՝ մատակարար (տնօրեն/մենեջեր), acc՝ հաշվապահ, staff՝ պահեստ/վարորդ/բանվոր */
type Who = 'shop' | 'sup' | 'acc' | 'staff';

const GOLD: Record<Who, string> = { shop: '🥇 Ոսկե գնորդ', sup: '🥇 Ոսկե մատակարար', acc: '🥇 Ոսկե հաշվապահ', staff: '🥇 Ոսկե նշան' };

const levels = (w: Who): { mark: string; name: string; bg: string; how: string; gives: string[] }[] => [
  { mark: '🔒', name: 'Չստուգված', bg: '#B3261E', how: 'Գրանցվելուց հետո', gives: ['Կարող եք միայն դիտել', 'Պատվեր, առաջարկ, միանալու հայտ՝ փակ է', 'Լրացրեք «👤 Ես» էջի կետերը (ժամկետ չկա)'] },
  { mark: '✓', name: 'Ստուգված', bg: '#228E5C', how: 'Բոլոր կետերը լրացված են. ֆիրմայի հրավիրած աշխատողը՝ միանգամից', gives: ['Պատվեր, առաջարկ, համագործակցություն', 'Ձեր անվան կողքին՝ ✓ նշան', 'Օղակ + «Այսօր» քարտ'] },
  { mark: '✦', name: 'Ակտիվ', bg: '#4F1C27', how: 'Առաջին իրական գործից հետո (պատվեր, առաքում, գրանցված վճարում)', gives: ['Նոր գլխավոր քարտ', ...(w === 'shop' ? ['🤖 ԱԲ օգնական (28 օրում 8 պատվեր)'] : []), 'Ցանկերում՝ ✦ նշան'] },
  { mark: '🥇', name: 'Ոսկե', bg: '#D4A537', how: '🛡 Վստահության ինդեքս ≥ 90 (հաշվվում է ամեն գիշեր, վերջին 90 օրով)', gives: [GOLD[w], 'Ոսկե քարտ և նշան բոլորի մոտ', 'Ինդեքսն իջնելիս՝ Ոսկեն հանվում է'] },
];

const trust: Partial<Record<Who, { who: string; rows: string[] }>> = {
  shop: { who: '🏪 Սպառող', rows: ['կանոնավոր պատվերներ', 'ուշացած պարտք չկա', 'վերադարձ ≤ 3%', '👍 մատակարարներից'] },
  sup: { who: '🏭 Մատակարար', rows: ['շատ պատվեր համակարգով', 'վերադարձ ≤ 2%', 'ժամանակին առաքում ≥ 95%', 'խնդիրներ ≤ 2%', '👍 սպառողներից'] },
  acc: { who: '🧾 Հաշվապահ', rows: ['≥ 95% վճարումները՝ 24 ժամում', 'միջին ժամանակը ≤ 4 ժամ', '👍 սպառողներից'] },
};

/** Ֆիրմայի ներքին կանոններ. sup՝ բոլորը, մյուս աշխատողները՝ միայն «Նոր աշխատակից»։
 *  boss/mgr՝ տողեր միայն տնօրենի կամ միայն մենեջերի համար (§139) */
type Rule = { title: string; rows: string[]; boss?: string[]; mgr?: string[]; supOnly?: boolean };
const firmRules: Rule[] = [
  { title: '👑 Տնօրեն', supOnly: true, rows: [], boss: [
    'Դուք եք ֆիրմայի ղեկավարը. տեսնում եք բոլոր ճյուղերը, մենեջերներին, գծերը, սպառողները և ամեն գործողություն',
    'Դուք եք որոշում. ով է աշխատում ֆիրմայում և ինչ դերով',
    'ով ինչ է տեսնում և անում (🔐 Թույլտվություններ)',
    'ում մոտ է գնում ընդունված պատվերը',
    'ամեն մենեջերի ամսվա պլանը և նրա սպառողները',
    'երբ է պահեստը գույքագրում անում (🗓 Գույքագրման օրեր)',
    'Սխալ գործարքը կարող եք չեղարկել 48 ժամում',
    'Ճյուղեր բացում և մենեջերներ նշանակում եք միայն դուք',
  ], mgr: [
    'Տնօրենը տեսնում է ֆիրմայի բոլոր ճյուղերը, մենեջերներին, գծերը և սպառողները',
    'Տնօրենն է որոշում թիմը, թույլտվությունները, պլանը և գույքագրման օրերը',
    'Տնօրեն ունեցող ֆիրմայում ճյուղեր բացում և մենեջերներ նշանակում է միայն տնօրենը',
    'Տնօրեն չկա՞. կարող եք հրավիրել նրան «👑 Հրավիրել տնօրենին» կոճակով',
  ] },
  { title: '🕵️ Հետախույզ', supOnly: true, rows: [
    'Հավելվածի բոլոր սպառողները (սպառողներ, ռեստորաններ, սրճարաններ և այլն)՝ մեկ տեղում',
    'Գրեք ձեր ապրանքի անունը (օր.՝ «ձեթ»). ամեն սպառողի կողքին կտեսնեք գույն.',
    '🟡 Գնում է ձեր գնից թանկ — արժե առաջարկել',
    '🟢 Գնում է ձեր գնից էժան',
    '⚪ Գնում է մոտավորապես ձեր գնով',
    '🔴 Չի գնում այս ապրանքը',
    '✓ Արդեն գնում է ձեզանից',
    'Կարող եք փնտրել միայն ձեր ապրանքները. ուրիշ ապրանքի համար Հետախույզը չի պատասխանում',
  ], mgr: ['Միայն տնօրեն ունեցող ֆիրմայի մենեջերներին'] },
  { title: '🔀 Ճյուղեր', supOnly: true, rows: [
    'Սպառողների համար ամեն ճյուղ առանձին մատակարար է՝ իր անունով, ապրանքներով, գներով, պատվերներով, սպառողներով և գծերով',
    'Ճյուղից ճյուղ՝ գլխավոր էջի «⇄ ճյուղ» կոճակով. կոճակի վրա՝ մյուս ճյուղերի նոր պատվերների թիվը',
    'Նոր պատվերի ծանուցումը գալիս է նաև, երբ այլ ճյուղում եք',
    'Այլ ճյուղի չաթը և թիմը երևում են միայն այդ ճյուղ անցնելուց հետո',
  ], mgr: ['Տնօրեն չունեցող մենեջերը կարող է բացել մինչև 10 ճյուղ'] },
  { title: '👥 Նոր աշխատակից', rows: [
    'Աշխատակիցը միանում է միայն հրավերով. գրանցվելիս անունը և հեռախոսը լրացվում են ինքնաշխատ',
    'Ամեն նոր աշխատակից սկսում է «🔒 Չստուգված» դիրքից. դիրքը բարձրանում է աշխատանքով',
    'Հեռացված աշխատակիցն այլևս չի տեսնում ֆիրմայի տվյալները',
  ], boss: ['Դերը (մենեջեր, պահեստ, վարորդ, բանվոր, հաշվապահ) և թույլտվությունները որոշում եք դուք'],
    mgr: ['Դերը (մենեջեր, պահեստ, վարորդ, բանվոր, հաշվապահ) և թույլտվությունները որոշում է տնօրենը կամ մենեջերը'] },
];

export default function Rules() {
  const { session, employees } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const who: Who = session?.kind === 'shop' ? 'shop'
    : !me ? 'staff'
    : me.role === 'admin' || me.role === 'manager' ? 'sup'
    : me.role === 'staff' && staffKind(me.department) === 'accounting' ? 'acc' : 'staff';
  const boss = me?.role === 'admin';
  const t = trust[who];
  // 👑 տնօրենին՝ կառավարման կանոնները վերևում
  const firm = me ? firmRules.filter((r) => who === 'sup' || !r.supOnly).map((r) => (
          <Card key={r.title} style={{ gap: 4 }}>
            <Text style={styles.strong}>{r.title}</Text>
            {[...((boss ? r.boss : r.mgr) ?? []), ...r.rows].map((x) => <Text key={x} style={styles.body}>• {x}</Text>)}
          </Card>
        )) : null;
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
        {boss ? firm : null}
        {levels(who).map((l) => (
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
        {t ? (
          <>
            <Text style={[styles.strong, { fontSize: 16, marginTop: 6 }]}>🛡 Վստահության ինդեքս (0–100)</Text>
            <Card style={{ gap: 4 }}>
              <Text style={styles.strong}>{t.who}</Text>
              {t.rows.map((r) => <Text key={r} style={styles.body}>• {r}</Text>)}
            </Card>
          </>
        ) : null}
        <Card style={{ gap: 4 }}>
          <Text style={styles.strong}>👍 / 👎 և միավորներ</Text>
          <Text style={styles.body}>• 👍 կարելի է դնել ամեն պատվերի և ամեն վճարման համար (մեկ անգամ)</Text>
          <Text style={styles.body}>• 👎՝ միայն պատճառը գրելով</Text>
          <Text style={styles.body}>• ✨ Ամեն օր առաջին բացելիս՝ երեկվա «+N» միավորը</Text>
        </Card>
        {boss ? null : firm}
      </ScrollView>
    </Screen>
  );
}
