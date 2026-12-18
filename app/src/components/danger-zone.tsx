// «🚪 Դուրս գալ ֆիրմայից» / «🗄 Փակել ֆիրման» (§120) և «🗑 Ջնջել հաշիվը» (SPEC §55). զգուշացում + հաստատում՝ մարդու սեփական կոդով (P-…)
import { t } from '@/lib/i18n';
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { firmHasAdmin } from '@/lib/rules';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Field, styles } from '@/lib/ui';
import { head, thin } from '@/components/thin';

type Mode = 'leave' | 'close' | 'delete';

/** օր.ամիս.տարի (03.06.2027) */
const fmt = (d: Date) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
const sixMonths = () => {
  const d = new Date();
  d.setMonth(d.getMonth() + 6);
  return fmt(d);
};

export function DangerZone() {
  const { session, reload, employees, firms } = useStore();
  const [mode, setMode] = useState<Mode | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const employee = session?.kind === 'employee';
  const me = employee ? employees.find((e) => e.id === session.employeeId) : undefined;
  // ինքը բացած ֆիրմայի միակ մենեջերը կամ ղեկավարը՝ դուրս գալու փոխարեն փակում է ֆիրման
  const canClose = !!me && (me.role === 'admin'
    || (me.role === 'manager' && !firmHasAdmin(employees, firms.find((f) => f.id === me.firmId))));
  const solo = canClose && !employees.some((e) => e.firmId === me?.firmId && e.id !== me?.id && e.active !== false && (e.role === 'admin' || e.role === 'manager'));

  const warn: Record<Mode, { title: string; lines: string[]; btn: string }> = {
    leave: {
      title: t('🚪 Դուրս գալ ֆիրմայից'),
      lines: [
        t('Այլևս մուտք չեք ունենա ֆիրմայի պատվերներին, գնորդներին և չաթերին'),
        t('Ձեր գնորդները կմնան առանց մենեջերի. ղեկավարը կնշանակի նորին'),
        t('Ֆիրմայի պատմության մեջ կմնաք որպես «նախկին աշխատող»'),
        t('Ձեր հաշիվը, դիրքը, միավորները և գնահատականները մնում են ձեզ'),
        t('Նորից միանալու համար՝ ֆիրմայի նոր հրավերի կոդով'),
      ],
      btn: t('Դուրս գալ'),
    },
    close: {
      title: t('🗄 Փակել ֆիրման'),
      lines: [
        t('Ֆիրման կփակվի. գնորդները պատվեր տալ չեն կարողանա'),
        t('Բոլոր աշխատողների հաշիվները մնում են (դատարկ). կարող են միանալ ուրիշ ֆիրմայի'),
        t('Ձեր գնորդների ցուցակը (անուն, կոդ) մնում է ձեզ մոտ'),
        t('Պատմությունն ու պարտքերը մնում են գնորդների մոտ'),
      ],
      btn: t('Փակել ֆիրման'),
    },
    delete: {
      title: t('🗑 Ջնջել հաշիվը'),
      lines: [
        ...(employee ? [t('Դուրս կգաք ֆիրմայից (պատմության մեջ՝ «նախկին աշխատող»)')] : []),
        ...(session?.kind === 'shop' ? [t('Ձեր հաշիվը կթաքցվի որոնումից. մատակարարների մոտ պատմությունն ու պարտքերը մնում են')] : []),
        t('Ծանուցումներ այլևս չեն գա'),
        t('Մինչև {d} (6 ամիս) կարող եք վերականգնել՝ մուտք գործելով նույն էլ. փոստով', { d: sixMonths() }),
        t('Դրանից հետո հաշիվը կջնջվի ամբողջությամբ'),
      ],
      btn: t('Ջնջել հաշիվը'),
    },
  };

  const run = async () => {
    if (!mode) return;
    setBusy(true);
    setErr(null);
    const fn = { leave: 'leave_firm', close: 'close_my_firm', delete: 'delete_my_account' }[mode];
    const { error } = await supabase.rpc(fn, { p_code: code.trim() });
    setBusy(false);
    if (error) return setErr(error.message);
    setMode(null);
    setCode('');
    await reload();
    router.replace('/');
  };

  const w = mode ? warn[mode] : null;
  return (
    <View style={{ gap: 8, marginTop: 16 }}>
      {employee && !solo ? <Button kind="outline" label={t("🚪 Դուրս գալ ֆիրմայից")} onPress={() => setMode('leave')} /> : null}
      {canClose ? <Button kind="outline" label={t("🗄 Փակել ֆիրման")} onPress={() => setMode('close')} /> : null}
      <Pressable accessibilityRole="button" onPress={() => setMode('delete')} hitSlop={8}>
        <Text style={{ color: colors.danger, textAlign: 'center', fontWeight: '400', paddingVertical: 8 }}>{t('🗑 Ջնջել հաշիվը')}</Text>
      </Pressable>
      <Modal visible={!!mode} transparent animationType="fade" onRequestClose={() => setMode(null)}>
        <Pressable accessibilityLabel={t("Փակել")} onPress={() => setMode(null)} style={{ flex: 1, backgroundColor: 'rgba(23,32,28,0.45)', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: colors.bg, borderRadius: 20, padding: 20, gap: 10, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
            {w ? (
              <>
                <Text style={[styles.strong, { fontSize: 18 }]}>{w.title}</Text>
                <Text style={{ color: colors.warnText, fontWeight: '400' }}>{t('⚠️ Ուշադրություն')}</Text>
                {w.lines.map((l) => <Text key={l} style={styles.body}>• {l}</Text>)}
                <Field label={t("Հաստատելու համար գրեք ձեր կոդը (P-…)")} value={code} onChangeText={(v) => setCode(v.toUpperCase())} />
                {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" label={t("Չեղարկել")} onPress={() => setMode(null)} style={{ flex: 1 }} />
                  <Button kind="dark" label={busy ? '…' : w.btn} disabled={busy || code.trim().length < 3} onPress={run} style={{ flex: 1 }} />
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

/** Ջնջված հաշվի էկրան (մուտքի էջում). վերականգնել մինչև ժամկետը */
export function RestoreAccount({ until }: { until: string }) {
  const { reload, signOut } = useStore();
  const [err, setErr] = useState<string | null>(null);
  return (
    <View style={[thin(), { gap: 12 }]}>
      <Text style={head()}>{t('Ձեր հաշիվը ջնջված է')}</Text>
      <Text style={styles.body}>{t('Կարող եք վերականգնել մինչև {d}։ Ֆիրմայի աշխատանքը չի վերադառնա, բայց ձեր դիրքը, միավորները և գնահատականները՝ այո։', { d: fmt(new Date(until)) })}</Text>
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      <Button label={t("↩️ Վերականգնել հաշիվը")} onPress={async () => {
        const { error } = await supabase.rpc('restore_my_account');
        if (error) return setErr(error.message);
        await reload();
      }} />
      <Button kind="outline" label={t("Դուրս գալ")} onPress={signOut} />
    </View>
  );
}
