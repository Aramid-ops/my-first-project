// SPEC §139. 📋 Գույքագրման ժամանակացույց (ղեկավարը). ձեռքով / ամեն ամսի N-ին / ամեն N օրը մեկ՝ սկզբի օրից։
import { t } from '@/lib/i18n';
import { head } from '@/components/thin';
import { useEffect, useState } from 'react';
import { Pressable, Text } from 'react-native';

import { DateCalendar } from '@/components/date-calendar';
import { toISODate } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, Chips, Field, styles } from '@/lib/ui';

type Mode = 'off' | 'month' | 'every';
type Row = { mode: 'month' | 'every'; day: number | null; every: number | null; start: string | null; next_date: string };

const dmy = (iso: string) => iso.split('-').reverse().join('.');

export function CountSchedule({ edit }: { /** փոխել կարող է միայն ղեկավարը, մյուսները՝ տեսնում են հաջորդ օրը */ edit: boolean }) {
  const today = toISODate(new Date());
  const [row, setRow] = useState<Row | null>(null);
  const [mode, setMode] = useState<Mode>('off');
  const [day, setDay] = useState('');
  const [every, setEvery] = useState('');
  const [start, setStart] = useState(today);
  const [cal, setCal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const show = (r: Row | null) => {
    setRow(r);
    setMode(r?.mode ?? 'off');
    setDay(r?.day ? String(r.day) : '');
    setEvery(r?.every ? String(r.every) : '');
    if (r?.start && r.start >= today) setStart(r.start);
  };
  const load = () => supabase.from('count_schedules').select('mode, day, every, start, next_date').maybeSingle().then(({ data }) => show(data as Row | null));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  if (!edit) return row ? <Text style={styles.muted}>{t('🗓 Հաջորդ գույքագրումը՝ {a}', { a: dmy(row.next_date) })}</Text> : null;

  const save = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.rpc('set_count_schedule', mode === 'off' ? { p_mode: null }
      : mode === 'month' ? { p_mode: 'month', p_day: Number(day) || null }
      : { p_mode: 'every', p_every: Number(every) || null, p_start: start });
    setBusy(false);
    setMsg(error ? error.message : mode === 'off' ? t('✓ Անջատված է. պահանջեք ձեռքով') : t('✓ Պահված է'));
    if (!error) load();
  };

  return (
    <Card style={{ gap: 10 }}>
      <Text style={head()}>{t('Գույքագրման օրեր')}</Text>
      <Text style={styles.muted}>{t('Դուք եք որոշում, թե երբ է պահեստը հաշվում։ Նշված օրը գույքագրումն ինքն է բացվում, և պահեստը ստանում է ծանուցում։')}</Text>
      <Chips<Mode> value={mode} onChange={setMode} options={[
        { value: 'off', label: t('Ձեռքով') },
        { value: 'month', label: t('Ամեն ամսի') },
        { value: 'every', label: t('Քանի օրը մեկ') },
      ]} />
      {mode === 'month' ? (
        <>
          <Field label={t("Ամսվա որ օրը (1–31)")} value={day} onChangeText={(v) => setDay(v.replace(/\D/g, '').slice(0, 2))} keyboardType="number-pad" placeholder={t("Օր.՝ 1")} />
          <Text style={[styles.muted, { fontSize: 13 }]}>{t('Ամիսը այդ օրը չունի՞ (օր.՝ փետրվարի 30)՝ կլինի ամսվա վերջին օրը')}</Text>
        </>
      ) : null}
      {mode === 'every' ? (
        <>
          <Field label={t("Քանի՞ օրը մեկ")} value={every} onChangeText={(v) => setEvery(v.replace(/\D/g, '').slice(0, 3))} keyboardType="number-pad" placeholder={t("1՝ ամեն օր, 7՝ շաբաթը մեկ")} />
          <Text style={styles.muted}>{t('Առաջին գույքագրման օրը')}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={t("Առաջին գույքագրման օրը")} onPress={() => setCal(true)}
            style={{ borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, padding: 12, backgroundColor: colors.card }}>
            <Text style={styles.body}>📅 {dmy(start)}</Text>
          </Pressable>
          {cal ? <DateCalendar value={start} min={today} onPick={(d) => { setStart(d); setCal(false); }} onClose={() => setCal(false)} /> : null}
        </>
      ) : null}
      {row && mode === row.mode ? <Text style={[styles.strong, { color: colors.primaryText }]}>{t('🗓 Հաջորդ գույքագրումը՝ {a}', { a: dmy(row.next_date) })}</Text> : null}
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
      <Button label={busy ? '…' : t('Պահել')} disabled={busy || (mode === 'off' && !row)} onPress={save} />
    </Card>
  );
}
