// 🔐 Թույլտվություններ (ղեկավար). մարդիկ՝ իրենց խմբի տակ (մենեջերներ / ներքին աշխատողներ ըստ բաժնի / ղեկավար)։
// Ընտրում է խումբ կամ մարդ → նշիչներով բացում / փակում ֆունկցիաները; տակը՝ որտեղից է գալիս արժեքը։
// Կարգը. մարդ → բաժին → դեր → լռելյայն (նույնը, ինչ բազայում՝ has_perm)
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { RowCard } from '@/components/home-kit';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { permLabel, type Employee, type Perm } from '@/lib/types';
import { Screen, styles } from '@/lib/ui';
import { head, thin, ThinTitle } from '@/components/thin';
import { HelpBox } from '@/components/guide';
import { FirmClosed } from '@/components/firm-closed';

type Row = { target: string; perm: Perm; allowed: boolean };
const perms = Object.keys(permLabel) as Perm[];
const defaults: Record<string, Perm[]> = {
  // §163. մենեջերին՝ ամեն ինչ, բացի վճարման հաստատումից (ղեկավարը կփակի)
  manager: (Object.keys(permLabel) as Perm[]).filter((p) => p !== 'payments_confirm'),
  staff: ['shops_new', 'shop_terms', 'lines', 'products', 'payments_view', 'stock', 'order_edit'],
};

