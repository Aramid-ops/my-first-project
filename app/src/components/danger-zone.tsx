// «🚪 Դուրս գալ ֆիրմայից» և «🗑 Ջնջել հաշիվը» (SPEC §55). զգուշացում + հաստատում՝ մարդու սեփական կոդով (P-…)
import { router } from 'expo-router';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Field, styles } from '@/lib/ui';

type Mode = 'leave' | 'delete';

/** օր.ամիս.տարի (03.06.2027) */
const fmt = (d: Date) => `${String(d.getDate()).padStart(2, '0')}.${String(d.getMonth() + 1).padStart(2, '0')}.${d.getFullYear()}`;
const sixMonths = () => {
  const d = new Date();
  d.setMonth(d.getMonth() + 6);
  return fmt(d);
};

export function DangerZone() {
  const { session, reload } = useStore();
  const [mode, setMode] = useState<Mode | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const employee = session?.kind === 'employee';

  const warn: Record<Mode, { title: string; lines: string[]; btn: string }> = {
    leave: {
      title: '🚪 Դուրս գալ ֆիրմայից',
      lines: [
        'Այլևս մուտք չեք ունենա ֆիրմայի պատվերներին, խանութներին և չաթերին',
        'Ձեր խանութները կմնան առանց մենեջերի. ղեկավարը կնշանակի նորին',
        'Ֆիրմայի պատմության մեջ կմնաք որպես «նախկին աշխատող»',
        'Ձեր հաշիվը, դիրքը, միավորները և գնահատականները մնում են ձեզ',
        'Նորից միանալու համար՝ ֆիրմայի նոր հրավերի կոդով',
      ],
      btn: 'Դուրս գալ',
    },
    delete: {
      title: '🗑 Ջնջել հաշիվը',
      lines: [
        ...(employee ? ['Դուրս կգաք ֆիրմայից (պատմության մեջ՝ «նախկին աշխատող»)'] : []),
        ...(session?.kind === 'shop' ? ['Ձեր խանութը կթաքցվի որոնումից. մատակարարների մոտ պատմությունն ու պարտքերը մնում են'] : []),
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
    const { error } = await supabase.rpc(mode === 'leave' ? 'leave_firm' : 'delete_my_account', { p_code: code.trim() });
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
      {employee ? <Button kind="outline" label="🚪 Դուրս գալ ֆիրմայից" onPress={() => setMode('leave')} /> : null}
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
    <View style={[styles.card, { gap: 12 }]}>
      <Text style={styles.strong}>🗑 Ձեր հաշիվը ջնջված է</Text>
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
