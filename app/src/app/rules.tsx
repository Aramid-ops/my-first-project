// SPEC §125, §135, §139. 📜 Կանոնադրություն. ամեն դեր տեսնում է միայն իրեն վերաբերողը
import { t } from '@/lib/i18n';
import { ScrollView, Text, View } from 'react-native';

import { HelpBox } from '@/components/guide';
import { staffKind } from '@/lib/flow';
import { useStore } from '@/lib/store';
import { colors } from '@/lib/theme';
import { Card, Screen, styles } from '@/lib/ui';
import { cap, head, PageHead, thin } from '@/components/thin';

/** shop՝ գնորդ, sup՝ մատակարար (տնօրեն/մենեջեր), acc՝ հաշվապահ, staff՝ պահեստ/վարորդ/բանվոր */
type Who = 'shop' | 'sup' | 'acc' | 'staff';

const GOLD = (): Record<Who, string> => ({ shop: t('🥇 Ոսկե գնորդ'), sup: t('🥇 Ոսկե մատակարար'), acc: t('🥇 Ոսկե հաշվապահ'), staff: t('🥇 Ոսկե նշան') });

const levels = (w: Who): { mark: string; name: string; bg: string; how: string; gives: string[] }[] => [
  { mark: '🔒', name: t('Չստուգված'), bg: '#B3261E', how: t('Գրանցվելուց հետո'), gives: [t('Կարող եք միայն դիտել'), t('Պատվեր, առաջարկ, միանալու հայտ՝ փակ է'), t('Լրացրեք «👤 Ես» էջի կետերը (ժամկետ չկա)')] },
  { mark: '✓', name: t('Ստուգված'), bg: '#228E5C', how: t('Բոլոր կետերը լրացված են. ֆիրմայի հրավիրած աշխատողը՝ միանգամից'), gives: [t('Պատվեր, առաջարկ, համագործակցություն'), t('Ձեր անվան կողքին՝ ✓ նշան'), t('Օղակ + «Այսօր» քարտ')] },
  { mark: '✦', name: t('Ակտիվ'), bg: '#4F1C27', how: t('Առաջին իրական գործից հետո (պատվեր, առաքում, գրանցված վճարում)'), gives: [t('Նոր գլխավոր քարտ'), ...(w === 'shop' ? [t('🤖 ԱԲ օգնական (28 օրում 8 պատվեր)')] : []), t('Ցանկերում՝ ✦ նշան')] },
  { mark: '🥇', name: t('Ոսկե'), bg: '#D4A537', how: t('🛡 Վստահության ինդեքս ≥ 90 (հաշվվում է ամեն գիշեր, վերջին 90 օրով)'), gives: [GOLD()[w], t('Ոսկե քարտ և նշան բոլորի մոտ'), t('Ինդեքսն իջնելիս՝ Ոսկեն հանվում է')] },
];

const trust = (): Partial<Record<Who, { who: string; rows: string[] }>> => ({
  shop: { who: t('🏪 Գնորդ'), rows: [t('կանոնավոր պատվերներ'), t('ուշացած պարտք չկա'), t('վերադարձ ≤ 3%'), t('👍 մատակարարներից')] },
  sup: { who: t('🏭 Մատակարար'), rows: [t('շատ պատվեր համակարգով'), t('վերադարձ ≤ 2%'), t('ժամանակին առաքում ≥ 95%'), t('խնդիրներ ≤ 2%'), t('👍 գնորդներից')] },
  acc: { who: t('🧾 Հաշվապահ'), rows: [t('≥ 95% վճարումները՝ 24 ժամում'), t('միջին ժամանակը ≤ 4 ժամ'), t('👍 գնորդներից')] },
});

/** Ֆիրմայի ներքին կանոններ. sup՝ բոլորը, մյուս աշխատողները՝ միայն «Նոր աշխատակից»։
 *  boss/mgr՝ տողեր միայն տնօրենի կամ միայն մենեջերի համար (§139) */
