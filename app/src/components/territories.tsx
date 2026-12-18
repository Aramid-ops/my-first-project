// 📍 Տարածքներ (ղեկավար, Գնորդներ ներդիր). թաղամաս → պատասխանատու մենեջեր։
// Այդ թաղամասի նոր գնորդների հայտերը գնում են նրան, և որոնման մեջ գնորդները նրան են տեսնում որպես իրենց մենեջեր։
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { districts } from '@/lib/districts';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import { Card, Chips, styles } from '@/lib/ui';

export function Territories({ firmId }: { firmId: string }) {
  const { employees, links, shops, reload, sync, patch } = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const managers = employees.filter((e) => e.firmId === firmId && e.role === 'manager' && e.active !== false);
  const shopCount = (d: string) => links.filter((l) => l.firmId === firmId && l.status === 'active' && shops.find((s) => s.id === l.shopId)?.district === d).length;
  const owner = (d: string) => managers.find((m) => (m.districts ?? []).includes(d));
  // լռելյայն՝ միայն այն թաղամասերը, որտեղ կան գնորդներ կամ մենեջեր
  const list = all ? districts : districts.filter((d) => shopCount(d) > 0 || owner(d));

  return (
    <Card style={{ gap: 8 }}>
      <Text style={head()}>{t('Տարածքներ')}</Text>
      <Text style={styles.muted}>{t('Ով է պատասխանատու թաղամասի համար։ Նոր գնորդների հայտերը գնում են այդ մենեջերին։')}</Text>
      {!managers.length ? <Text style={styles.muted}>{t('Դեռ մենեջեր չկա (Աշխատողներ ներդիր → Նոր աշխատող)')}</Text> : null}
      {managers.length
        ? list.map((d) => (
            <View key={d} style={{ gap: 6, paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border }}>
              <Pressable accessibilityRole="button" onPress={() => setOpen(open === d ? null : d)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={[styles.body, { flex: 1 }]}>
                  {d} <Text style={styles.muted}>{t('· {a} գնորդ', { a: shopCount(d) })}</Text>
                </Text>
                <Text style={{ color: owner(d) ? colors.primary : colors.warnText, fontWeight: '400' }}>{owner(d)?.name ?? t('Նշանակել')} ▾</Text>
              </Pressable>
              {open === d ? (
                <Chips
                  options={[...managers.map((m) => ({ value: m.id, label: m.name })), { value: '__none', label: t('Ոչ մեկը') }]}
                  value={owner(d)?.id ?? '__none'}
                  onChange={async (v) => {
                    setOpen(null);
                    // թաղամասը՝ միայն ընտրված մենեջերին (էկրանը՝ միանգամից, SPEC §87)
                    patch((x) => ({ employees: x.employees.map((e) => {
                      const has = (e.districts ?? []).includes(d);
                      if (e.id === v && !has) return { ...e, districts: [...(e.districts ?? []), d] };
                      if (e.id !== v && has) return { ...e, districts: (e.districts ?? []).filter((y) => y !== d) };
                      return e;
                    }) }));
                    const { error } = await supabase.rpc('set_district_manager', { p_district: d, p_manager: v === '__none' ? null : v });
                    setMsg(error?.message ?? null);
                    if (error) reload();
                    else sync();
                  }}
                />
              ) : null}
            </View>
          ))
        : null}
      {managers.length ? (
        <Pressable accessibilityRole="button" onPress={() => setAll(!all)} hitSlop={8}>
          <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{all ? t('Ցույց տալ միայն իմ թաղամասերը') : t('+ Բոլոր թաղամասերը')}</Text>
        </Pressable>
      ) : null}
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
    </Card>
  );
}
