// 🔐 Թույլտվություններ (ղեկավար). մարդիկ՝ իրենց խմբի տակ (մենեջերներ / ներքին աշխատողներ ըստ բաժնի / ղեկավար)։
// Ընտրում է խումբ կամ մարդ → նշիչներով բացում / փակում ֆունկցիաները; տակը՝ որտեղից է գալիս արժեքը։
// Կարգը. մարդ → բաժին → դեր → լռելյայն (նույնը, ինչ բազայում՝ has_perm)
import { t } from '@/lib/i18n';
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { RowCard } from '@/components/home-kit';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { permLabel, type Employee, type Perm } from '@/lib/types';
import { Screen, styles, Title } from '@/lib/ui';
import {  head, thin } from '@/components/thin';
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
  const name = (e: Employee) => (e.id === me.id ? t('{a} (դուք)', { a: e.name }) : e.name);
  const labelOf = (tg: string) =>
    tg === 'wh' ? t('պահեստը') : tg === 'role:manager' ? t('բոլոր մենեջերները') : tg === 'role:staff' ? t('բոլոր ներքին աշխատողները') : tg.startsWith('dept:') ? t('«{a}» բաժինը', { a: tg.slice(5) }) : name(employees.find((x) => x.id === tg.slice(4)) as Employee);
  // ղեկավարը ամեն ինչ կարող է. իր համար նշվում է միայն վճարումների հաստատումը
  const isAdminTarget = target.startsWith('emp:') && employees.find((x) => x.id === target.slice(4))?.role === 'admin';
  const own = (tg: string, p: Perm) => rows.find((r) => r.target === tg && r.perm === p)?.allowed;
  // Որտեղից է գալիս արժեքը, եթե այստեղ նշված չէ. { value, from }
  const inherited = (tg: string, p: Perm): { value: boolean; from: string } => {
    if (tg.startsWith('emp:')) {
      const e = employees.find((x) => x.id === tg.slice(4)) as Employee;
      if (e.role === 'admin') return { value: p !== 'payments_confirm', from: t('ղեկավար') };
      const d = e.department ? own(`dept:${e.department}`, p) : undefined;
      if (d !== undefined) return { value: d, from: t('ինչպես «{a}» բաժինը', { a: e.department }) };
      const r = own(`role:${e.role}`, p);
      if (r !== undefined) return { value: r, from: t('ինչպես {x}', { x: labelOf(`role:${e.role}`) }) };
      return { value: (defaults[e.role] ?? []).includes(p), from: t('ինչպես {x}', { x: labelOf(`role:${e.role}`) }) };
    }
    if (tg.startsWith('dept:')) {
      const r = own('role:staff', p);
      return { value: r ?? defaults.staff.includes(p), from: t('ինչպես բոլոր ներքին աշխատողները') };
    }
    return { value: (defaults[tg.slice(5)] ?? []).includes(p), from: t('լռելյայն') };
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
        <Pressable accessibilityRole="button" accessibilityLabel={t("Հետ")} onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub={t("Ում ինչ կարելի է")}>{t('🔐 Թույլտվություններ')}</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <HelpBox id="permissions" />
        <RowCard title={t("📥 Ով է ստանում ընդունված պատվերը")} sub={t("լռելյայն՝ բոլոր ներքին աշխատողները")} onPress={() => router.push('/firm/recipients')} />
        <View style={[thin(), { gap: 10 }]}>
          <Text style={head()}>{t('Մենեջերներ')}</Text>
          {row([chip('role:manager', t('Բոլոր մենեջերները ({a})', { a: managers.length }), true), ...managers.map((e) => chip(`emp:${e.id}`, name(e)))])}
          <Text style={[styles.strong, { marginTop: 4 }]}>{t('🏢 Ներքին աշխատողներ')}</Text>
          {row([chip('role:staff', t('Բոլոր ներքին աշխատողները ({a})', { a: staffAll.length }), true)])}
          {depts.map((d) => (
            <View key={d} style={{ gap: 6, paddingLeft: 10, borderLeftWidth: 2, borderLeftColor: colors.border }}>
              {row([chip(`dept:${d}`, t('{d} բաժին', { d: t(d) }), true), ...staffAll.filter((e) => e.department === d).map((e) => chip(`emp:${e.id}`, name(e)))])}
            </View>
          ))}
          {staffAll.some((e) => !e.department) ? row(staffAll.filter((e) => !e.department).map((e) => chip(`emp:${e.id}`, name(e)))) : null}
          <Text style={[styles.strong, { marginTop: 4 }]}>{t('📦 Պահեստ')}</Text>
          {row([chip('wh', t('Պահեստի կանոններ'), true)])}
          <Text style={[styles.strong, { marginTop: 4 }]}>{t('👑 Ղեկավար')}</Text>
          {row(team.filter((e) => e.role === 'admin').map((e) => chip(`emp:${e.id}`, name(e))))}
        </View>
        <Text style={[styles.strong, { fontSize: 16 }]}>{t('Ինչ կարող է՝ {a}', { a: labelOf(target) })}</Text>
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
                      <Text style={{ color: colors.primaryText, fontSize: 13 }}>{t('✋ փոխված է · ↺ լռելյայն')}</Text>
                    </Pressable>
                  ) : (
                    <Pressable accessibilityRole="button" onPress={() => reset(p)} hitSlop={6}>
                      <Text style={{ color: colors.primaryText, fontSize: 13 }}>{t('✋ նշված է միայն {a} համար · ↺ {b}', { a: target.startsWith('dept:') ? t('այս բաժնի') : t('նրա'), b: inh.from })}</Text>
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
