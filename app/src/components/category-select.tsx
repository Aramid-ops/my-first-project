// SPEC §108. 📂 Կատեգորիայի ընտրիչ (մեկ ձև՝ ամենուր). փակ՝ մեկ տող, սեղմելիս՝ պանել վերևից.
// 🔍 խելացի որոնում (առաջին տառեր, տառասխալ) + 2 սյուն սալիկներ (առանց նկարների)։ Ցանկը՝ միայն հարթակինը (🛡 → Կատեգորիաներ)։
import { t } from '@/lib/i18n';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { fuzzyMatch } from '@/lib/search';
import { useStore } from '@/lib/store';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

type Props = {
  value: string[];
  onChange: (v: string[]) => void;
  /** մի քանիսը (ֆիրմայի պրոֆիլ, պահեստ); այլապես՝ մեկը, ընտրելիս փակվում է */
  multi?: boolean;
  /** ֆիլտրի համար՝ «Բոլորը» (value = []) */
  allLabel?: string;
  /** քանի մատակարար՝ ամեն կատեգորիայում */
  counts?: Record<string, number>;
  /** միայն այս կատեգորիաները (օր.՝ որոնք ունեն մատակարար) */
  only?: string[];
  /** ցանկից դուրս լրացուցիչ տարբերակներ՝ առաջինը (օր.՝ «📲 Հեռախոսով») */
  extra?: string[];
  /** առաջարկ (օր.՝ ֆիրմայի անունից) */
  suggest?: string | null;
  label?: string;
  /** ✕՝ փակ տողում (ֆիլտրը հանել) */
  clearable?: boolean;
};

export function CategorySelect({ value, onChange, multi, allLabel, counts, only, extra, suggest, label = t('Կատեգորիա'), clearable }: Props) {
  const { categories } = useStore();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState<string[]>(value);
  const list = [...(extra ?? []), ...(only ? categories.filter((c) => only.includes(c)) : categories)].filter((c) => !q.trim() || fuzzyMatch(c, q) || fuzzyMatch(t(c), q));
  const picked = multi ? draft : value;
  const show = () => { setDraft(value); setQ(''); setOpen(true); };
  const tap = (c: string) => {
    if (!multi) { onChange(c ? [c] : []); setOpen(false); return; }
    setDraft(draft.includes(c) ? draft.filter((x) => x !== c) : [...draft, c]);
  };
  const on = value.length > 0;

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={show}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 48, paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1.5,
          borderColor: colors.dark, backgroundColor: on && clearable ? colors.dark : colors.card }}>
        <Text style={{ flex: 1, fontWeight: '400', color: on && clearable ? '#FFFFFF' : colors.text }} numberOfLines={1}>
          📂 {on ? value.join(', ') : <Text style={{ color: colors.textMuted, fontWeight: '400' }}>{label}{allLabel ? ` · ${allLabel.toLowerCase()}` : ''}</Text>}
          {!on && suggest ? <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{t(' · առաջարկ՝ {x}', { x: t(suggest) })}</Text> : null}
        </Text>
        {on && clearable ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t("Հանել")} onPress={() => onChange([])} hitSlop={10}>
            <Text style={{ color: '#FFFFFF', fontSize: 16, fontWeight: '400' }}>✕</Text>
          </Pressable>
        ) : <Text style={{ color: colors.textMuted }}>▾</Text>}
      </Pressable>

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable accessibilityLabel={t("Փակել")} onPress={() => setOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' }}>
          <Pressable onPress={() => {}} style={{ maxHeight: '85%', backgroundColor: colors.bg, borderBottomLeftRadius: 22, borderBottomRightRadius: 22, paddingTop: 48, paddingHorizontal: 16, paddingBottom: 16, gap: 10 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={[styles.strong, { flex: 1, fontSize: 17 }]}>📂 {label}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t("Փակել")} onPress={() => setOpen(false)} hitSlop={12}>
                <Text style={{ fontSize: 20, color: colors.text }}>✕</Text>
              </Pressable>
            </View>
            <TextInput value={q} onChangeText={setQ} placeholder={t("🔍 Գրեք կատեգորիայի առաջին տառերը կամ ընտրեք ներքևից")} placeholderTextColor={colors.textMuted}
              accessibilityLabel={t("Փնտրել կատեգորիա")} autoCorrect={false} importantForAutofill="no"
              style={{ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text }} />
            {!multi && suggest && !q.trim() ? <Text style={styles.muted}>{t('Առաջարկ՝')} <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{suggest}</Text></Text> : null}
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {allLabel && !q.trim() ? <Tile name={allLabel} on={!picked.length} onPress={() => (multi ? setDraft([]) : tap(''))} /> : null}
              {list.map((c) => (
                <Tile key={c} name={c} on={picked.includes(c)} sub={counts ? t('{n} մատակարար', { n: counts[c] ?? 0 }) : c === suggest ? t('առաջարկ') : undefined} onPress={() => tap(c)} />
              ))}
              {!list.length ? <Text style={styles.muted}>{t('Չգտնվեց. ընտրեք «Այլ»')}</Text> : null}
            </ScrollView>
            {multi ? (
              <Pressable accessibilityRole="button" onPress={() => { onChange(draft); setOpen(false); }}
                style={{ minHeight: 46, borderRadius: radius.md, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: '#FFFFFF', fontWeight: '400' }}>{t('Պատրաստ է')}{draft.length ? ` · ${draft.length}` : ''}</Text>
              </Pressable>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </>
  );
}

function Tile({ name, on, sub, onPress }: { name: string; on: boolean; sub?: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress}
      style={{ width: '48%', flexGrow: 1, minHeight: 64, borderRadius: 14, borderWidth: 1.5, borderColor: on ? colors.primary : colors.border,
        backgroundColor: on ? colors.primarySoft : colors.card, borderLeftWidth: 5, borderLeftColor: on ? colors.primary : colors.dark, paddingVertical: 10, paddingHorizontal: 12, justifyContent: 'center', gap: 2 }}>
      <Text style={[styles.strong, { fontSize: 14 }]} numberOfLines={2}>{t(name)}{on ? '  ✓' : ''}</Text>
      {sub ? <Text style={[styles.muted, { fontSize: 12 }]}>{sub}</Text> : null}
    </Pressable>
  );
}

/** Ֆիրմայի անունից՝ առաջարկվող կատեգորիա («Կաթնաշխարհ» → «Կաթնամթերք») */
export function suggestCategory(name: string, categories: string[]): string | null {
  const n = name.trim().toLowerCase();
  if (n.length < 3) return null;
  return categories.find((c) => c !== 'Այլ' && c.toLowerCase().split(/[\s,]+/).some((w) => w.length >= 3 && n.includes(w.slice(0, 4)))) ?? null;
}
