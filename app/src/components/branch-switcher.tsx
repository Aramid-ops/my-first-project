// SPEC §62. Մենեջերի ճյուղեր՝ «⇄» կոճակ գլխավոր էջի վերնագրում։
// Ամեն ճյուղը գնորդների համար առանձին մատակարար է. մենեջերը անցնում է ճյուղից ճյուղ առանց դուրս գալու։
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { CategorySelect, suggestCategory } from '@/components/category-select';
import { categories } from '@/lib/categories';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Chips, ShopLogo, styles } from '@/lib/ui';

type Branch = { employee_id: string; firm_id: string; name: string; category: string | null; logo_url: string | null; current: boolean; new_orders: number; can_create: boolean; role: string; archived: boolean };

export function BranchSwitcher() {
  const { reload } = useStore();
  const [list, setList] = useState<Branch[]>([]);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  // 🤝 Միանալ ֆիրմայի (§64). joinWith՝ '' = նոր ճյուղով, այլապես՝ իմ ճյուղի employee_id
  const [joining, setJoining] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinWith, setJoinWith] = useState('');
  const [name, setName] = useState('');
  const [cat, setCat] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = useCallback(async () => {
    const { data } = await supabase.rpc('my_branches');
    setList((data as Branch[] | null) ?? []);
  }, []);
  useEffect(() => {
    let live = true;
    supabase.rpc('my_branches').then(({ data }) => {
      if (live) setList((data as Branch[] | null) ?? []);
    });
    return () => {
      live = false;
    };
  }, []);

  const canCreate = list.some((b) => b.can_create);
  // Ճյուղ չունի և բացել չի կարող (օր.՝ ստուգված ֆիրմայի մենեջեր) → ոչինչ չենք ցույց տալիս
  if (list.length < 2 && !canCreate) return null;
  // Միանալ կարող է մենեջերը. եղած ճյուղով՝ միայն իր ինքնուրույն, չարխիվացված ճյուղերով
  const mine = list.filter((b) => b.role === 'manager' && !b.archived);
  const others = list.filter((b) => !b.current).reduce((n, b) => n + b.new_orders, 0);

  const show = () => {
    setAdding(false);
    setJoining(false);
    setErr('');
    setOpen(true);
    load();
  };

  const go = async (employeeId: string) => {
    setBusy(true);
    setErr('');
    const { error } = await supabase.rpc('switch_branch', { p_employee: employeeId });
    if (error) {
      setErr(error.message);
      setBusy(false);
      return;
    }
    await reload();
    await load();
    setBusy(false);
    setOpen(false);
    router.replace('/');
  };

  const join = async () => {
    setBusy(true);
    setErr('');
    const { data, error } = await supabase.rpc('join_firm', { p_code: joinCode, p_branch: joinWith || null });
    if (error || !data) {
      setErr(error?.message ?? t('Չստացվեց'));
      setBusy(false);
      return;
    }
    setJoinCode('');
    setJoinWith('');
    await go(data as string);
  };

  const create = async () => {
    setBusy(true);
    setErr('');
    const { data, error } = await supabase.rpc('create_branch', { p_name: name.trim(), p_category: cat || null });
    if (error || !data) {
      setErr(error?.message ?? t('Չստացվեց'));
      setBusy(false);
      return;
    }
    setName('');
    setCat('');
    await go(data as string);
  };

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t('Ճյուղեր')}${others ? t(', {n} նոր պատվեր այլ ճյուղերում', { n: others }) : ''}`}
        onPress={show}
        hitSlop={8}
        style={{ height: 52, minWidth: 48, borderRadius: 14, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 }}>
        <Text style={{ fontSize: 18, color: colors.text, fontWeight: '400' }}>⇄</Text>
        <Text style={{ fontSize: 11, color: colors.textMuted }}>{t('ճյուղ')}</Text>
        {others ? (
          <View style={{ position: 'absolute', top: -6, right: -6, minWidth: 20, height: 20, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 }}>
            <Text style={{ color: '#fff', fontSize: 11, fontWeight: '400' }}>{others}</Text>
          </View>
        ) : null}
      </Pressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel={t("Փակել")} onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(23,32,28,0.35)' }} />
        <View style={{ maxHeight: '85%', backgroundColor: colors.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, padding: 20, gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.strong, { fontSize: 18 }]}>{t('⇄ Իմ ճյուղերը')}</Text>
              <Text style={styles.muted}>{t('Գնորդների համար ամեն ճյուղը առանձին մատակարար է')}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t("Փակել")} onPress={() => setOpen(false)} hitSlop={12}>
              <Text style={{ fontSize: 22, color: colors.textMuted }}>✕</Text>
            </Pressable>
          </View>

          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
            {list.map((b) => (
              <Pressable
                key={b.employee_id}
                accessibilityRole="button"
                accessibilityLabel={`${b.name}${b.current ? t(', ընթացիկ') : ''}${b.new_orders ? t(', {n} նոր պատվեր', { n: b.new_orders }) : ''}`}
                disabled={busy || b.current}
                onPress={() => go(b.employee_id)}
                style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: radius.md, borderColor: b.current ? colors.primary : colors.border }]}>
                <ShopLogo name={b.name} uri={b.logo_url ?? undefined} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.strong} numberOfLines={1}>{b.name}</Text>
                  <Text style={styles.muted} numberOfLines={1}>{b.archived ? t('🗄 արխիվ · պատմություն') : b.role === 'admin' ? t('👑 ղեկավար') : b.category ?? t('Ապրանքներ')}{b.current ? t(' · ✓ հիմա այստեղ եք') : ''}</Text>
                </View>
                {b.new_orders ? <Text style={{ color: colors.primaryText, fontWeight: '400' }}>🧾 {b.new_orders}</Text> : null}
                {!b.current ? <Text style={{ color: colors.textMuted, fontSize: 18 }}>›</Text> : null}
              </Pressable>
            ))}

            {canCreate && !adding && !joining ? <Button kind="outline" label={t("➕ Նոր ճյուղ")} onPress={() => setAdding(true)} /> : null}
            {mine.length > 0 && !adding && !joining ? <Button kind="outline" label={t("🤝 Միանալ ֆիրմայի")} onPress={() => setJoining(true)} /> : null}
            {joining ? (
              <View style={[styles.card, { gap: 10 }]}>
                <Text style={head()}>{t('Միանալ ֆիրմայի')}</Text>
                <Text style={styles.muted}>{t('Գրեք ֆիրմայի տնօրենի տված մենեջերի 6-նիշ կոդը')}</Text>
                <TextInput
                  accessibilityLabel={t("Մենեջերի կոդ")}
                  placeholder={t("Կոդ")}
                  placeholderTextColor={colors.textMuted}
                  value={joinCode}
                  onChangeText={(v) => setJoinCode(v.replace(/\D/g, '').slice(0, 6))}
                  keyboardType="number-pad"
                  style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text, fontSize: 15 }}
                />
                <Text style={[styles.muted, { fontSize: 13 }]}>{t('Ինչով միանալ')}</Text>
                <Chips
                  options={[{ value: '', label: t('➕ Նոր ճյուղով') }, ...mine.map((b) => ({ value: b.employee_id, label: b.name }))]}
                  value={joinWith}
                  onChange={setJoinWith}
                />
                {joinWith ? (
                  <View style={{ backgroundColor: colors.warnBg, borderRadius: radius.md, padding: 10, gap: 4 }}>
                    <Text style={[styles.body, { fontWeight: '400' }]}>{t('⚠️ Ուշադրություն')}</Text>
                    <Text style={styles.body}>
                      {t('Այս ճյուղի գծերը և գնորդները (պայմաններով) կանցնեն ֆիրմային՝ ձեր վրա, իսկ պատվերները կմնան ձեր անունով։ Ապրանքներն ու կատեգորիաները կարխիվացվեն. կաշխատեք ֆիրմայի պահեստով և գներով։ Թիմը կմիանա տնօրենի տված կոդերով։ Եթե ուրիշ բան եք վաճառում, միացեք նոր ճյուղով։')}
                    </Text>
                  </View>
                ) : (
                  <Text style={styles.muted}>{t('Ձեր եղած ճյուղերը կմնան անփոփոխ, նոր էջում կլինեք ֆիրմայի մենեջեր։')}</Text>
                )}
                <Button label={busy ? t('Միանում է…') : joinWith ? t('Միանալ այս ճյուղով') : t('Միանալ նոր ճյուղով')} disabled={busy || joinCode.length !== 6} onPress={join} />
              </View>
            ) : null}
            {adding ? (
              <View style={[styles.card, { gap: 10 }]}>
                <Text style={head()}>{t('Նոր ճյուղ')}</Text>
                <Text style={styles.muted}>{t('Գնորդները այն կտեսնեն որպես առանձին մատակարար՝ իր անունով, ապրանքներով և գներով։')}</Text>
                <TextInput
                  accessibilityLabel={t("Ճյուղի անունը")}
                  placeholder={t("Ճյուղի անունը (օր.՝ «Ձու Արարատ»)")}
                  placeholderTextColor={colors.textMuted}
                  value={name}
                  onChangeText={setName}
                  maxLength={80}
                  style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text, fontSize: 15 }}
                />
                <Text style={[styles.muted, { fontSize: 13 }]}>{t('Ինչ է վաճառում')}</Text>
                <CategorySelect value={cat ? [cat] : []} onChange={(v) => setCat(v[0] ?? '')} suggest={suggestCategory(name, categories)} label={t("Ինչ է վաճառում")} />
                <Button label={busy ? t('Բացվում է…') : t('Բացել և անցնել')} disabled={busy || name.trim().length < 2} onPress={create} />
              </View>
            ) : null}
            {err ? <Text style={{ color: colors.danger }}>{err}</Text> : null}
          </ScrollView>
        </View>
      </Modal>
    </>
  );
}
