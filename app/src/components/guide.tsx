// SPEC §130. 🧭 Ուղեցույց.
// HelpBox՝ էջի վերևում «ⓘ Ինչպես է աշխատում» (առաջին անգամ՝ բաց, հետո՝ ծալված)։
// TourCard՝ «🧭 Ծանոթացեք հնարավորություններին» (մատակարար / տնօրեն)։ Էջը բացվեց → տողը ✓։
import AsyncStorage from '@react-native-async-storage/async-storage';
import { router, type Href } from 'expo-router';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { Pressable, Text, View } from 'react-native';

import { StartCard, type StartStep } from '@/components/manager-home';
import { guidePage, type GuideId, type TourGroup } from '@/lib/guide';
import { colors, radius } from '@/lib/theme';
import { useStore } from '@/lib/store';
import { styles } from '@/lib/ui';

// Ամեն օգտատիրոջն՝ իրենը (մեկ հեռախոսով մի քանի աշխատող)
/** fresh՝ առաջին անգամ բացված էջերը. «ⓘ»-ն բաց է, մինչև մարդը դուրս գա էջից (կարճ վերահավաքումը՝ հաշվի չի առնվում) */
type Snap = { uid: string; seen: Set<string>; fresh: Set<string>; ready: boolean };
let snap: Snap = { uid: '', seen: new Set(), fresh: new Set(), ready: false };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());
const key = (uid: string) => `guide:seen:${uid}`;
const load = (uid: string) => {
  if (!uid || snap.uid === uid) return;
  snap = { uid, seen: new Set(), fresh: new Set(), ready: false };
  emit();
  const done = (ids: string[]) => { if (snap.uid === uid) { snap = { ...snap, seen: new Set([...snap.seen, ...ids]), ready: true }; emit(); } };
  AsyncStorage.getItem(key(uid)).then((v) => done(v ? (JSON.parse(v) as string[]) : [])).catch(() => done([]));
};
const markSeen = (id: string) => {
  if (!snap.ready || snap.seen.has(id)) return;
  snap = { ...snap, seen: new Set(snap.seen).add(id), fresh: new Set(snap.fresh).add(id) };
  emit();
  AsyncStorage.setItem(key(snap.uid), JSON.stringify([...snap.seen])).catch(() => {});
};
/** Ուղեցույցից բացելիս՝ «ⓘ»-ն բաց լինի նաև արդեն ✓ կետի համար */
const openFromGuide = (id: string) => {
  snap = { ...snap, fresh: new Set(snap.fresh).add(id) };
  emit();
};
/** 👑 տնօրեն՝ իր տեքստերով */
function useBoss() {
  const { session, employees } = useStore();
  return session?.kind === 'employee' && employees.find((e) => e.id === session.employeeId)?.role === 'admin';
}
function useSeen() {
  const { userId } = useStore();
  const uid = userId ?? '';
  useEffect(() => load(uid), [uid]);
  return useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => snap);
}

/** «ⓘ Ինչպես է աշխատում». id-ն՝ `lib/guide.ts`-ից */
export function HelpBox({ id, closed, brief, noSteps }: { id: GuideId; /** միշտ ծալված սկսի (օր.՝ Live շուկայի ժապավենում) */ closed?: boolean; /** միայն բացատրությունը՝ առանց քայլերի և 💡-ի (օր.՝ 🔒 փակ էջում) */ brief?: boolean; /** առանց քայլերի, 💡-ը՝ մնում է (§159) */ noSteps?: boolean }) {
  const { ready, fresh } = useSeen();
  const boss = useBoss();
  const [open, setOpen] = useState<boolean | null>(null);
  useEffect(() => { markSeen(id); }, [id, ready]);
  useEffect(() => {
    const t0 = Date.now();
    return () => {
      if (Date.now() - t0 > 1500 && snap.fresh.has(id)) { const f = new Set(snap.fresh); f.delete(id); snap = { ...snap, fresh: f }; emit(); }
    };
  }, [id]);
  const g = guidePage(id, boss);
  const shown = open ?? (!closed && fresh.has(id));
  return (
    <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 12, gap: 6, marginBottom: 8 }}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} onPress={() => setOpen(!shown)} style={{ flexDirection: 'row', alignItems: 'center' }}>
        <Text style={{ flex: 1, fontWeight: '800', color: colors.primaryText }}>ⓘ Ինչպես է աշխատում «{g.title}»</Text>
        <Text style={{ color: colors.primaryText, fontSize: 16 }}>{shown ? '⌃' : '⌄'}</Text>
      </Pressable>
      {shown ? (
        <>
          <Text style={styles.body}>{g.what}</Text>
          {brief || noSteps ? null : g.steps.map((x, i) => <Text key={x} style={styles.body}>{i + 1}. {x}</Text>)}
          {!brief && g.tips ? g.tips.map((x) => <Text key={x} style={[styles.muted, { fontSize: 13 }]}>💡 {x}</Text>) : null}
        </>
      ) : null}
    </View>
  );
}

/** «🧭 Ծանոթացեք հնարավորություններին». always՝ «Ես» → «🧭 Ուղեցույց» էջում (✕ չկա, չի անհետանում) */
export function TourCard({ who, groups, always }: { who: string; groups: TourGroup[]; always?: boolean }) {
  const { seen: all, ready, uid } = useSeen();
  const boss = useBoss();
  const hideKey = `guide:hidden:${who}:${uid}`;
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
            const p = guidePage(x.id, boss);
            const ok = all.has(x.id);
            return (
              <Pressable key={x.id} accessibilityRole="button" accessibilityLabel={`${p.title}. ${p.sub}`} onPress={() => { openFromGuide(x.id); router.push(x.route as Href); }}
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

/** §131. «🚀 Սկսեք այստեղից»՝ ամեն դերի։ Քայլը ✓՝ իրական տվյալից կամ (soft) սեղմելուց։
 *  Քարտը երևում է, մինչև հիմնական քայլերն արված չեն. «✕ Հետո»՝ թաքցնել (այս մարդու համար) */
export function RoleStart({ who, steps, action }: { who: string; steps: (StartStep & { id?: string })[]; action?: string }) {
  const { seen, ready, uid } = useSeen();
  const hideKey = `start:hidden:${who}:${uid}`;
  const [hidden, setHidden] = useState<boolean | null>(null);
  useEffect(() => {
    if (uid) AsyncStorage.getItem(hideKey).then((v) => setHidden(v === '1')).catch(() => setHidden(false));
  }, [hideKey, uid]);
  const list = steps.map((x) => {
    const done = x.done || (!!x.id && seen.has(x.id));
    return { ...x, done, onPress: () => { if (x.id) markSeen(x.id); x.onPress(); } };
  });
  if (!ready || hidden !== false || !list.some((x) => !x.done && !x.soft)) return null;
  const next = list.find((x) => !x.done);
  return (
    <StartCard steps={list} action={action && next === list[0] ? action : next?.label.replace(/^\S+\s/, '') ?? ''}
      onHide={() => { setHidden(true); AsyncStorage.setItem(hideKey, '1').catch(() => {}); }} />
  );
}
