// Վարորդ. միայն ուր գնալ և ինչ տանել (docs/SPEC.md §7.4)։ Աշխատում է առանց ինտերնետի։
import { RefreshScroll } from '@/components/refresh-scroll';
import { InvitesCard } from '@/components/invites-card';
import { PickupsCard } from '@/components/pickups';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';

import { applyOutbox, loadOutbox, openRoute, saveOutbox, syncOutbox, type DriverAction } from '@/lib/driver-offline';
import { driverDays, earlierThanUsualMin, type FinishedDayRow } from '@/lib/driver-stats';
import { currentPoint } from '@/lib/geo';
import { orderByNearest } from '@/lib/route';
import { formatQty, formatTime, toISODate, placeLine } from '@/lib/rules';
import { DHeader, monthCount } from '@/components/d-home';
import { MonthRing } from '@/components/hero-card';
import { VerificationBanner } from '@/components/verification-banner';
import { crewTitle, isLoader } from '@/lib/flow';
import { useStore } from '@/lib/store';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import type { Order, Shop } from '@/lib/types';
import { Button, say, Screen, ShopLogo, styles } from '@/lib/ui';
import * as Location from 'expo-location';
import { RoleStart } from '@/components/guide';

export default function DriverStops() {
  const { session, userId, employees, orders, shops, products, firms, reload, sync: refresh, patch } = useStore();
  const [uid, setUid] = useState<string | null>(null);
  const [outbox, setOutbox] = useState<DriverAction[]>([]);
  const [online, setOnline] = useState(true);
  const [lastSync, setLastSync] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(null);
  // §127. «↩ Սխալ է բարձված»-ի պատճառը
  const [wrong, setWrong] = useState<string | null>(null);
  const [finishedRows, setFinishedRows] = useState<FinishedDayRow[]>([]);
  const [checkedInServer, setCheckedInServer] = useState(false);
  // §121. ամսվա կմ (այս ամիս և նախորդ ամսվա նույն օրերը)՝ օրական «մոտ N կմ»-ից
  const [kmRows, setKmRows] = useState<{ day: string; km_estimate: number | null }[]>([]);
  useEffect(() => {
    const d = new Date();
    const from = toISODate(new Date(d.getFullYear(), d.getMonth() - 1, 1));
    supabase.from('driver_days').select('day, km_estimate').gte('day', from).then(({ data }) => setKmRows((data ?? []) as typeof kmRows));
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      const id = data.session?.user.id ?? null;
      setUid(id);
      if (id) loadOutbox(id).then(setOutbox);
    });
  }, []);

  // Փորձում ենք ուղարկել հերթը և թարմացնել տվյալները. սկզբում և ամեն 20 վայրկյանը մեկ
  const loadFinished = useCallback(async () => {
    if (!uid) return;
    const cacheKey = `driver-days:${uid}`;
    const { data, error } = await supabase.from('driver_days').select('day, finished_at, km_estimate').order('day', { ascending: false }).limit(14);
    const ci = await supabase.from('driver_checkins').select('day').eq('day', toISODate(new Date())).maybeSingle();
    if (!ci.error) setCheckedInServer(!!ci.data);
    if (!error && data) {
      setFinishedRows(data as FinishedDayRow[]);
      AsyncStorage.setItem(cacheKey, JSON.stringify(data)).catch(() => {});
    } else {
      const raw = await AsyncStorage.getItem(cacheKey).catch(() => null);
      if (raw) setFinishedRows(JSON.parse(raw));
    }
  }, [uid]);

  // §161. 20 վրկ-ը մեկ՝ միայն թեթև ստուգում (ping + չուղարկվածներ)։ Ամբողջական բեռնում՝ երբ ուղարկվեց
  // կուտակվածը, կապը վերականգնվեց կամ 60 վրկ անցավ (մնացածը՝ realtime-ով)
  const last = useRef({ online: true, at: 0 });
  const sync = useCallback(async (light = false) => {
    if (!uid) return;
    const before = (await loadOutbox(uid)).length;
    const left = await syncOutbox(uid);
    setOutbox(left);
    const ping = await supabase.from('orders').select('id', { head: true, count: 'exact' });
    const ok = !ping.error && left.length === 0;
    setOnline(!ping.error);
    const was = last.current.online;
    last.current.online = !ping.error;
    if (light && was && before === 0 && Date.now() - last.current.at < 60000) return;
    if (ok) {
      last.current.at = Date.now();
      await reload();
      await loadFinished();
      setLastSync(new Date().toISOString());
    }
  }, [uid, reload, loadFinished]);

  useEffect(() => {
    sync();
    const t = setInterval(() => sync(true), 20000);
    return () => clearInterval(t);
  }, [sync]);

  const me = session?.kind === 'employee' ? employees.find((e) => e.id === session.employeeId) : undefined;

  const withOutbox = useMemo(() => (me ? applyOutbox(orders, outbox, me.name) : orders), [orders, outbox, me]);
  // §131. «Սկսեք այստեղից»՝ տեղորոշումը թույլատրվա՞ծ է
  const [geoOk, setGeoOk] = useState(false);
  useEffect(() => { Location.getForegroundPermissionsAsync().then((r) => setGeoOk(r.granted)).catch(() => {}); }, []);
  const stops = useMemo(() => {
    if (!me) return [];
    // SPEC §70. իմը՝ եթե ես գլխավոր վարորդն եմ կամ գծի առաքման խմբում
    const mine = withOutbox.filter((o) => (o.driverId === me.id || o.crew.includes(me.id)) && ['preparing', 'on_the_way', 'delivered'].includes(o.status));
    // Ավտոմատ հերթականություն. ֆիրմայի բազայից՝ ամենամոտիկից դեպի հեռու
    const firm = firms.find((f) => f.id === me.firmId);
    const base = firm?.baseLat != null && firm?.baseLng != null ? { lat: firm.baseLat, lng: firm.baseLng } : null;
    const pointOf = (o: (typeof mine)[number]) => {
      const s = shops.find((x) => x.id === o.shopId);
      return s?.lat != null && s?.lng != null ? { lat: s.lat, lng: s.lng } : null;
    };
    const onWay = mine.filter((o) => o.status === 'on_the_way');
    const waiting = orderByNearest(mine.filter((o) => o.status === 'preparing'), pointOf, base);
    const delivered = mine.filter((o) => o.status === 'delivered');
    return [...onWay, ...waiting, ...delivered];
  }, [withOutbox, me, firms, shops]);

  if (session?.kind !== 'employee' || !me) return <Redirect href="/" />;

  // Օրվա ամփոփում (ներառյալ չուղարկված գործողությունները)
  const localFinished: FinishedDayRow[] = outbox
    .filter((a): a is Extract<DriverAction, { kind: 'finish' }> => a.kind === 'finish')
    .map((a) => ({ day: a.day, finished_at: a.at, km_estimate: a.km }));
  const days = driverDays(withOutbox, me.name, [...localFinished, ...finishedRows]);
  const today = days[0];
  const vsUsual = earlierThanUsualMin(today, days.slice(1).filter((d) => d.stops > 0));
  const checkedIn = checkedInServer || outbox.some((a) => a.kind === 'checkin' && a.day === today.day);

  // §127. 💪 բանվոր՝ բարձում է; 🚚 վարորդ/առաքիչ՝ ստուգում, մեկնում; «Իջեցված է»՝ խմբից ցանկացածը
  const loader = isLoader(me);
  const emp = (id?: string) => employees.find((e) => e.id === id);
  const hasLoader = (o: (typeof stops)[number]) => o.crew.some((id) => isLoader(emp(id)));
  const deliveredToday = (o: (typeof stops)[number]) =>
    o.status === 'delivered' && o.events.some((e) => (e.text === 'Առաքեց' || e.text === '📥 Ստացա') && toISODate(new Date(e.at)) === today.day);
  const open = stops
    .filter((o) => o.status === 'on_the_way' || (o.status === 'preparing' && !(loader && o.loadedAt)))
    // բանվորին՝ նախ բարձելիքները
    .sort((a, b) => (loader ? Number(a.status === 'on_the_way') - Number(b.status === 'on_the_way') : 0));
  const done = stops.filter((o) => deliveredToday(o) || (loader && o.status === 'preparing' && !!o.loadedAt));
  const current = open.find((o) => o.id === pickedId) ?? open[0];
  const shop = current ? shops.find((s) => s.id === current.shopId) : undefined;
  const manager = current ? emp(current.managerId) : undefined;
  const crewNames = current
    ? current.crew.filter((id) => id !== me.id).map((id) => `${emp(id)?.name ?? '…'} (${crewTitle(emp(id))})`)
    : [];
  // ստուգված և դեռ չմեկնած՝ «🚚 Մեկնեցի» բոլորի համար մեկ անգամ
  const ready = loader ? [] : stops.filter((o) => o.status === 'preparing' && o.checkedAt);

  const step = async (o: (typeof stops)[number], kind: 'loaded' | 'checked' | 'both' | 'wrong', note?: string) => {
    const now = new Date().toISOString();
    const local = kind === 'wrong'
      ? (o.loadedAt && o.loadedBy !== me.id ? { loadedAt: undefined, loadNote: note, checkedAt: undefined } : { packedAt: undefined, packState: 'returned' as const, packNote: note, loadedAt: undefined, checkedAt: undefined })
      : kind === 'loaded' ? { loadedAt: now, loadedBy: me.id, loadNote: undefined, checkedAt: undefined }
      : kind === 'checked' ? { checkedAt: now, checkedBy: me.id }
      : { loadedAt: now, loadedBy: me.id, loadNote: undefined, checkedAt: now, checkedBy: me.id };
    setWrong(null);
    if (kind !== 'checked' && kind !== 'both') setPickedId(null);
    patch((d) => ({ orders: d.orders.map((x) => (x.id === o.id ? { ...x, ...local } : x)) }));
    const { error } = await supabase.rpc('crew_step', { p_order: o.id, p_step: kind, p_note: note ?? null });
    if (error) {
      reload();
      return say(error.message);
    }
    refresh();
  };

  // «Մեկնեցի» / «Իջեցված է»՝ հեռախոսի հերթով (աշխատում է առանց ինտերնետի)
  const act = async (ids: string[], status: 'on_the_way' | 'delivered') => {
    if (!uid || !ids.length) return;
    const at = new Date().toISOString();
    const p = await currentPoint(); // տեղը՝ միայն այս պահին (կիլոմետրաժի համար)
    const next: DriverAction[] = [...outbox, ...ids.map((orderId, i) => ({ id: `${Date.now()}-${i}`, orderId, status, at, lat: p?.lat, lng: p?.lng }))];
    setOutbox(next);
    await saveOutbox(uid, next);
    if (status === 'delivered') setPickedId(null);
    sync();
  };

  return (
    <Screen>
      <DHeader />
      <PickupsCard />
      {/* §131. առաջին քայլերը */}
      {loader ? (
        <RoleStart who="loader" steps={[
          { label: '💪 Բարձեք առաջին պատվերը («Բարձված է»)', done: withOutbox.some((o) => o.loadedBy === me.id), onPress: () => {} },
          { id: 'start:rules', label: '🏆 Իմ քարտը և դիրքը', done: false, soft: true, onPress: () => router.push('/rules') },
        ]} />
      ) : (
        <RoleStart who="driver" steps={[
          { label: '📍 Թույլատրեք տեղորոշումը', sub: 'որ սպառողը տեսնի, որ մոտենում եք', done: geoOk, soft: true,
            onPress: () => { Location.requestForegroundPermissionsAsync().then((r) => setGeoOk(r.granted)).catch(() => {}); } },
          { label: '🚚 Սեղմեք «Մեկնեցի»', done: withOutbox.some((o) => (o.driverId === me.id || o.crew.includes(me.id)) && (o.status === 'on_the_way' || o.status === 'delivered')), onPress: () => {} },
          { label: '✓ Սեղմեք «Իջեցված է»', done: withOutbox.some((o) => (o.driverId === me.id || o.crew.includes(me.id)) && o.status === 'delivered'), onPress: () => {} },
        ]} />
      )}
      {loader ? (() => {
        // §127. բանվոր՝ ամսվա բարձումները (իր «💪»-երը)
        const loads = monthCount(withOutbox.flatMap((o) => o.events.filter((e) => e.text.startsWith('💪') && e.byName === me.name).map((e) => e.at)));
        const toLoad = stops.filter((o) => o.status === 'preparing' && !o.loadedAt).length;
        const returned = stops.filter((o) => o.status === 'preparing' && !o.loadedAt && o.loadNote).length;
        return (
          <MonthRing tone="loader" title="Բարձված" countLabel="բարձում"
            stats={loads}
            chips={[{ value: toLoad, label: 'բարձելու' }, { value: returned, label: 'վերադարձ', warn: returned > 0 }, { value: done.length, label: 'այսօր' }]}
            subject={{ kind: 'user', id: userId, fix: () => router.push('/me') }}
          />
        );
      })() : (() => {
        // §116. վարորդ, առաքիչ՝ ամսվա առաքվածների թիվը (առանց գումարի)
        const delivered = monthCount(withOutbox.filter((o) => (o.driverId === me.id || o.crew.includes(me.id)) && o.status === 'delivered').map((o) => [...o.events].reverse().find((e) => e.text === 'Առաքեց' || e.text === '📥 Ստացա')?.at ?? o.events[o.events.length - 1]?.at));
        const d = new Date();
        const ym = (x: Date) => `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`;
        const cur = kmRows.filter((r) => r.day.startsWith(ym(d)));
        const prevMonth = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        const prev = kmRows.filter((r) => r.day.startsWith(ym(prevMonth)) && Number(r.day.slice(8)) <= d.getDate());
        const sum = (rs: typeof kmRows) => rs.reduce((a, r) => a + (r.km_estimate ?? 0), 0);
        const km = sum(cur);
        const worked = cur.filter((r) => (r.km_estimate ?? 0) > 0).length;
        return (
      <MonthRing tone="driver" title="Կիլոմետր" countLabel="կմ"
        stats={{ amount: 0, count: km, prev: 0, prevCount: sum(prev) }}
        chips={[{ value: delivered.count, label: 'առաքում', onPress: () => router.push('/driver/history') }, { value: worked, label: 'օր աշխատանք' }, { value: worked ? `${Math.round(km / worked)} կմ` : '—', label: 'միջինը օրը' }]}
        subject={{ kind: 'user', id: userId, fix: () => router.push('/me') }}
      />
        );
      })()}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center', marginBottom: 12 }}>
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: online ? colors.primary : colors.accent }} />
        <Text style={styles.muted}>
          {online ? 'Կապ կա' : 'Առանց ինտերնետի · տվյալները պահված են հեռախոսում'}
          {outbox.length ? ` · չուղարկված՝ ${outbox.length}` : ''}
          {lastSync ? ` · ${formatTime(lastSync)}` : ''}
        </Text>
      </View>

      <VerificationBanner />
      {!checkedIn ? (
        <View style={[styles.card, { gap: 10, marginBottom: 10, borderColor: colors.live }]}>
          <Text style={styles.strong}>Բարի լույս, {me.name} 👋</Text>
          <Text style={styles.muted}>Սեղմեք, որ մենեջերները տեսնեն, որ այսօր գործի եք</Text>
          <Button
            label="Գործի եմ"
            onPress={async () => {
              if (!uid) return;
              const next: DriverAction[] = [...outbox, { kind: 'checkin', id: `${Date.now()}`, driverId: me.id, firmId: me.firmId, day: today.day, at: new Date().toISOString() }];
              setOutbox(next);
              await saveOutbox(uid, next);
              sync();
            }}
          />
        </View>
      ) : null}

      <RefreshScroll onRefresh={loadFinished} contentContainerStyle={{ gap: 10, paddingBottom: 24 }}>
        <InvitesCard />
        {ready.length ? (
          <Button label={`🚚 Մեկնեցի · ${ready.length} պատվեր`} onPress={() => act(ready.map((o) => o.id), 'on_the_way')} />
        ) : null}
        {current && shop ? (
          <View style={{ backgroundColor: colors.dark, borderRadius: 20, padding: 16, gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <ShopLogo name={shop.name} uri={shop.logoUrl} size={44} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: '#FFFFFF', fontSize: 18, fontWeight: '700' }}>{shop.name}</Text>
                <Text style={{ color: colors.onDarkMuted, fontSize: 13 }}>
                  {placeLine(shop.district, shop.address, ' · ')}
                </Text>
              </View>
              {shop.phone ? (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Զանգել սպառողին"
                  onPress={() => Linking.openURL(`tel:${shop.phone}`)}
                  style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.darkSoft, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ fontSize: 16 }}>📞</Text>
                </Pressable>
              ) : null}
            </View>

            <View style={{ backgroundColor: colors.darkSoft, borderRadius: radius.md, paddingHorizontal: 14 }}>
              {current.items.map((it, i) => {
                const p = products.find((x) => x.id === it.productId);
                return (
                  <View
                    key={it.productId}
                    style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: '#8F3D55' }}>
                    <Text style={{ color: '#FFFFFF', flex: 1, fontSize: 15 }}>{p?.name ?? 'Ապրանք'}</Text>
                    <Text style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15 }}>{p ? formatQty(p, it.sentQty ?? it.qty) : it.sentQty ?? it.qty}</Text>
                  </View>
                );
              })}
            </View>

            {current.status === 'preparing' ? (
              <Text style={{ color: colors.onDarkMuted, fontSize: 13 }}>
                {current.packState === 'returned' ? `↩ Վերադարձված է պահեստ. ${current.packNote ?? ''}` : current.packedAt ? '📦 Հավաքված է' : '📦 Պահեստը դեռ հավաքում է'}
                {current.loadedAt && current.loadedBy !== me.id ? ` · 💪 Բարձեց՝ ${emp(current.loadedBy)?.name ?? ''}` : ''}
              </Text>
            ) : null}
            {current.loadNote && current.status === 'preparing' && !current.loadedAt ? (
              <View style={{ backgroundColor: colors.warnBg, borderLeftWidth: 4, borderLeftColor: colors.accent, borderRadius: 8, padding: 8 }}>
                <Text style={{ color: colors.warnText, fontSize: 13 }}>↩ Սխալ է բարձված. {current.loadNote}</Text>
              </View>
            ) : null}
            {crewNames.length ? <Text style={{ color: colors.onDarkMuted, fontSize: 13 }}>👥 {crewNames.join(', ')}</Text> : null}
            <CrewButtons
              o={current} loader={loader} meId={me.id} hasLoader={hasLoader(current)} wrong={wrong} setWrong={setWrong}
              onStep={(k, note) => step(current, k, note)} onUnload={() => act([current.id], 'delivered')}
            />
            <Button kind="outline" label="🧭 Ճանապարհ" onPress={() => openRoute(shop)} />
            {manager?.phone ? (
              <Pressable accessibilityRole="button" onPress={() => Linking.openURL(`tel:${manager.phone}`)} hitSlop={8}>
                <Text style={{ color: colors.onDarkMuted, textAlign: 'center' }}>Խնդիր կա · զանգել մենեջերին ({manager.name})</Text>
              </Pressable>
            ) : null}
          </View>
        ) : (
          <View style={[styles.card, { gap: 10 }]}>
            {today.finishedAt ? (
              <>
                <Text style={styles.strong}>Օրն ավարտված է {formatTime(today.finishedAt)}-ին ✓</Text>
                <Text style={styles.body}>
                  {today.stops} կանգառ
                  {today.startedAt ? ` · ${formatTime(today.startedAt)}–${formatTime(today.finishedAt)}` : ''}
                  {today.km != null ? ` · մոտ ${today.km} կմ` : ''}
                </Text>
                {vsUsual != null && Math.abs(vsUsual) >= 10 ? (
                  <Text style={{ color: vsUsual > 0 ? colors.primary : colors.warnText, fontWeight: '600' }}>
                    {vsUsual > 0 ? `Այսօր ավարտեցիք ${vsUsual} րոպե ավելի շուտ, քան սովորաբար 👏` : `Այսօր ավարտեցիք ${-vsUsual} րոպե ավելի ուշ, քան սովորաբար`}
                  </Text>
                ) : null}
              </>
            ) : (
              <>
                <Text style={styles.strong}>{done.length ? 'Բոլոր կանգառներն ավարտված են 🎉' : 'Այսօր պատվեր չկա'}</Text>
                <Text style={styles.muted}>Նոր պատվերները կհայտնվեն, երբ կապ լինի</Text>
                {done.length ? (
                  <Button
                    kind="dark"
                    label="Ավարտել օրը"
                    onPress={async () => {
                      if (!uid) return;
                      const next: DriverAction[] = [
                        ...outbox,
                        {
                          kind: 'finish',
                          id: `${Date.now()}`,
                          driverId: me.id,
                          firmId: me.firmId,
                          day: today.day,
                          at: new Date().toISOString(),
                          startedAt: today.startedAt,
                          stops: today.stops,
                          km: today.km,
                        },
                      ];
                      setOutbox(next);
                      await saveOutbox(uid, next);
                      sync();
                    }}
                  />
                ) : null}
              </>
            )}
          </View>
        )}

        <Button kind="outline" label="Պատմություն · վերջին 7 օր" onPress={() => router.push('/driver/history')} />

        {open.length > 1 ? <Text style={[styles.strong, { fontSize: 15, marginTop: 6 }]}>Հաջորդ կանգառները</Text> : null}
        {open
          .filter((o) => o.id !== current?.id)
          .map((o) => {
            const s = shops.find((x) => x.id === o.shopId);
            return (
              <Pressable
                key={o.id}
                accessibilityRole="button"
                onPress={() => setPickedId(o.id)}
                style={[styles.card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
                <Text style={[styles.strong, { flex: 1 }]}>{s?.name}</Text>
                <Text style={styles.muted}>{o.status === 'on_the_way' ? 'Ճանապարհին' : o.checkedAt ? '✓ ստուգված' : o.loadedAt ? '💪 բարձված' : `${o.items.length} ապրանք`}</Text>
              </Pressable>
            );
          })}

        {done.length ? <Text style={[styles.strong, { fontSize: 15, marginTop: 6 }]}>{loader ? 'Կատարված' : 'Առաքված'}</Text> : null}
        {done.map((o) => (
          <View key={o.id} style={[styles.card, { opacity: 0.6, flexDirection: 'row', justifyContent: 'space-between' }]}>
            <Text style={styles.body}>{shops.find((x) => x.id === o.shopId)?.name}</Text>
            <Text style={styles.muted}>{o.status === 'delivered' ? '✓' : o.checkedAt ? '💪 ✓ ստուգված' : '💪 սպասում է ստուգման'}</Text>
          </View>
        ))}
      </RefreshScroll>
      <RouteOpener shop={shop} />
    </Screen>
  );
}

