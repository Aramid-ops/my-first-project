// 🏢 Բաժիններ (Աշխատողներ ներդիր). ցանկ՝ ավելացնել, ✏️ անվանափոխել, 🗑 ջնջել; ամեն բաժնի տակ՝ իր մարդիկ,
// սեղմելով աշխատողին՝ փոխել նրա բաժինը։ Մեծատառ/փոքրատառը չի բացում նոր բաժին («Պահեստ» = «պահեստ»)։
import { useState } from 'react';
import { Alert, Platform, Pressable, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Button, Card, Chips, Field, styles } from '@/lib/ui';

function confirm(question: string, onYes: () => void) {
  if (Platform.OS === 'web') {
    if (window.confirm(question)) onYes();
  } else Alert.alert(question, undefined, [{ text: 'Ոչ', style: 'cancel' }, { text: 'Այո', style: 'destructive', onPress: onYes }]);
}

export function DepartmentsEditor({ firmId }: { firmId: string }) {
  const { departments, employees, reload } = useStore();
  const [add, setAdd] = useState('');
  const [rename, setRename] = useState<{ name: string; value: string } | null>(null);
  const [moving, setMoving] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const staff = employees.filter((e) => e.firmId === firmId && e.role === 'staff' && e.active !== false);
  const done = async (error: { message: string } | null) => {
    setMsg(error?.message ?? null);
    await reload();
    return !error;
  };

  const person = (e: (typeof staff)[number]) => (
    <View key={e.id} style={{ gap: 6 }}>
      <Pressable accessibilityRole="button" onPress={() => setMoving(moving === e.id ? null : e.id)} hitSlop={4}>
        <Text style={styles.body}>
          👤 {e.name} <Text style={{ color: colors.primaryText, fontSize: 13 }}>{moving === e.id ? '▴' : '· փոխել բաժինը ▾'}</Text>
        </Text>
      </Pressable>
      {moving === e.id ? (
        <Chips
          options={[...departments.map((d) => ({ value: d, label: d })), { value: '__none', label: 'Առանց բաժնի' }]}
          value={e.department ?? '__none'}
          onChange={async (v) => {
            const { error } = await supabase.rpc('set_employee_department', { p_emp: e.id, p_department: v === '__none' ? null : v });
            if (await done(error)) setMoving(null);
          }}
        />
      ) : null}
    </View>
  );

  return (
    <Card style={{ gap: 10 }}>
      <Text style={styles.strong}>🏢 Բաժիններ</Text>
      <Text style={styles.muted}>Ներքին աշխատողների բաժինները։ Թույլտվությունները կարելի է տալ ամբողջ բաժնին։</Text>
      {departments.map((d) => (
        <View key={d} style={{ gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
          {rename?.name === d ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Field label="Բաժնի անունը" value={rename.value} onChangeText={(v) => setRename({ ...rename, value: v })} autoComplete="off" />
              </View>
              <Button
                label="Պահել"
                disabled={rename.value.trim().length < 2}
                onPress={async () => {
                  const { error } = await supabase.rpc('rename_department', { p_old: d, p_new: rename.value });
                  if (await done(error)) setRename(null);
                }}
              />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Text style={[styles.strong, { flex: 1 }]}>
                {d} <Text style={styles.muted}>· {staff.filter((e) => e.department === d).length}</Text>
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={`Անվանափոխել՝ ${d}`} onPress={() => setRename({ name: d, value: d })} hitSlop={8}>
                <Text>✏️</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Ջնջել՝ ${d}`}
                hitSlop={8}
                onPress={() => confirm(`Ջնջե՞լ «${d}» բաժինը։ Աշխատողները կմնան առանց բաժնի։`, async () => done((await supabase.rpc('delete_department', { p_name: d })).error))}>
                <Text>🗑</Text>
              </Pressable>
            </View>
          )}
          {staff.filter((e) => e.department === d).map(person)}
        </View>
      ))}
      {staff.some((e) => !e.department) ? (
        <View style={{ gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text style={styles.muted}>Առանց բաժնի</Text>
          {staff.filter((e) => !e.department).map(person)}
        </View>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Field label="➕ Նոր բաժին" value={add} onChangeText={setAdd} placeholder="Օր.՝ Հաշվապահություն" autoComplete="off" />
        </View>
        <Button
          label="Ավելացնել"
          disabled={add.trim().length < 2}
          onPress={async () => {
            const name = add.trim().replace(/\s+/g, ' ');
            if (departments.some((d) => d.toLowerCase() === name.toLowerCase())) return setMsg('Այդ բաժինը արդեն կա');
            const { error } = await supabase.from('departments').insert({ firm_id: firmId, name: name[0].toUpperCase() + name.slice(1) });
            if (await done(error)) setAdd('');
          }}
        />
      </View>
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
    </Card>
  );
}