export default function Permissions() {
  const { session, employees, firms, sync } = useStore();
  const [rows, setRows] = useState<Row[]>([]);
  const [target, setTarget] = useState('role:manager');
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;
  const load = useCallback(async () => {
    const { data } = await supabase.from('firm_perms').select('target, perm, allowed');
    setRows((data ?? []) as Row[]);
  }, []);
  useEffect(() => {
    queueMicrotask(load);
  }, [load]);
  if (!me || me.role !== 'admin') return <Redirect href="/" />;

  const firm = firms.find((f) => f.id === me.firmId);
  const team = employees.filter((e) => e.firmId === me.firmId && e.role !== 'driver' && e.active !== false);
  const managers = team.filter((e) => e.role === 'manager');
  const staffAll = team.filter((e) => e.role === 'staff');
  const depts = [...new Set(staffAll.filter((e) => e.department).map((e) => e.department!))].sort((x, y) => x.localeCompare(y, 'hy'));
  const name = (e: Employee) => (e.id === me.id ? `${e.name} (դուք)` : e.name);
  const labelOf = (t: string) =>
    t === 'wh' ? 'պահեստը' : t === 'role:manager' ? 'բոլոր մենեջերները' : t === 'role:staff' ? 'բոլոր ներքին աշխատողները' : t.startsWith('dept:') ? `«${t.slice(5)}» բաժինը` : name(employees.find((x) => x.id === t.slice(4)) as Employee);
  // ղեկավարը ամեն ինչ կարող է. իր համար նշվում է միայն վճարումների հաստատումը
  const isAdminTarget = target.startsWith('emp:') && employees.find((x) => x.id === target.slice(4))?.role === 'admin';
  const own = (t: string, p: Perm) => rows.find((r) => r.target === t && r.perm === p)?.allowed;
  // Որտեղից է գալիս արժեքը, եթե այստեղ նշված չէ. { value, from }
  const inherited = (t: string, p: Perm): { value: boolean; from: string } => {
    if (t.startsWith('emp:')) {
      const e = employees.find((x) => x.id === t.slice(4)) as Employee;
      if (e.role === 'admin') return { value: p !== 'payments_confirm', from: 'ղեկավար' };
      const d = e.department ? own(`dept:${e.department}`, p) : undefined;
      if (d !== undefined) return { value: d, from: `ինչպես «${e.department}» բաժինը` };
      const r = own(`role:${e.role}`, p);
      if (r !== undefined) return { value: r, from: `ինչպես ${labelOf(`role:${e.role}`)}` };
      return { value: (defaults[e.role] ?? []).includes(p), from: `ինչպես ${labelOf(`role:${e.role}`)}` };
    }
    if (t.startsWith('dept:')) {
      const r = own('role:staff', p);
      return { value: r ?? defaults.staff.includes(p), from: 'ինչպես բոլոր ներքին աշխատողները' };
    }
    return { value: (defaults[t.slice(5)] ?? []).includes(p), from: 'լռելյայն' };
  };
  const chip = (value: string, label: string, strong = false) => (
    <Pressable
      key={value}
      accessibilityRole="button"
      accessibilityState={{ selected: target === value }}
      onPress={() => setTarget(value)}
      style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: target === value ? colors.dark : colors.borderStrong, backgroundColor: target === value ? colors.dark : colors.card }}>
      <Text style={{ color: target === value ? '#FFFFFF' : colors.text, fontWeight: strong ? '700' : '400' }}>{label}</Text>
    </Pressable>
  );
  const row = (children: React.ReactNode) => <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>{children}</View>;
  // էկրանը՝ միանգամից, սերվերը՝ հետին պլանում (SPEC §87)
  const set = async (p: Perm, allowed: boolean) => {
    setRows((r) => [...r.filter((x) => !(x.target === target && x.perm === p)), { target, perm: p, allowed }]);
    const { error } = await supabase.from('firm_perms').upsert({ firm_id: me.firmId, target, perm: p, allowed });
    if (error) load();
    sync();
  };
  const reset = async (p: Perm) => {
    setRows((r) => r.filter((x) => !(x.target === target && x.perm === p)));
    const { error } = await supabase.from('firm_perms').delete().eq('firm_id', me.firmId).eq('target', target).eq('perm', p);
    if (error) load();
    sync();
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <ThinTitle sub="Ում ինչ կարելի է">🔐 Թույլտվություններ</ThinTitle>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <HelpBox id="permissions" />
        <RowCard title="📥 Ով է ստանում ընդունված պատվերը" sub="լռելյայն՝ բոլոր ներքին աշխատողները" onPress={() => router.push('/firm/recipients')} />
        <View style={[thin(), { gap: 10 }]}>
          <Text style={head()}>👔 Մենեջերներ</Text>
          {row([chip('role:manager', `Բոլոր մենեջերները (${managers.length})`, true), ...managers.map((e) => chip(`emp:${e.id}`, name(e)))])}
          <Text style={[styles.strong, { marginTop: 4 }]}>🏢 Ներքին աշխատողներ</Text>
          {row([chip('role:staff', `Բոլոր ներքին աշխատողները (${staffAll.length})`, true)])}
          {depts.map((d) => (
            <View key={d} style={{ gap: 6, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: colors.border }}>
              {row([chip(`dept:${d}`, `${d} բաժին`, true), ...staffAll.filter((e) => e.department === d).map((e) => chip(`emp:${e.id}`, name(e)))])}
            </View>
          ))}
          {staffAll.some((e) => !e.department) ? row(staffAll.filter((e) => !e.department).map((e) => chip(`emp:${e.id}`, name(e)))) : null}
          <Text style={[styles.strong, { marginTop: 4 }]}>📦 Պահեստ</Text>
          {row([chip('wh', 'Պահեստի կանոններ', true)])}
          <Text style={[styles.strong, { marginTop: 4 }]}>👑 Ղեկավար</Text>
          {row(team.filter((e) => e.role === 'admin').map((e) => chip(`emp:${e.id}`, name(e))))}
        </View>
        <Text style={[styles.strong, { fontSize: 16 }]}>Ինչ կարող է՝ {labelOf(target)}</Text>
        {target === 'wh' ? (
          firm ? <FirmClosed firm={firm} /> : null
        ) : <View style={[thin(), { gap: 4 }]}>
          {perms.filter((p) => !isAdminTarget || p === 'payments_confirm').map((p) => {
            const o = own(target, p);
            const inh = inherited(target, p);
            const value = o ?? inh.value;
            return (
              <View key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: colors.border }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.body}>{permLabel[p]}</Text>
                  {o === undefined ? (
                    <Text style={styles.muted}>{inh.from}</Text>
                  ) : target.startsWith('role:') ? (
                    <Pressable accessibilityRole="button" onPress={() => reset(p)} hitSlop={6}>
                      <Text style={{ color: colors.primaryText, fontSize: 13 }}>✋ փոխված է · ↺ լռելյայն</Text>
                    </Pressable>
                  ) : (
                    <Pressable accessibilityRole="button" onPress={() => reset(p)} hitSlop={6}>
                      <Text style={{ color: colors.primaryText, fontSize: 13 }}>✋ նշված է միայն {target.startsWith('dept:') ? 'այս բաժնի' : 'նրա'} համար · ↺ {inh.from}</Text>
                    </Pressable>
                  )}
                </View>
                <Switch value={value} onValueChange={(v) => set(p, v)} accessibilityLabel={permLabel[p]} />
              </View>
            );
          })}
        </View>}
      </ScrollView>
    </Screen>
  );
}
