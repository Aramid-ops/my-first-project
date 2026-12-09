// 📅 Ժամանակահատված (SPEC §77). արագ կոճակներ + «սկսած / մինչև» ամսաթվով (‹ › մեկ օր)։ Մեկ ընտրիչ բոլոր հաշվետվությունների, շարժի և մատյանի համար
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { toISODate } from '@/lib/rules';
import { colors, radius } from '@/lib/theme';
import { Chips } from '@/lib/ui';

/** from, to՝ «YYYY-MM-DD», երկուսն էլ ներառյալ */
export type Range = { from: string; to: string };
type Preset = 'today' | 'yesterday' | 'week' | 'month' | 'prev' | 'q';

const PRESETS: { value: Preset; label: string }[] = [
  { value: 'today', label: 'Այսօր' },
  { value: 'yesterday', label: 'Երեկ' },
  { value: 'week', label: '7 օր' },
  { value: 'month', label: 'Այս ամիս' },
  { value: 'prev', label: 'Նախորդ ամիս' },
  { value: 'q', label: '3 ամիս' },
];

const d = (y: number, m: number, day: number) => toISODate(new Date(y, m, day));

export function presetRange(p: Preset): Range {
  const t = new Date();
  const [y, m, day] = [t.getFullYear(), t.getMonth(), t.getDate()];
  if (p === 'today') return { from: d(y, m, day), to: d(y, m, day) };
  if (p === 'yesterday') return { from: d(y, m, day - 1), to: d(y, m, day - 1) };
  if (p === 'week') return { from: d(y, m, day - 6), to: d(y, m, day) };
  if (p === 'month') return { from: d(y, m, 1), to: d(y, m, day) };
  if (p === 'prev') return { from: d(y, m - 1, 1), to: d(y, m, 0) };
  return { from: d(y, m, day - 89), to: d(y, m, day) };
}

/** սկզբի և հաջորդ օրվա կեսգիշերը (տեղական ժամով)՝ timestamptz հարցումների համար */
export function rangeBounds(r: Range): { since: string; until: string } {
  const [fy, fm, fd] = r.from.split('-').map(Number);
  const [ty, tm, td] = r.to.split('-').map(Number);
  return { since: new Date(fy, fm - 1, fd).toISOString(), until: new Date(ty, tm - 1, td + 1).toISOString() };
}

const shift = (iso: string, n: number) => {
  const [y, m, day] = iso.split('-').map(Number);
  return d(y, m - 1, day + n);
};
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/**
 * Ժամանակահատվածի վիճակը (SPEC §88.2). եթե «մինչև»-ն ընտրելիս այսօրն էր, այն մնում է այսօր
 * նաև երեկվանից բաց մնացած էջում (ամբողջ միջակայքը տեղաշարժվում է)։
 */
export function useRange(p: Preset, initial?: Range): [Range, (r: Range) => void] {
  const [s, set] = useState(() => ({ r: initial ?? presetRange(p), on: toISODate(new Date()) }));
  const today = toISODate(new Date());
  const n = s.r.to === s.on ? days(s.on, today) : 0;
  const r = n > 0 ? { from: shift(s.r.from, n), to: today } : s.r;
  return [r, (next) => set({ r: next, on: toISODate(new Date()) })];
}
const show = (iso: string) => iso.split('-').reverse().join('.');

export function PeriodPicker({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  const today = toISODate(new Date());
  const active = PRESETS.find((p) => { const r = presetRange(p.value); return r.from === value.from && r.to === value.to; })?.value ?? null;
  const step = (key: 'from' | 'to', n: number) => {
    const v = shift(value[key], n);
    if (v > today) return;
    const next = { ...value, [key]: v };
    if (next.from > next.to) {
      if (key === 'from') next.to = v;
      else next.from = v;
    }
    onChange(next);
  };
  return (
    <View style={{ gap: 8 }}>
      <Chips options={PRESETS} value={active} onChange={(p) => onChange(presetRange(p as Preset))} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingVertical: 4, paddingHorizontal: 8, backgroundColor: colors.card }}>
        <Text style={{ fontSize: 16 }}>📅</Text>
        <Day label="սկսած" value={value.from} today={today} onStep={(n) => step('from', n)} />
        <Day label="մինչև" value={value.to} today={today} onStep={(n) => step('to', n)} />
      </View>
    </View>
  );
}

function Day({ label, value, today, onStep }: { label: string; value: string; today: string; onStep: (n: number) => void }) {
  const last = value >= today;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, flexGrow: 1 }}>
      <Text style={{ color: colors.textMuted, fontSize: 13 }}>{label}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} · նախորդ օր`} hitSlop={8} onPress={() => onStep(-1)} style={{ paddingHorizontal: 8 }}>
        <Text style={{ fontSize: 20, color: colors.text }}>‹</Text>
      </Pressable>
      <Text style={{ color: colors.text, fontWeight: '600', fontVariant: ['tabular-nums'] }}>{show(value)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label} · հաջորդ օր`} hitSlop={8} onPress={() => onStep(1)} disabled={last} style={{ paddingHorizontal: 8, opacity: last ? 0.3 : 1 }}>
        <Text style={{ fontSize: 20, color: colors.text }}>›</Text>
      </Pressable>
    </View>
  );
}
