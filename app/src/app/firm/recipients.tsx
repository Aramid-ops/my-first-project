// SPEC §69. 📥 Ով է ստանում ընդունված պատվերը։
// Ոչ ոք նշված չէ → բոլոր ներքին աշխատողները։ Նշված է գոնե մեկը → միայն նշվածները։
// Ղեկավարը նշում է բոլոր մենեջերների համար (կամ ըստ մենեջերի), մենեջերը՝ միայն իր պատվերների համար։
import { Redirect, router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, Switch, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import type { Employee } from '@/lib/types';
import { Chips, Screen, styles, Title } from '@/lib/ui';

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
  const any = rows.some((r) => staff.some((e) => e.id === r.employee_id));
  const has = (e: string, m: string | null) => rows.some((r) => r.employee_id === e && r.manager_id === m);
  // ստանում է արդյոք տվյալ մենեջերի պատվերները (կամ մերը՝ մենեջերի համար)
  const gets = (e: string, m: string) => has(e, null) || has(e, m);

  const set = async (e: string, m: string | null, on: boolean) => {
    const { error } = await supabase.rpc('set_order_recipient', { p_employee: e, p_manager: m, p_on: on });
    setErr(error?.message ?? null);
    load();
  };

  const summary = (e: Employee) => {
    if (has(e.id, null)) return 'բոլոր մենեջերների պատվերները';
    const ms = managers.filter((m) => has(e.id, m.id)).map((m) => m.name);
    return ms.length ? ms.join(', ') : any ? 'չի ստանում' : 'ստանում է (լռելյայն՝ բոլորը)';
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
        <Text style={styles.muted}>
          {any
            ? 'Պատվերը գնում է միայն նշվածներին։ Նրանք ստանում են ծանուցում և աշխատում միասին։'
            : 'Հիմա ոչ ոք նշված չէ → ընդունված պատվերը գնում է բոլոր ներքին աշխատողներին։ Նշեք մեկին, և այն կգնա միայն նշվածներին։'}
          {' '}Ներքին աշխատող չկա → պատվերը մնում է մենեջերի մոտ։ «➜ Փոխանցել»-ը մնում է բացառությունների համար։
        </Text>
        {staff.length === 0 ? <Text style={styles.muted}>Թիմում ներքին աշխատող դեռ չկա։</Text> : null}
        {staff.map((e) => {
          const on = isAdmin ? has(e.id, null) || managers.some((m) => has(e.id, m.id)) : gets(e.id, me.id);
          const mineLocked = !isAdmin && has(e.id, null);
          return (
            <View key={e.id} style={[styles.card, { gap: 8 }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong} numberOfLines={1}>{e.name}</Text>
                  <Text style={styles.muted}>{e.department ?? 'ներքին աշխատող'} · {isAdmin ? summary(e) : mineLocked ? 'ղեկավարը նշել է բոլորի համար' : on ? 'ստանում է ձեր պատվերները' : any ? 'չի ստանում' : 'ստանում է (լռելյայն)'}</Text>
                </View>
                <Switch
                  value={on}
                  disabled={mineLocked}
                  accessibilityLabel={`📥 ${e.name}`}
                  onValueChange={(v) => {
                    if (!isAdmin) void set(e.id, me.id, v);
                    else if (v) void set(e.id, null, true);
                    // անջատել՝ բոլոր նշումները
                    else for (const m of [null, ...managers.map((x) => x.id)]) if (has(e.id, m)) void set(e.id, m, false);
                  }}
                />
              </View>
              {isAdmin && on && managers.length > 1 ? (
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
