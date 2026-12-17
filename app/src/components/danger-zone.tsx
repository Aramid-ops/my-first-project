// «🚪 Դուրս գալ ֆիրմայից» / «🗄 Փակել ֆիրման» (§120) և «🗑 Ջնջել հաշիվը» (SPEC §55). զգուշացում + հաստատում՝ մարդու սեփական կոդով (P-…)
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
      title: '🚪 Դուրս գալ ֆիրմայից',
      lines: [
        'Այլևս մուտք չեք ունենա ֆիրմայի պատվերներին, գնորդներին և չաթերին',
        'Ձեր գնորդները կմնան առանց մենեջերի. ղեկավարը կնշանակի նորին',
        'Ֆիրմայի պատմության մեջ կմնաք որպես «նախկին աշխատող»',
        'Ձեր հաշիվը, դիրքը, միավորները և գնահատականները մնում են ձեզ',
        'Նորից միանալու համար՝ ֆիրմայի նոր հրավերի կոդով',
      ],
      btn: 'Դուրս գալ',
    },
    close: {
      title: '🗄 Փակել ֆիրման',
      lines: [
        'Ֆիրման կփակվի. գնորդները պատվեր տալ չեն կարողանա',
        'Բոլոր աշխատողների հաշիվները մնում են (դատարկ). կարող են միանալ ուրիշ ֆիրմայի',
        'Ձեր գնորդների ցուցակը (անուն, կոդ) մնում է ձեզ մոտ',
        'Պատմությունն ու պարտքերը մնում են գնորդների մոտ',
      ],
      btn: 'Փակել ֆիրման',
    },
    delete: {
      title: '🗑 Ջնջել հաշիվը',
      lines: [
        ...(employee ? ['Դուրս կգաք ֆիրմայից (պատմության մեջ՝ «նախկին աշխատող»)'] : []),
        ...(session?.kind === 'shop' ? ['Ձեր հաշիվը կթաքցվի որոնումից. մատակարարների մոտ պատմությունն ու պարտքերը մնում են'] : []),
        'Ծանուցումներ այլևս չեն գա',
        `Մինչև ${sixMonths()} (6 ամիս) կարող եք վերականգնել՝ մուտք գործելով նույն էլ. փոստով`,
        'Դրանից հետո հաշիվը կջնջվի ամբողջությամբ',
      ],
      btn: 'Ջնջել հաշիվը',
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
      {employee && !solo ? <Button kind="outline" label="🚪 Դուրս գալ ֆիրմայից" onPress={() => setMode('leave')} /> : null}
      {canClose ? <Button kind="outline" label="🗄 Փակել ֆիրման" onPress={() => setMode('close')} /> : null}
      <Pressable accessibilityRole="button" onPress={() => setMode('delete')} hitSlop={8}>
        <Text style={{ color: colors.danger, textAlign: 'center', fontWeight: '600', paddingVertical: 8 }}>🗑 Ջնջել հաշիվը</Text>
      </Pressable>
      <Modal visible={!!mode} transparent animationType="fade" onRequestClose={() => setMode(null)}>
        <Pressable accessibilityLabel="Փակել" onPress={() => setMode(null)} style={{ flex: 1, backgroundColor: 'rgba(23,32,28,0.45)', justifyContent: 'center', padding: 20 }}>
          <Pressable onPress={() => {}} style={{ backgroundColor: colors.bg, borderRadius: 20, padding: 20, gap: 10, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
            {w ? (
              <>
                <Text style={[styles.strong, { fontSize: 18 }]}>{w.title}</Text>
                <Text style={{ color: colors.warnText, fontWeight: '700' }}>⚠️ Ուշադրություն</Text>
                {w.lines.map((l) => <Text key={l} style={styles.body}>• {l}</Text>)}
                <Field label="Հաստատելու համար գրեք ձեր կոդը (P-…)" value={code} onChangeText={(v) => setCode(v.toUpperCase())} />
                {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button kind="outline" label="Չեղարկել" onPress={() => setMode(null)} style={{ flex: 1 }} />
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
      <Text style={head()}>🗑 Ձեր հաշիվը ջնջված է</Text>
      <Text style={styles.body}>Կարող եք վերականգնել մինչև {fmt(new Date(until))}։ Ֆիրմայի աշխատանքը չի վերադառնա, բայց ձեր դիրքը, միավորները և գնահատականները՝ այո։</Text>
      {err ? <Text style={{ color: colors.warnText }}>{err}</Text> : null}
      <Button label="↩️ Վերականգնել հաշիվը" onPress={async () => {
        const { error } = await supabase.rpc('restore_my_account');
        if (error) return setErr(error.message);
        await reload();
      }} />
      <Button kind="outline" label="Դուրս գալ" onPress={signOut} />
    </View>
  );
}
