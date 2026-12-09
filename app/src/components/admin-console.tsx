// 🛡 Նոր ադմին (SPEC §90). ընդհանուր առևտուր, բոլոր մարդիկ, ֆիրմաներ, խանութներ, պատվերներ, մատյան։
// Համակարգչի համար՝ աղյուսակներ; տվյալները՝ միայն admin_* ֆունկցիաներով (ադմինի ստուգումը բազայում է)։
import { useEffect, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';

import { formatAmd } from '@/lib/rules';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Chips, styles } from '@/lib/ui';

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString('hy-AM', { day: '2-digit', month: '2-digit', year: '2-digit' }) : '—');
const num = (n: number) => Math.round(n).toLocaleString('en-US').replace(/,/g, ' ');

/** Տվյալներ RPC-ից՝ փոքր դադարով (որոնման համար) */
function useRpc<T>(fn: string, args: Record<string, unknown>, deps: unknown[], delay = 250) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    const t = setTimeout(async () => {
      const res = await supabase.rpc(fn, args);
      if (!live) return;
      setError(res.error?.message ?? null);
      setData((res.data ?? null) as T | null);
    }, delay);
    return () => { live = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { data, error, refresh: () => setTick((x) => x + 1) };
}

function Search({ value, onChange, placeholder }: { value: string; onChange: (s: string) => void; placeholder: string }) {
  return (
    <TextInput placeholderTextColor={colors.textMuted} value={value} onChangeText={onChange} placeholder={placeholder} accessibilityLabel={placeholder}
      style={{ minHeight: 42, maxWidth: 420, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 12, backgroundColor: colors.card, color: colors.text }} />
  );
}

// ───────────── Աղյուսակ (սեղմելով վերնագրին՝ դասավորում) ─────────────
export type Col<T> = { key: string; label: string; width: number; align?: 'right'; value?: (r: T) => string | number; render?: (r: T) => ReactNode };

export function Table<T>({ rows, cols, rowKey, empty = 'Ոչինչ չկա' }: { rows: T[]; cols: Col<T>[]; rowKey: (r: T) => string; empty?: string }) {
  const [sort, setSort] = useState<{ key: string; desc: boolean } | null>(null);
  const col = cols.find((c) => c.key === sort?.key);
  const val = (c: Col<T>, r: T) => (c.value ? c.value(r) : ((r as Record<string, unknown>)[c.key] as string | number) ?? '');
  const list = col
    ? [...rows].sort((a, b) => {
        const x = val(col, a), y = val(col, b);
        const d = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'hy');
        return sort!.desc ? -d : d;
      })
    : rows;
  const cell = (c: Col<T>) => ({ width: c.width, paddingHorizontal: 8, paddingVertical: 8, textAlign: c.align ?? 'left' } as const);
  return (
    <ScrollView horizontal style={{ flexGrow: 0 }} contentContainerStyle={{ flexGrow: 1 }}>
      <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.card, minWidth: '100%' }}>
        <View style={{ flexDirection: 'row', borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.warmBg }}>
          {cols.map((c) => (
            <Pressable key={c.key} accessibilityRole="button" accessibilityLabel={`Դասավորել՝ ${c.label}`}
              onPress={() => setSort(sort?.key === c.key ? { key: c.key, desc: !sort.desc } : { key: c.key, desc: true })}>
              <Text style={[cell(c), { fontSize: 12, fontWeight: '700', color: colors.textMuted }]}>
                {c.label}{sort?.key === c.key ? (sort.desc ? ' ↓' : ' ↑') : ''}
              </Text>
            </Pressable>
          ))}
        </View>
        {list.length === 0 ? <Text style={[styles.muted, { padding: 12 }]}>{empty}</Text> : null}
        {list.map((r) => (
          <View key={rowKey(r)} style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderColor: colors.border }}>
            {cols.map((c) => (c.render ? <View key={c.key} style={{ width: c.width, paddingHorizontal: 8, paddingVertical: 4 }}>{c.render(r)}</View>
              : <Text key={c.key} style={[cell(c), { fontSize: 13, color: colors.text }]} numberOfLines={2}>{String(val(c, r))}</Text>))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <View style={[styles.card, { flexGrow: 1, flexBasis: 180, gap: 2 }]}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={{ fontSize: 24, fontWeight: '700', color: colors.text }}>{value}</Text>
      {sub ? <Text style={styles.muted}>{sub}</Text> : null}
    </View>
  );
}

