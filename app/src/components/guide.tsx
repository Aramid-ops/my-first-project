// SPEC §130. 🧭 Ուղեցույց.
// HelpBox՝ էջի վերևում «ⓘ Ինչպես է աշխատում» (առաջին անգամ՝ բաց, հետո՝ ծալված)։
// TourCard՝ «🧭 Ծանոթացեք հնարավորություններին» (մատակարար / տնօրեն)։ Էջը բացվեց → տողը ✓։
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, type Href } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';

import { GUIDE, type GuideId, type TourGroup } from '@/lib/guide';
import { colors, radius } from '@/lib/theme';
import { styles } from '@/lib/ui';

const KEY = 'guide:seen';
type Snap = { seen: Set<string>; ready: boolean };
let snap: Snap = { seen: new Set(), ready: false };
/** այս անգամ առաջին անգամ բացված էջերը (դրանց «ⓘ»-ն՝ բաց) */
const fresh = new Set<string>();
let loaded = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const load = () => {
  if (loaded) return;
  loaded = true;
  const done = (ids: string[]) => { snap = { seen: new Set([...snap.seen, ...ids]), ready: true }; emit(); };
  AsyncStorage.getItem(KEY).then((v) => done(v ? (JSON.parse(v) as string[]) : [])).catch(() => done([]));
};
const markSeen = (id: string) => {
  if (!snap.ready || snap.seen.has(id)) return;
  fresh.add(id);
  snap = { ...snap, seen: new Set(snap.seen).add(id) };
  emit();
  AsyncStorage.setItem(KEY, JSON.stringify([...snap.seen])).catch(() => {});
};
function useSeen() {
  useEffect(load, []);
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => snap);
}

/** «ⓘ Ինչպես է աշխատում». id-ն՝ `lib/guide.ts`-ից */
export function HelpBox({ id }: { id: GuideId }) {
  const { ready } = useSeen();
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => { markSeen(id); }, [id, ready]);
  const g = GUIDE[id];
  const shown = open ?? fresh.has(id);
  return (
    <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 12, gap: 6, marginBottom: 8 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} onPress={() => setOpen(!shown)} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontWeight: '800', color: colors.primaryText }}>ⓘ Ինչպես է աշխատում «{g.title}»</Text>
        <Text style={{ color: colors.primaryText, fontSize: 16 }}>{shown ? '⌃' : '⌄'}</Text>
      </Pressable>
      {shown ? (
        <>
          <Text style={styles.body}>{g.what}</Text>
          {g.steps.map((x, i) => <Text key={x} style={styles.body}>{i + 1}. {x}</Text>)}
          {'tips' in g && g.tips ? g.tips.map((x) => <Text key={x} style={[styles.muted, { fontSize: 13 }]}>💡 {x}</Text>) : null}
        </>
      ) : null}
    </View>
  );
}

/** «🧭 Ծանոթացեք հնարավորություններին». always՝ «Ես» → «🧭 Ուղեցույց» էջում (✕ չկա, չի անհետանում) */
export function TourCard({ who, groups, always }: { who: string; groups: TourGroup[]; always?: boolean }) {
  const { seen: all, ready } = useSeen();
  const hideKey = `guide:hidden:${who}`;
  const [hidden, setHidden] = useState<boolean | null>(always ? false : null);
  useEffect(() => {
    if (!always) AsyncStorage.getItem(hideKey).then((v) => setHidden(v === '1')).catch(() => setHidden(false));
  }, [always, hideKey]);
  const items = groups.flatMap((g) => g.items);
  const done = items.filter((x) => all.has(x.id)).length;
  if (!ready || hidden !== false || (!always && done === items.length)) return null;
  return (
    <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: radius.xl, padding: 16, gap: 4, marginVertical: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontSize: 18, fontWeight: '800', color: colors.text }}>🧭 Ծանոթացեք հնարավորություններին</Text>
        {always ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel="Փակել ուղեցույցը" hitSlop={12}
            onPress={() => { setHidden(true); AsyncStorage.setItem(hideKey, '1').catch(() => {}); }}>
            <Text style={{ color: colors.textMuted, fontSize: 18 }}>✕</Text>
          </Pressable>
        )}
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.primarySoft, marginTop: 6 }}>
        <View style={{ height: 6, borderRadius: 3, width: `${(done / items.length) * 100}%`, backgroundColor: colors.primary }} />
      </View>
      <Text style={styles.muted}>{done} / {items.length} ծանոթացա{always ? '' : ' · «👤 Ես»-ում՝ միշտ'}</Text>
      {groups.map((g) => (
        <View key={g.title}>
          <Text style={{ fontSize: 12, fontWeight: '800', color: colors.textMuted, marginTop: 10, marginBottom: 2 }}>{g.title.toUpperCase()}</Text>
          {g.items.map((x) => {
            const p = GUIDE[x.id];
            const ok = all.has(x.id);
            return (
              <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${p.title}. ${p.sub}`} onPress={() => router.push(x.route as Href)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                <Text style={{ fontSize: 20, width: 28, textAlign: 'center' }}>{p.icon}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 15, fontWeight: ok ? '500' : '700', color: ok ? colors.textMuted : colors.text }}>{p.title}</Text>
                  {ok ? null : <Text style={{ fontSize: 12, color: colors.textMuted }}>{p.sub}</Text>}
                </View>
                <Text style={{ color: ok ? colors.primaryText : colors.textMuted, fontWeight: '800' }}>{ok ? '✓' : '›'}</Text>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
