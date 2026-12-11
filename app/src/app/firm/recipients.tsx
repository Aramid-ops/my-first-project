// SPEC §69. 📥 Ով է ստանում ընդունված պատվերը։
// Ոչ ոք նշված չէ → բոլոր ներքին աշխատողները։ Նշված է գոնե մեկը → միայն նշվածները։
// Ղեկավարը նշում է բոլոր մենեջերների համար (կամ ըստ մենեջերի), մենեջերը՝ միայն իր պատվերների համար։
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import type { Employee } from '@/lib/types';
import { Chips, Screen, styles, Title } from '@/lib/ui';
import { HelpBox } from '@/components/guide';

type Row = { employee_id: string; manager_id: string | null };

export default function Recipients() {
  const { session, employees } = useStore();
  const [rows, setRows] = useState<Row[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;

  const load = useCallback(() => {
    let live = true;
    supabase.from('order_recipients').select('employee_id, manager_id').then(({ data }) => {
      if (live) setRows((data ?? []) as Row[]);
    });
    return () => {
      live = false;
    };
  }, []);
  useEffect(load, [load]);
  if (!me || (me.role !== 'admin' && me.role !== 'manager')) return <Redirect href="/" />;

  const isAdmin = me.role === 'admin';
  const staff = employees.filter((e) => e.firmId === me.firmId && e.role === 'staff' && e.active !== false);
  const managers = employees.filter((e) => e.firmId === me.firmId && e.role === 'manager' && e.active !== false);
  const isStaff = (id: string) => staff.some((e) => e.id === id);
  const has = (e: string, m: string | null) => rows.some((r) => r.employee_id === e && r.manager_id === m);
  // Այս մենեջերի համար (կամ «բոլորի» համար) նշված կա՞ մեկը. չկա → նրա պատվերները գնում են բոլորին (ինչպես բազայում)
  const marked = (m: string) => rows.some((r) => isStaff(r.employee_id) && (r.manager_id === null || r.manager_id === m));
  const any = isAdmin ? rows.some((r) => isStaff(r.employee_id)) : marked(me.id);
  const gets = (e: string, m: string) => has(e, null) || has(e, m) || !marked(m);

  const setMany = async (list: [string, string | null, boolean][]) => {
    const res = await Promise.all(list.map(([e, m, on]) => supabase.rpc('set_order_recipient', { p_employee: e, p_manager: m, p_on: on })));
    setErr(res.find((r) => r.error)?.error?.message ?? null);
    load();
  };
  const set = (e: string, m: string | null, on: boolean) => setMany([[e, m, on]]);
  const confirm = (q: string, yes: () => void) => {
    if (Platform.OS === 'web') {
      if (window.confirm(q)) yes();
    } else Alert.alert(q, undefined, [{ text: 'Ոչ', style: 'cancel' }, { text: 'Այո', onPress: yes }]);
  };

  // Անջատել. լռելյայն վիճակում՝ մյուսներին նշում ենք, որ շարունակեն ստանալ
  const turnOff = (e: Employee) => {
    const others = staff.filter((x) => x.id !== e.id);
    const m = isAdmin ? null : me.id;
    const mine: [string, string | null, boolean][] = isAdmin
      ? [null, ...managers.map((x) => x.id)].filter((k) => has(e.id, k)).map((k) => [e.id, k, false])
      : [[e.id, me.id, false]];
    if (!any) {
      if (others.length === 0) return setErr('Ուրիշ ներքին աշխատող չկա. պատվերը պետք է ինչ-որ մեկին գնա');
      return confirm(`Մյուսները (${others.map((x) => x.name).join(', ')}) կշարունակեն ստանալ, իսկ ${e.name}-ը՝ ոչ։ Շարունակե՞լ`, () =>
        setMany(others.filter((x) => !has(x.id, m)).map((x) => [x.id, m, true])));
    }
    const left = rows.filter((r) => isStaff(r.employee_id) && r.employee_id !== e.id && (isAdmin || r.manager_id === null || r.manager_id === me.id));
    if (left.length === 0) return confirm('Ոչ ոք նշված չի մնա, և պատվերը կգնա բոլոր ներքին աշխատողներին։ Շարունակե՞լ', () => setMany(mine));
    return setMany(mine);
  };

  const summary = (e: Employee) => {
    if (!any) return 'բոլոր մենեջերների պատվերները (լռելյայն)';
    if (has(e.id, null)) return 'բոլոր մենեջերների պատվերները';
    const ms = managers.filter((m) => has(e.id, m.id) || !marked(m.id)).map((m) => m.name);
    return ms.length ? ms.join(', ') : 'չի ստանում';
  };

  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Հետ" onPress={() => router.back()} hitSlop={12}>
          <Text style={{ fontSize: 24, color: colors.text }}>‹</Text>
        </Pressable>
        <Title sub="Ում է գնում պատվերը «Ընդունել»-ից հետո">📥 Ընդունված պատվերները</Title>
      </View>
      <ScrollView contentContainerStyle={{ gap: 12, paddingBottom: 32 }}>
        <HelpBox id="recipients" />
        <Text style={styles.muted}>
          {any
            ? 'Պատվերը գնում է միայն նշվածներին։ Նրանք ստանում են ծանուցում և աշխատում միասին։'
            : 'Հիմա ոչ ոք նշված չէ → ընդունված պատվերը գնում է բոլոր ներքին աշխատողներին։ Անջատեք մեկին, և մյուսները կշարունակեն ստանալ։'}
          {isAdmin ? ' Մենեջերը, ում համար ոչ ոք նշված չէ, իր պատվերները ուղարկում է բոլորին։' : ''}
          {' '}Ներքին աշխատող չկա → պատվերը մնում է մենեջերի մոտ։ «➜ Փոխանցել»-ը մնում է բացառությունների համար։
        </Text>
        {staff.length === 0 ? <Text style={styles.muted}>Թիմում ներքին աշխատող դեռ չկա։</Text> : null}
        {staff.map((e) => {
          const on = isAdmin ? !any || has(e.id, null) || managers.some((m) => gets(e.id, m.id)) : gets(e.id, me.id);
          const mineLocked = !isAdmin && has(e.id, null);
          return (
            <View key={e.id} style={[styles.card, { gap: 8 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong} numberOfLines={1}>{e.name}</Text>
                  <Text style={styles.muted}>{e.department ?? 'ներքին աշխատող'} · {isAdmin ? summary(e) : mineLocked ? 'ղեկավարը նշել է բոլորի համար' : !any ? 'ստանում է (լռելյայն՝ բոլորը)' : on ? 'ստանում է ձեր պատվերները' : 'չի ստանում'}</Text>
                </View>
                <Switch
                  value={on}
                  disabled={mineLocked}
                  accessibilityLabel={`📥 ${e.name}`}
                  onValueChange={(v) => {
                    if (!v) void turnOff(e);
                    else void set(e.id, isAdmin ? null : me.id, true);
                  }}
                />
              </View>
              {isAdmin && any && on && managers.length > 1 ? (
                open === e.id ? (
                  <View style={{ gap: 6 }}>
                    <Chips
                      options={[{ value: 'all', label: 'Բոլոր մենեջերները' }, { value: 'some', label: 'Ընտրել' }]}
                      value={has(e.id, null) ? 'all' : 'some'}
                      onChange={async (v) => {
                        if (v === 'all') await set(e.id, null, true);
                        else if (has(e.id, null)) {
                          await Promise.all(managers.map((m) => set(e.id, m.id, true)));
                          await set(e.id, null, false);
                        }
                      }}
                    />
                    {!has(e.id, null)
                      ? managers.map((m) => (
                          <View key={m.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                            <Text style={[styles.body, { flex: 1 }]}>{m.name}</Text>
                            <Switch value={has(e.id, m.id)} accessibilityLabel={`${e.name} · ${m.name}`} onValueChange={(v) => set(e.id, m.id, v)} />
                          </View>
                        ))
                      : null}
                  </View>
                ) : (
                  <Pressable accessibilityRole="button" onPress={() => setOpen(e.id)} hitSlop={6}>
                    <Text style={{ color: colors.primaryText, fontSize: 13 }}>Որ մենեջերների պատվերները ›</Text>
                  </Pressable>
                )
              ) : null}
            </View>
          );
        })}
        {err ? <Text style={{ color: colors.danger }}>{err}</Text> : null}
      </ScrollView>
    </Screen>
  );
}