// ───────────── 📊 Ընդհանուր ─────────────
type Daily = { day: string; orders: number; amount: number };
type Top = { id: string; name: string; orders: number; amount: number };
type Overview = {
  from: string; users: number; users_new: number; banned: number; firms: number; shops: number; links: number; orders: number; amount: number; paid: number;
  roles: Record<'firm' | 'manager' | 'driver' | 'shop' | 'business' | 'freelancer', number>; daily: Daily[]; top_firms: Top[]; top_shops: Top[];
};

/** Օրական շրջանառություն. մեկ շարք (առանց լեգենդի), հպում/մկնիկ՝ արժեքը, «Աղյուսակ»՝ թվերով */
function DailyChart({ daily }: { daily: Daily[] }) {
  const [at, setAt] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const max = Math.max(1, ...daily.map((d) => d.amount));
  const sel = at !== null ? daily[at] : null;
  return (
    <View style={[styles.card, { gap: 8 }]}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <Text style={styles.strong}>Շրջանառությունը ըստ օրերի</Text>
        <Pressable accessibilityRole="button" onPress={() => setTable(!table)} hitSlop={8}>
          <Text style={styles.muted}>{table ? '📊 Գրաֆիկ' : '☰ Աղյուսակ'}</Text>
        </Pressable>
      </View>
      {table ? (
        <Table rows={[...daily].reverse()} rowKey={(d) => d.day}
          cols={[
            { key: 'day', label: 'Օր', width: 110, value: (d) => d.day, render: (d) => <Text style={{ color: colors.text, fontSize: 13 }}>{day(d.day)}</Text> },
            { key: 'orders', label: 'Պատվեր', width: 90, align: 'right' },
            { key: 'amount', label: 'Գումար', width: 140, align: 'right', value: (d) => d.amount, render: (d) => <Text style={{ color: colors.text, fontSize: 13, textAlign: 'right' }}>{formatAmd(d.amount)}</Text> },
          ]} />
      ) : (
        <>
          <Text style={[styles.muted, { minHeight: 18 }]}>{sel ? `${day(sel.day)} · ${sel.orders} պատվեր · ${formatAmd(sel.amount)}` : `Առավելագույնը՝ ${formatAmd(max)} օրական`}</Text>
          <View style={{ height: 160, flexDirection: 'row', alignItems: 'flex-end', gap: 2, borderBottomWidth: 1, borderColor: colors.borderStrong }}>
            {daily.map((d, i) => (
              <Pressable key={d.day} accessibilityLabel={`${day(d.day)}՝ ${formatAmd(d.amount)}`}
                onHoverIn={() => setAt(i)} onHoverOut={() => setAt(null)} onPress={() => setAt(at === i ? null : i)}
                style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
                <View style={{ height: `${Math.max(d.amount ? 2 : 0, (d.amount / max) * 100)}%`, backgroundColor: colors.primaryText, opacity: at === null || at === i ? 1 : 0.45, borderTopLeftRadius: 4, borderTopRightRadius: 4 }} />
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Text style={styles.muted}>{day(daily[0]?.day ?? null)}</Text>
            <Text style={styles.muted}>{day(daily[daily.length - 1]?.day ?? null)}</Text>
          </View>
        </>
      )}
    </View>
  );
}

export function AdminOverview() {
  const [days, setDays] = useState<'7' | '30' | '90'>('30');
  const { data: o, error } = useRpc<Overview>('admin_overview', { p_days: Number(days) }, [days], 0);
  const topCols: Col<Top>[] = [
    { key: 'name', label: 'Անուն', width: 220 },
    { key: 'orders', label: 'Պատվեր', width: 80, align: 'right' },
    { key: 'amount', label: 'Գումար', width: 130, align: 'right', render: (r) => <Text style={{ color: colors.text, fontSize: 13, textAlign: 'right' }}>{formatAmd(r.amount)}</Text> },
  ];
  return (
    <View style={{ gap: 12 }}>
      <Chips options={[{ value: '7', label: '7 օր' }, { value: '30', label: '30 օր' }, { value: '90', label: '90 օր' }]} value={days} onChange={setDays} />
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      {o ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <Tile label="Շրջանառություն" value={formatAmd(o.amount)} sub={`${num(o.orders)} պատվեր`} />
            <Tile label="Վճարված (հաստատված)" value={formatAmd(o.paid)} />
            <Tile label="Գրանցված մարդիկ" value={num(o.users)} sub={`+${num(o.users_new)} նոր · ⛔ ${o.banned}`} />
            <Tile label="Ֆիրմաներ / խանութներ" value={`${num(o.firms)} / ${num(o.shops)}`} sub={`${num(o.links)} ակտիվ կապ`} />
          </View>
          <Text style={styles.muted}>
            Դերեր՝ ֆիրմայի աշխատող {o.roles.firm} (մենեջեր {o.roles.manager}) · խանութ {o.roles.shop} · բիզնես {o.roles.business} · վարորդ {o.roles.driver} · ազատ {o.roles.freelancer}
          </Text>
          <DailyChart daily={o.daily} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
            <View style={{ flexGrow: 1, flexBasis: 420, gap: 6 }}>
              <Text style={styles.strong}>🏭 Լավագույն ֆիրմաները</Text>
              <Table rows={o.top_firms} cols={topCols} rowKey={(r) => r.id} />
            </View>
            <View style={{ flexGrow: 1, flexBasis: 420, gap: 6 }}>
              <Text style={styles.strong}>🏪 Լավագույն խանութները</Text>
              <Table rows={o.top_shops} cols={topCols} rowKey={(r) => r.id} />
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

// ───────────── 👥 Մարդիկ ─────────────
/** ֆիրմայի դերերը՝ հայերեն */
const roleText = (r: string) => r.replace('admin', 'տնօրեն').replace('manager', 'մենեջեր').replace('staff', 'աշխատող').replace('driver', 'վարորդ');
type User = { user_id: string; email: string; name: string | null; code: string | null; roles: string[]; places: string | null; created_at: string; last_sign_in_at: string | null; banned: boolean; is_admin: boolean };

/** Երկքայլ հաստատում (առանց պատուհանի). առաջին սեղմում՝ «Հաստատե՞լ» */
function Confirm({ label, onYes, danger }: { label: string; onYes: () => void; danger?: boolean }) {
  const [ask, setAsk] = useState(false);
  return ask ? (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Pressable accessibilityRole="button" onPress={() => { setAsk(false); onYes(); }}><Text style={{ color: colors.danger, fontWeight: '700' }}>Այո</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setAsk(false)}><Text style={styles.muted}>Ոչ</Text></Pressable>
    </View>
  ) : (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => setAsk(true)}>
      <Text style={{ color: danger ? colors.danger : colors.primaryText, fontWeight: '700' }}>{label}</Text>
    </Pressable>
  );
}

export function AdminUsers() {
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const { data, error, refresh } = useRpc<User[]>('admin_users', { p_q: q, p_role: role }, [q, role]);
  const ban = async (u: User, v: boolean) => {
    const { error: e } = await supabase.rpc('admin_set_banned', { p_user: u.user_id, p_banned: v });
    setMsg(e ? e.message : `${u.name ?? u.email}՝ ${v ? '⛔ արգելափակված' : '✓ բացված'}`);
    refresh();
  };
  return (
    <View style={{ gap: 10 }}>
      <Search value={q} onChange={setQ} placeholder="Որոնել՝ անուն, էլ. փոստ, P- կոդ, տեղ" />
      <Chips value={role} onChange={setRole} options={[
        { value: '', label: 'Բոլորը' }, { value: 'ֆիրմա', label: 'Ֆիրմա' }, { value: 'խանութ', label: 'Խանութ' }, { value: 'բիզնես', label: 'Բիզնես' },
        { value: 'վարորդ', label: 'Վարորդ' }, { value: 'ազատ', label: 'Ազատ' }, { value: 'ադմին', label: 'Ադմին' }, { value: 'none', label: 'Առանց դերի' }, { value: 'banned', label: '⛔ Արգելափակված' },
      ]} />
      {error || msg ? <Text style={{ color: error ? colors.danger : colors.text }}>{error ?? msg}</Text> : null}
      {data ? <Text style={styles.muted}>{data.length === 500 ? 'Առաջին 500-ը' : `${data.length} մարդ`}</Text> : null}
      <Table rows={data ?? []} rowKey={(u) => u.user_id} cols={[
        { key: 'name', label: 'Անուն', width: 160, value: (u) => u.name ?? '—' },
        { key: 'email', label: 'Էլ. փոստ', width: 220 },
        { key: 'code', label: 'Կոդ', width: 80, value: (u) => u.code ?? '' },
        { key: 'roles', label: 'Դեր', width: 160, value: (u) => u.roles.map(roleText).join(', ') || '—' },
        { key: 'places', label: 'Տեղ', width: 190, value: (u) => u.places ?? '' },
        { key: 'created_at', label: 'Գրանցվել', width: 90, value: (u) => u.created_at, render: (u) => <Text style={{ color: colors.text, fontSize: 13 }}>{day(u.created_at)}</Text> },
        { key: 'last_sign_in_at', label: 'Վերջին մուտք', width: 100, value: (u) => u.last_sign_in_at ?? '', render: (u) => <Text style={{ color: colors.text, fontSize: 13 }}>{day(u.last_sign_in_at)}</Text> },
        { key: 'act', label: '', width: 130, value: (u) => (u.banned ? 1 : 0), render: (u) => (u.is_admin ? <Text style={styles.muted}>ադմին</Text>
          : u.banned ? <Confirm label="✓ Բացել" onYes={() => ban(u, false)} /> : <Confirm danger label="⛔ Արգելափակել" onYes={() => ban(u, true)} />) },
      ]} />
    </View>
  );
}

// ───────────── 🏭 Ֆիրմաներ ─────────────
type Firm = { id: string; name: string; code: string | null; tax_id: string | null; status: string; verified: boolean; archived: boolean; created_at: string; staff: number; clients: number; orders: number; amount: number };

export function AdminFirms() {
  const [q, setQ] = useState('');
  const { data, error } = useRpc<Firm[]>('admin_firms', { p_q: q }, [q]);
  return (
    <View style={{ gap: 10 }}>
      <Search value={q} onChange={setQ} placeholder="Որոնել՝ անուն, F- կոդ, ՀՎՀՀ" />
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Text style={styles.muted}>Պատվերներն ու գումարը՝ վերջին 30 օրը</Text>
      <Table rows={data ?? []} rowKey={(f) => f.id} cols={[
        { key: 'name', label: 'Անուն', width: 220 },
        { key: 'code', label: 'Կոդ', width: 90, value: (f) => f.code ?? '' },
        { key: 'tax_id', label: 'ՀՎՀՀ', width: 100, value: (f) => f.tax_id ?? '' },
        { key: 'status', label: 'Կարգավիճակ', width: 150, value: (f) => (f.archived ? 'արխիվ' : f.status === 'unclaimed' ? 'չվերցված' : f.verified ? '✓ ստուգված' : 'ակտիվ') },
        { key: 'staff', label: 'Աշխատող', width: 90, align: 'right' },
        { key: 'clients', label: 'Հաճախորդ', width: 90, align: 'right' },
        { key: 'orders', label: 'Պատվեր', width: 80, align: 'right' },
        { key: 'amount', label: 'Գումար', width: 130, align: 'right', render: (f) => <Text style={{ color: colors.text, fontSize: 13, textAlign: 'right' }}>{formatAmd(f.amount)}</Text> },
        { key: 'created_at', label: 'Ստեղծվել', width: 100, value: (f) => f.created_at, render: (f) => <Text style={{ color: colors.text, fontSize: 13 }}>{day(f.created_at)}</Text> },
      ]} />
    </View>
  );
}

// ───────────── 🏪 Խանութներ ─────────────
type Shop = { id: string; name: string; code: string | null; city: string | null; district: string | null; kind: string | null; listed: boolean; archived: boolean; created_at: string; members: number; suppliers: number; orders: number; amount: number };

export function AdminShops() {
  const [q, setQ] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const { data, error, refresh } = useRpc<Shop[]>('admin_shops', { p_q: q }, [q]);
  const list = async (s: Shop, v: boolean) => {
    const { error: e } = await supabase.rpc('admin_set_listed', { p_shop: s.id, p_listed: v });
    setMsg(e ? e.message : `${s.name}՝ ${v ? '👁 ցուցակում է' : 'թաքցված է ցուցակից'}`);
    refresh();
  };
  return (
    <View style={{ gap: 10 }}>
      <Search value={q} onChange={setQ} placeholder="Որոնել՝ անուն, S- կոդ, ՀՎՀՀ, թաղամաս" />
      {error || msg ? <Text style={{ color: error ? colors.danger : colors.text }}>{error ?? msg}</Text> : null}
      <Text style={styles.muted}>Պատվերներն ու գումարը՝ վերջին 30 օրը</Text>
      <Table rows={data ?? []} rowKey={(s) => s.id} cols={[
        { key: 'name', label: 'Անուն', width: 220 },
        { key: 'code', label: 'Կոդ', width: 90, value: (s) => s.code ?? '' },
        { key: 'district', label: 'Թաղամաս', width: 130, value: (s) => s.district ?? s.city ?? '' },
        { key: 'members', label: 'Մարդ', width: 70, align: 'right' },
        { key: 'suppliers', label: 'Մատակ.', width: 80, align: 'right' },
        { key: 'orders', label: 'Պատվեր', width: 80, align: 'right' },
        { key: 'amount', label: 'Գումար', width: 130, align: 'right', render: (s) => <Text style={{ color: colors.text, fontSize: 13, textAlign: 'right' }}>{formatAmd(s.amount)}</Text> },
        { key: 'created_at', label: 'Ստեղծվել', width: 100, value: (s) => s.created_at, render: (s) => <Text style={{ color: colors.text, fontSize: 13 }}>{day(s.created_at)}</Text> },
        { key: 'listed', label: 'Ցուցակում', width: 150, value: (s) => (s.listed ? 1 : 0), render: (s) => (s.archived ? <Text style={styles.muted}>արխիվ</Text>
          : s.listed ? <Confirm danger label="Թաքցնել" onYes={() => list(s, false)} /> : <Confirm label="👁 Ցույց տալ" onYes={() => list(s, true)} />) },
      ]} />
    </View>
  );
}

// ───────────── 📦 Պատվերներ ─────────────
type Order = { id: string; created_at: string; delivery_date: string | null; status: string; shop: string; firm: string; amount: number };
const statusText: Record<string, string> = {
  sent: 'Ուղարկված', accepted: 'Ընդունված', preparing: 'Պատրաստվում է', on_the_way: 'Ճանապարհին', delivered: 'Առաքված', returned: 'Վերադարձ',
};

export function AdminOrders() {
  const [status, setStatus] = useState('');
  const { data, error } = useRpc<Order[]>('admin_orders', { p_status: status }, [status], 0);
  return (
    <View style={{ gap: 10 }}>
      <Chips value={status} onChange={setStatus} options={[{ value: '', label: 'Բոլորը' }, ...Object.keys(statusText).map((s) => ({ value: s, label: statusText[s] }))]} />
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Text style={styles.muted}>Վերջին 300 պատվերը</Text>
      <Table rows={data ?? []} rowKey={(o) => o.id} cols={[
        { key: 'created_at', label: 'Պատվիրվել', width: 100, value: (o) => o.created_at, render: (o) => <Text style={{ color: colors.text, fontSize: 13 }}>{day(o.created_at)}</Text> },
        { key: 'delivery_date', label: 'Առաքում', width: 100, value: (o) => o.delivery_date ?? '', render: (o) => <Text style={{ color: colors.text, fontSize: 13 }}>{day(o.delivery_date)}</Text> },
        { key: 'shop', label: 'Խանութ', width: 200 },
        { key: 'firm', label: 'Ֆիրմա', width: 200 },
        { key: 'status', label: 'Կարգավիճակ', width: 130, value: (o) => statusText[o.status] ?? o.status },
        { key: 'amount', label: 'Գումար', width: 130, align: 'right', render: (o) => <Text style={{ color: colors.text, fontSize: 13, textAlign: 'right' }}>{formatAmd(o.amount)}</Text> },
      ]} />
    </View>
  );
}

// ───────────── 📜 Մատյան ─────────────
type Action = { id: number; at: string; action: string; admin: string | null; target: string | null; note: string | null };
const actionText: Record<string, string> = { ban: '⛔ Արգելափակել է', unban: '✓ Բացել է', shop_hide: 'Թաքցրել է խանութը', shop_show: '👁 Ցույց է տվել խանութը' };

export function AdminLog() {
  const { data, error } = useRpc<Action[]>('admin_log', {}, [], 0);
  return (
    <View style={{ gap: 10 }}>
      {error ? <Text style={{ color: colors.danger }}>{error}</Text> : null}
      <Table rows={data ?? []} rowKey={(a) => String(a.id)} empty="Գործողություն դեռ չկա" cols={[
        { key: 'at', label: 'Երբ', width: 160, render: (a) => <Text style={{ color: colors.text, fontSize: 13 }}>{new Date(a.at).toLocaleString('hy-AM')}</Text> },
        { key: 'admin', label: 'Ադմին', width: 220, value: (a) => a.admin ?? '' },
        { key: 'action', label: 'Ինչ', width: 200, value: (a) => actionText[a.action] ?? a.action },
        { key: 'target', label: 'Ում', width: 220, value: (a) => a.target ?? '' },
        { key: 'note', label: 'Նշում', width: 220, value: (a) => a.note ?? '' },
      ]} />
    </View>
  );
}
