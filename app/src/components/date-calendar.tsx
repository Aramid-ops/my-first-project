// 📅 Օրացույց (SPEC §88.1). սեղմում ես ամսաթվի վրա → ամիսներով օրացույց; վերնագրին սեղմելով՝ արագ ընտրել ամիսն ու տարին
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';

import { toISODate } from '@/lib/rules';
import { colors, radius } from '@/lib/theme';

const MONTHS = ['Հունվար', 'Փետրվար', 'Մարտ', 'Ապրիլ', 'Մայիս', 'Հունիս', 'Հուլիս', 'Օգոստոս', 'Սեպտեմբեր', 'Հոկտեմբեր', 'Նոյեմբեր', 'Դեկտեմբեր'];
const WEEK = ['Երկ', 'Երք', 'Չրք', 'Հնգ', 'Ուրբ', 'Շբթ', 'Կիր'];

/** value, min, max՝ «YYYY-MM-DD»; min-ից առաջ և max-ից հետո՝ անհասանելի (min՝ ապագա օրեր ընտրելու համար) */
export function DateCalendar({ value, min, max = '9999-12-31', onPick, onClose }: { value: string; min?: string; max?: string; onPick: (iso: string) => void; onClose: () => void }) {
  const [y0, m0] = value.split('-').map(Number);
  const [view, setView] = useState({ y: y0, m: m0 - 1 });
  const [quick, setQuick] = useState(false);
  const maxY = Number(max.slice(0, 4));
  const years = min ? [0, 1, 2].map((i) => Number(min.slice(0, 4)) + i) : [maxY - 3, maxY - 2, maxY - 1, maxY];
  const go = (n: number) => setView(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));

  // երկուշաբթիից սկսվող շաբաթներ
  const first = (new Date(view.y, view.m, 1).getDay() + 6) % 7;
  const days = new Date(view.y, view.m + 1, 0).getDate();
  const cells = [...Array(first).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];

  const cell = { width: '14.28%', aspectRatio: 1, alignItems: 'center', justifyContent: 'center' } as const;
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <Pressable accessibilityLabel={t("Փակել")} onPress={onClose} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 20 }}>
        <Pressable onPress={() => null} style={{ backgroundColor: colors.card, borderRadius: radius.lg, padding: 14, gap: 10, maxWidth: 380, width: '100%', alignSelf: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Pressable accessibilityRole="button" accessibilityLabel={t("Նախորդ ամիս")} onPress={() => go(-1)} hitSlop={10} style={{ padding: 6 }}>
              <Text style={{ fontSize: 22, color: colors.text }}>‹</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t("Ընտրել ամիսը և տարին")} onPress={() => setQuick(!quick)} hitSlop={8}>
              <Text style={{ fontSize: 16, fontWeight: '400', color: colors.primaryText }}>{t(MONTHS[view.m])} {view.y} {quick ? '▴' : '▾'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t("Հաջորդ ամիս")} onPress={() => go(1)} hitSlop={10} style={{ padding: 6 }}>
              <Text style={{ fontSize: 22, color: colors.text }}>›</Text>
            </Pressable>
          </View>

          {quick ? (
            <View style={{ gap: 10 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {years.map((y) => (
                  <Chip key={y} label={String(y)} on={y === view.y} onPress={() => setView({ ...view, y })} />
                ))}
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {MONTHS.map((name, m) => (
                  <Chip key={name} label={t(name).slice(0, 3)} on={m === view.m} onPress={() => { setView({ ...view, m }); setQuick(false); }} />
                ))}
              </View>
            </View>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
              {WEEK.map((w) => (
                <View key={w} style={[cell, { aspectRatio: undefined, paddingVertical: 4 }]}>
                  <Text style={{ fontSize: 12, color: colors.textMuted }}>{t(w)}</Text>
                </View>
              ))}
              {cells.map((d, i) => {
                if (!d) return <View key={`e${i}`} style={cell} />;
                const iso = toISODate(new Date(view.y, view.m, d));
                const off = iso > max || (!!min && iso < min);
                const on = iso === value;
                return (
                  <Pressable key={iso} accessibilityRole="button" accessibilityLabel={iso.split('-').reverse().join('.')} disabled={off} onPress={() => onPick(iso)} style={cell}>
                    <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.primary : 'transparent', borderWidth: iso === (min ?? max) ? 1 : 0, borderColor: colors.primary }}>
                      <Text style={{ color: on ? '#FFFFFF' : off ? colors.textMuted : colors.text, opacity: off ? 0.4 : 1, fontWeight: on ? '700' : '400' }}>{d}</Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1, borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primary : colors.card }}>
      <Text style={{ color: on ? '#FFFFFF' : colors.text, fontWeight: on ? '700' : '400' }}>{label}</Text>
    </Pressable>
  );
}