type Step = 'loaded' | 'checked' | 'both' | 'wrong';

/** §127. խմբի կոճակները՝ ըստ դերի և քայլի (ով կա խմբում, նա էլ անում է բացակայողի քայլը) */
function CrewButtons({ o, loader, meId, hasLoader, wrong, setWrong, onStep, onUnload }: {
  o: Order; loader: boolean; meId: string; hasLoader: boolean; wrong: string | null; setWrong: (v: string | null) => void;
  onStep: (k: Step, note?: string) => void; onUnload: () => void;
}) {
  const dim = { color: colors.onDarkMuted, fontSize: 13, textAlign: 'center' as const };
  if (o.status === 'on_the_way') return <Button label="✓ Իջեցված է" onPress={onUnload} />;
  if (loader) return <Button label={o.loadNote ? '✓ Ուղղեցի, բարձված է' : '✓ Բարձված է'} onPress={() => onStep('loaded')} />;
  if (wrong !== null) {
    return (
      <View style={{ gap: 8 }}>
        <TextInput
          value={wrong} onChangeText={setWrong} autoFocus placeholder="Ինչն է սխալ (օր.՝ Կաթ՝ 8, ոչ թե 10)" placeholderTextColor="#9A8F86"
          style={{ backgroundColor: '#FFFFFF', borderRadius: radius.md, padding: 12, fontSize: 15, color: '#2A2018' }}
        />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button kind="outline" label="Չեղարկել" onPress={() => setWrong(null)} style={{ flex: 1 }} />
          <Button kind="warn" label="↩ Ուղարկել" disabled={!wrong.trim()} onPress={() => onStep('wrong', wrong.trim())} style={{ flex: 1 }} />
        </View>
      </View>
    );
  }
  if (o.checkedAt) return <Text style={dim}>✓ Ստուգված է · սեղմեք «🚚 Մեկնեցի», երբ պատրաստ լինեք</Text>;
  // բանվորը բարձել է → ստուգում
  if (o.loadedAt && o.loadedBy !== meId) {
    return (
      <View style={{ gap: 8 }}>
        <Button kind="primary" label={`✓ Հաստատում եմ՝ ներսում կա ${o.items.length} ապրանք`} onPress={() => onStep('checked')} />
        <Button kind="warn" label="↩ Սխալ է բարձված" onPress={() => setWrong('')} />
      </View>
    );
  }
  // պահեստը հավաքել է (ոչ ⏱) → սխալը վերադարձվում է պահեստին
  const canReturn = !!o.packedAt && !o.packedAuto && !!o.packedBy;
  return (
    <View style={{ gap: 8 }}>
      {hasLoader ? <Text style={dim}>💪 Բանվորը դեռ բարձում է</Text> : null}
      <Button kind={hasLoader ? 'outline' : 'primary'} label={hasLoader ? '✓ Ես եմ բարձել և ստուգել' : '✓ Բարձված և ստուգված'} onPress={() => onStep('both')} />
      {canReturn ? <Button kind="warn" label="↩ Սխալ է հավաքված" onPress={() => setWrong('')} /> : null}
    </View>
  );
}

/** Ներքևի գոտու «🧭 Ճանապարհ» (?tab=route). բացում է ընթացիկ սպառողի ճանապարհը և մաքրում պարամետրը (SPEC §52) */
function RouteOpener({ shop }: { shop?: Shop }) {
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  useEffect(() => {
    if (tab !== 'route') return;
    if (shop) openRoute(shop);
    // replace-ը հաստատ հանում է ?tab=route-ը. հաջորդ կանգառին անցնելիս քարտեզը ինքն իրեն չի բացվի, իսկ կոճակը նորից կաշխատի
    router.replace('/driver');
  }, [tab, shop]);
  return null;
}