type Rule = { title: string; rows: string[]; boss?: string[]; mgr?: string[]; supOnly?: boolean };
const firmRules = (): Rule[] => [
  { title: t('👑 Տնօրեն'), supOnly: true, rows: [], boss: [
    t('Դուք եք ֆիրմայի ղեկավարը. տեսնում եք բոլոր ճյուղերը, մենեջերներին, գծերը, գնորդները և ամեն գործողություն'),
    t('Դուք եք որոշում. ով է աշխատում ֆիրմայում և ինչ դերով'),
    t('ով ինչ է տեսնում և անում (🔐 Թույլտվություններ)'),
    t('ում մոտ է գնում ընդունված պատվերը'),
    t('ամեն մենեջերի ամսվա պլանը և նրա գնորդները'),
    t('երբ է պահեստը գույքագրում անում (🗓 Գույքագրման օրեր)'),
    t('Սխալ գործարքը կարող եք չեղարկել 48 ժամում'),
    t('Ճյուղեր բացում և մենեջերներ նշանակում եք միայն դուք'),
  ], mgr: [
    t('Տնօրենը տեսնում է ֆիրմայի բոլոր ճյուղերը, մենեջերներին, գծերը և գնորդները'),
    t('Տնօրենն է որոշում թիմը, թույլտվությունները, պլանը և գույքագրման օրերը'),
    t('Տնօրեն ունեցող ֆիրմայում ճյուղեր բացում և մենեջերներ նշանակում է միայն տնօրենը'),
    t('Տնօրեն չկա՞. կարող եք հրավիրել նրան «👑 Հրավիրել տնօրենին» կոճակով'),
  ] },
  { title: t('🕵️ Հետախույզ'), supOnly: true, rows: [
    t('Հավելվածի բոլոր գնորդները (գնորդներ, ռեստորաններ, սրճարաններ և այլն)՝ մեկ տեղում'),
    t('Գրեք ձեր ապրանքի անունը (օր.՝ «ձեթ»). ամեն գնորդի կողքին կտեսնեք գույն.'),
    t('🟡 Գնում է ձեր գնից թանկ — արժե առաջարկել'),
    t('🟢 Գնում է ձեր գնից էժան'),
    t('⚪ Գնում է մոտավորապես ձեր գնով'),
    t('🔴 Չի գնում այս ապրանքը'),
    t('✓ Արդեն գնում է ձեզանից'),
    t('Կարող եք փնտրել միայն ձեր ապրանքները. ուրիշ ապրանքի համար Հետախույզը չի պատասխանում'),
  ], mgr: [t('Միայն տնօրեն ունեցող ֆիրմայի մենեջերներին')] },
  { title: t('🔀 Ճյուղեր'), supOnly: true, rows: [
    t('Գնորդների համար ամեն ճյուղ առանձին մատակարար է՝ իր անունով, ապրանքներով, գներով, պատվերներով, գնորդներով և գծերով'),
    t('Ճյուղից ճյուղ՝ գլխավոր էջի «⇄ ճյուղ» կոճակով. կոճակի վրա՝ մյուս ճյուղերի նոր պատվերների թիվը'),
    t('Նոր պատվերի ծանուցումը գալիս է նաև, երբ այլ ճյուղում եք'),
    t('Այլ ճյուղի չաթը և թիմը երևում են միայն այդ ճյուղ անցնելուց հետո'),
  ], mgr: [t('Տնօրեն չունեցող մենեջերը կարող է բացել մինչև 10 ճյուղ')] },
  { title: t('👥 Նոր աշխատակից'), rows: [
    t('Աշխատակիցը միանում է միայն հրավերով. գրանցվելիս անունը և հեռախոսը լրացվում են ինքնաշխատ'),
    t('Ամեն նոր աշխատակից սկսում է «🔒 Չստուգված» դիրքից. դիրքը բարձրանում է աշխատանքով'),
    t('Հեռացված աշխատակիցն այլևս չի տեսնում ֆիրմայի տվյալները'),
  ], boss: [t('Դերը (մենեջեր, պահեստ, վարորդ, բանվոր, հաշվապահ) և թույլտվությունները որոշում եք դուք')],
    mgr: [t('Դերը (մենեջեր, պահեստ, վարորդ, բանվոր, հաշվապահ) և թույլտվությունները որոշում է տնօրենը կամ մենեջերը')] },
];

export default function Rules() {
  const { session, employees } = useStore();
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const who: Who = session?.kind === 'shop' ? 'shop'
    : !me ? 'staff'
    : me.role === 'admin' || me.role === 'manager' ? 'sup'
    : me.role === 'staff' && staffKind(me.department) === 'accounting' ? 'acc' : 'staff';
  const boss = me?.role === 'admin';
  const tr = trust()[who];
  // 👑 տնօրենին՝ կառավարման կանոնները վերևում
  const firm = me ? firmRules().filter((r) => who === 'sup' || !r.supOnly).map((r) => (
          <Card key={r.title} style={{ gap: 4 }}>
            <Text style={head()}>{r.title}</Text>
            {[...((boss ? r.boss : r.mgr) ?? []), ...r.rows].map((x) => <Text key={x} style={styles.body}>• {x}</Text>)}
          </Card>
        )) : null;
  return (
    <Screen>
      <PageHead title={t("Կանոնադրություն")} />
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 40 }}>
        <HelpBox id="rules" />
        {boss ? firm : null}
        {levels(who).map((l, i) => (
          <Card key={l.name} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ width: 42, height: 42, borderRadius: 21, borderWidth: 1.5, borderColor: l.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: l.bg, fontSize: 18 }}>{l.mark}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 18, fontWeight: '300', color: colors.text }}>{i + 1}. {l.name}</Text>
                <Text style={styles.muted}>{l.how}</Text>
              </View>
            </View>
            {l.gives.map((g) => <Text key={g} style={styles.body}>• {g}</Text>)}
          </Card>
        ))}
        {tr ? (
          <>
            <Text style={[cap(), { marginTop: 6, marginLeft: 4 }]}>{t('🛡 ՎՍՏԱՀՈՒԹՅԱՆ ԻՆԴԵՔՍ (0–100)')}</Text>
            <Card style={{ ...thin(), gap: 4 }}>
              <Text style={head()}>{tr.who}</Text>
              {tr.rows.map((r) => <Text key={r} style={styles.body}>• {r}</Text>)}
            </Card>
          </>
        ) : null}
        <Card style={{ ...thin(), gap: 4 }}>
          <Text style={head()}>{t('👍 / 👎 և միավորներ')}</Text>
          <Text style={styles.body}>{t('• 👍 կարելի է դնել ամեն պատվերի և ամեն վճարման համար (մեկ անգամ)')}</Text>
          <Text style={styles.body}>{t('• 👎՝ միայն պատճառը գրելով')}</Text>
          <Text style={styles.body}>{t('• ✨ Ամեն օր առաջին բացելիս՝ երեկվա «+N» միավորը')}</Text>
        </Card>
        {boss ? null : firm}
      </ScrollView>
    </Screen>
  );
}
