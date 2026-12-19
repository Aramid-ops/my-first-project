// SPEC §63, §222. 🏢 Ֆիրմա և թիմ՝ ինքնուրույն մենեջերի համար (ֆիրմայում ստուգված ղեկավար չկա)։
// 1) 🏢 Գրանցեք ֆիրման (ինքը՝ տնօրեն, կամ 👑 տնօրենի կոդ) → մենք ստուգում ենք, 2) Ինչ է տալիս թիմը,
// 3) հրավիրել կոդով (պահեստ, հաշվետար, առաքման բաժին, վարորդ), 4) թիմի ցանկը
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { RewardBadge, useTeamBadges } from '@/components/reward';
import { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { ArchiveButton } from '@/components/archive-kit';
import { InviteHint, InviteSend } from '@/components/invite-send';
import { directorLink, inviteLink } from '@/lib/links';
import { firmHasAdmin, normalizePhone } from '@/lib/rules';
import { RowCard } from '@/components/home-kit';
import { crewTitle } from '@/lib/flow';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import type { EmployeeRole } from '@/lib/types';
import { Button, Card, Chips, CopyRow, Field, Screen, styles, Title } from '@/lib/ui';
import { HelpBox } from '@/components/guide';
import { SelfFirmCard, useFirmClaim } from '@/components/self-firm';
import { Focus, head } from '@/components/thin';

// §127. «🚚 Առաքման բաժին»-ը խումբ է (առանձին ղեկավար չունի). բացվում են վարորդ / առաքիչ / բանվոր
type Who = 'store' | 'accountant' | 'driver' | 'courier' | 'loader';
const DELIVERY: Who[] = ['driver', 'courier', 'loader'];
const WHO: { value: Who; label: string; role: EmployeeRole; department: string }[] = [
  { value: 'store', label: '📦 Պահեստ', role: 'staff', department: 'Պահեստ' },
  { value: 'accountant', label: '🧮 Հաշվետար', role: 'staff', department: 'Հաշվապահություն' },
  { value: 'driver', label: '🚗 Վարորդ', role: 'driver', department: '' },
  { value: 'courier', label: '🚶 Առաքիչ', role: 'driver', department: 'Առաքիչ' },
  { value: 'loader', label: '💪 Բանվոր', role: 'driver', department: 'Բանվոր' },
];
const BENEFITS = [
  '📦 Պահեստը տեսնում է պատվերը և պատրաստում',
  '🧮 Հաշվետարը ստանում է հաշիվը և վճարումները',
  '🚚 Առաքման բաժինը (💪 բանվոր, 🚶 առաքիչ, 🚗 վարորդ)՝ բարձում, ստուգում և առաքում',
  '➜ Ընդունած պատվերը մեկ սեղմումով փոխանցում ես նրանց, և նրանք անմիջապես ստանում են ծանուցում',
  '🏪 Գնորդները տեղեկանում են, երբ պատվերը ճանապարհին է և առաքված',
  '🗂 Ձեր սեփական վիրտուալ կառավարման համակարգը՝ առանց թղթերի և զանգերի',
];

export default function Team() {
  const badges = useTeamBadges();   // §142. ⭐ աստղերը
  const s = useStore();
  const [inv, setInv] = useState<{ name: string; who: Who; phone: string }>({ name: '', who: 'store', phone: '' });
  const [code, setCode] = useState<{ code: string; phone: string; name: string } | null>(null);
  const [dcode, setDcode] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const [ver, setVer] = useState(0);
  const claim = useFirmClaim(ver);

  if (s.session?.kind !== 'employee') return <Redirect href="/" />;
  const me = s.employees.find((e) => e.id === (s.session as { employeeId: string }).employeeId);
  const firm = s.firms.find((f) => f.id === me?.firmId);
  // Թիմ բացում է միայն մենեջերը. ստուգված ֆիրմայում թիմը տնօրենինն է
  if (!me || !firm || me.role !== 'manager' || firmHasAdmin(s.employees, firm)) return <Redirect href="/manager" />;
  const team = s.employees.filter((e) => e.firmId === me.firmId && e.id !== me.id && e.active !== false && (e.role === 'staff' || e.role === 'driver'));
  const who = WHO.find((w) => w.value === inv.who)!;

  const invite = async () => {
    const r = await s.inviteEmployee(inv.name.trim(), who.role, who.department, inv.phone);
    setErr(r.error ?? null);
    if (r.code) {
      setCode({ code: r.code, phone: normalizePhone(inv.phone), name: inv.name.trim() });
      setInv({ name: '', who: inv.who, phone: '' });
      s.sync();
    }
  };
  const getDirectorCode = async () => {
    const { data, error } = await supabase.rpc('director_code');
    setErr(error?.message ?? null);
    if (data) setDcode(data as string);
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 4 }}>
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.replace('/manager')} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={firm.name}>{t('🏢 Ֆիրմա և թիմ')}</Title>
      </View>
      <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        {/* §222. ամենավերևում՝ ֆիրմայի գրանցումը (առանց դրա՝ մասնակի հնարավորություններ) */}
        <Card style={{ gap: 8, borderWidth: 1.5, borderColor: colors.brandText }}>
          <Text style={head()}>{t('🏢 Գրանցեք ֆիրման')}</Text>
          <Text style={styles.body}>{t('Հիմա աշխատում եք որպես ինքնուրույն մենեջեր։ Լրիվ հնարավորությունները՝ Հետախույզ (ով ինչ գնով է գնում), թիմի իրավունքներ, գծերի կառավարում և այլն, բացվում են ֆիրման գրանցելուց հետո։')}</Text>
          {claim?.status === 'pending' ? (
            <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t('⏳ {a} ուղարկել է տվյալները. ստուգում ենք (մինչև 24 ժամ)', { a: claim.name ?? t('Տնօրենը') })}</Text>
          ) : null}
        </Card>
        {claim?.status !== 'pending' ? <SelfFirmCard onSent={() => setVer((v) => v + 1)} /> : null}
        <Card style={{ gap: 10 }}>
          <Text style={head()}>{t('2. Կամ հրավիրեք տնօրենին')}</Text>
          <Text style={styles.muted}>
            {t('Հրավիրեք ֆիրմայի տնօրենին կամ ձեր անմիջական ղեկավարին։ Նա լրացնում է ֆիրմայի անունը, ՀՎՀՀ-ն, հասցեն և ֆիրմային պատկանող հեռախոսը։ Մենք ստուգում ենք 24 ժամում → ֆիրման ստանում է «✓ Ստուգված» նշանը և որոնման մեջ հայտնվում է վերևում։')}
          </Text>
          <Text style={styles.muted}>{t('Տնօրենից հետո գծերը, օրերը, ժամերը և ով որ գծում է՝ որոշում է տնօրենը։')}</Text>
          {claim?.status === 'rejected' ? <Text style={{ color: colors.warnText }}>{t('Նախորդ հայտը չհաստատվեց. տվեք նոր կոդ')}</Text> : null}
          {dcode ? (
            <View style={{ backgroundColor: colors.primarySoft, borderRadius: 12, padding: 12, gap: 8 }}>
              <InviteSend code={dcode} phone="" firm={firm.name}
                text={t('Բարև։ Հրավիրում եմ ձեզ որպես «{a}»-ի տնօրեն «Մատակարար» հավելվածում։ Բացեք հղումը (գործում է 7 օր)՝ {b}', { a: firm.name, b: directorLink(dcode) })} />
              <CopyRow label={t("Հղում")} value={directorLink(dcode)} />
              <CopyRow label={t("Կոդ")} value={dcode} />
              <Text style={styles.muted}>{t('Գործում է 7 օր։')}</Text>
            </View>
          ) : (
            <Button kind="dark" label={t("👑 Ստանալ տնօրենի կոդ")} onPress={getDirectorCode} />
          )}
        </Card>
        {/* §195. գլխավորը՝ թիմի չափը (բորդո) */}
        <HelpBox id="team" />
        <Focus side="firm" label={t("Իմ թիմը")} value={`${team.length + 1}`} sub={team.length ? t('մարդ՝ ձեզ հետ միասին') : t('դեռ միայն դուք եք')} />
        <Card style={{ gap: 8 }}>
          <Text style={head()}>{t('Ինչ է տալիս թիմը')}</Text>
          {BENEFITS.map((b) => <Text key={b} style={styles.body}>{t(b)}</Text>)}
        </Card>

        <Card style={{ gap: 10 }}>
          <Text style={head()}>{t('Հրավիրել կոդով')}</Text>
          <Chips
            options={[...WHO.filter((w) => !DELIVERY.includes(w.value)).map((w) => ({ value: w.value as string, label: t(w.label) })), { value: 'delivery', label: t('🚚 Առաքման բաժին') }]}
            value={DELIVERY.includes(inv.who) ? 'delivery' : inv.who}
            onChange={(v) => setInv({ ...inv, who: v === 'delivery' ? 'driver' : (v as Who) })}
          />
          {DELIVERY.includes(inv.who) ? (
            <Chips options={WHO.filter((w) => DELIVERY.includes(w.value)).map((w) => ({ value: w.value, label: t(w.label) }))} value={inv.who} onChange={(v) => setInv({ ...inv, who: v })} />
          ) : null}
          <Field label={t("Անուն")} value={inv.name} onChangeText={(v) => setInv({ ...inv, name: v })} />
          <Field label={t("Հեռախոս")} value={inv.phone} onChangeText={(v) => setInv({ ...inv, phone: v })} keyboardType="phone-pad" />
          <Button label={t("Ստանալ հրավերի կոդ")} disabled={inv.name.trim().length < 2} onPress={invite} />
          <InviteHint />
          {code ? (
            <View style={{ backgroundColor: colors.primarySoft, borderRadius: 12, padding: 12, gap: 8 }}>
              <Text style={styles.body}>{t('Ուղարկեք կոդը {name}-ին', { name: code.name })}{code.phone.length > 4 ? ` (${code.phone})` : ''}:</Text>
              <InviteSend code={code.code} phone={code.phone} firm={firm.name} />
              <CopyRow label={t("Հղում")} value={inviteLink(code.code)} />
              <CopyRow label={t("Կոդ")} value={code.code} />
              <Text style={styles.muted}>{t('Մեկ անգամյա է և գործում է 48 ժամ։')}</Text>
            </View>
          ) : null}
        </Card>

        <Text style={[head(), { marginLeft: 4 }]}>{t('Թիմը · {a}', { a: team.length })}</Text>
        <RowCard title={t("📥 Ով է ստանում ընդունված պատվերը")} sub={t("լռելյայն՝ բոլոր ներքին աշխատողները")} onPress={() => router.push('/firm/recipients')} />
        {team.length === 0 ? <Text style={styles.muted}>{t('Դեռ մարդ չկա։ Հրավիրեք վերևից')}</Text> : null}
        {team.map((e) => (
          <View key={e.id} style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.strong} numberOfLines={1}>{e.name}</Text>
              {badges[e.id] ? <RewardBadge star={badges[e.id]} /> : null}
            </View>
            <Text style={styles.muted}>{e.role === 'driver' ? crewTitle(e) : e.department ?? t('աշխատող')}{e.hasAccount ? '' : t(' · ⏳ դեռ չի միացել')}</Text>
            <ArchiveButton kind="employee" refId={e.id} title={t('🗄 Հեռացնել՝ {a}', { a: e.name })}>
              <Text style={{ color: colors.warnText }}>🗄</Text>
            </ArchiveButton>
          </View>
        ))}

        {err ? <Text style={{ color: colors.danger }}>{err}</Text> : null}
      </ScrollView>
    </Screen>
  );
}
