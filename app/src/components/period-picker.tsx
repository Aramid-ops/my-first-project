// 📅 Ժամանակահատված (SPEC §77, §88.1). «Այսօր» + «սկսած / մինչև»՝ սեղմելով բացվում է օրացույցը։ Մեկ ընտրիչ բոլոր հաշվետվությունների, շարժի և մատյանի համար
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { DateCalendar } from '@/components/date-calendar';
import { toISODate } from '@/lib/rules';
import { colors, radius } from '@/lib/theme';
import { Chips } from '@/lib/ui';

/** from, to՝ «YYYY-MM-DD», երկուսն էլ ներառյալ */
export type Range = { from: string; to: string };
/** էջի սկզբնական ժամանակահատվածը */
type Preset = 'today' | 'week' | 'month';

const d = (y: number, m: number, day: number) => toISODate(new Date(y, m, day));

export function presetRange(p: Preset): Range {
  const t = new Date();
  const [y, m, day] = [t.getFullYear(), t.getMonth(), t.getDate()];
  if (p === 'today') return { from: d(y, m, day), to: d(y, m, day) };
  if (p === 'week') return { from: d(y, m, day - 6), to: d(y, m, day) };
  return { from: d(y, m, 1), to: d(y, m, day) };
}

/** սկզբի և հաջորդ օրվա կեսգիշերը (տեղական ժամով)՝ timestamptz հարցումների համար */
export function rangeBounds(r: Range): { since: string; until: string } {
  const [fy, fm, fd] = r.from.split('-').map(Number);
  const [ty, tm, td] = r.to.split('-').map(Number);
  return { since: new Date(fy, fm - 1, fd).toISOString(), until: new Date(ty, tm - 1, td + 1).toISOString() };
}

const show = (iso: string) => iso.split('-').reverse().join('.');

export function PeriodPicker({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const today = toISODate(new Date());
  const [open, setOpen] = useState<'from' | 'to' | null>(null);
  const isToday = value.from === today && value.to === today;
  const pick = (iso: string) => {
    const next = { ...value, [open!]: iso };
    if (next.from > next.to) {
      if (open === 'from') next.to = iso;
      else next.from = iso;
    }
    setOpen(null);
    onChange(next);
  };
  return (
    <View style={{ gap: 8 }}>
      <Chips options={[{ value: 'today', label: t('Այսօր') }]} value={isToday ? 'today' : null} onChange={() => onChange(presetRange('today'))} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingVertical: 6, paddingHorizontal: 10, backgroundColor: colors.card }}>
        <Text style={{ fontSize: 16 }}>📅</Text>
        <Day label={t("սկսած")} value={value.from} onPress={() => setOpen('from')} />
        <Day label={t("մինչև")} value={value.to} onPress={() => setOpen('to')} />
      </View>
      {open ? <DateCalendar value={value[open]} max={today} onPick={pick} onClose={() => setOpen(null)} /> : null}
    </View>
  );
}

function Day({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t('{label} · {a} · բացել օրացույցը', { label, a: show(value) })} onPress={onPress} hitSlop={6}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexGrow: 1 }}>
      <Text style={{ color: colors.textMuted, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: colors.primaryText, fontWeight: '400', fontVariant: ['tabular-nums'], textDecorationLine: 'underline' }}>{show(value)}</Text>
    </Pressable>
  );
}
