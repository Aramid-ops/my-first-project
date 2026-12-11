// Հարթակի ադմին (SPEC §45). միավորների թվեր, դիրքեր, վահանի ցանկեր, մարդիկ (կոդով), ❤ թղթեր և բողոքներ
import { Image } from 'expo-image';
import { useCallback, useEffect, useState } from 'react';
import { Linking, Pressable, Text, TextInput, View } from 'react-native';

import { ShieldMark } from '@/components/score';
import { resetLink } from '@/lib/links';
import { formatTime } from '@/lib/rules';
import { pct, shieldItemLabel, type ScoreCard } from '@/lib/scores';
import { supabase } from '@/lib/supabase';
import { colors, radius } from '@/lib/theme';
import { Button, Card, styles } from '@/lib/ui';

const inputStyle = () => ({ minHeight: 44, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.sm, paddingHorizontal: 10, backgroundColor: colors.card, color: colors.text }) as const;

const pointLabel: Record<string, string> = {
  start: 'Սկզբնական (գրանցվելիս)',
  shop_order: '🏪 Խանութ՝ առաքված պատվեր',
  shop_payment: '🏪 Խանութ՝ վճարում (պարտքի նվազում)',
  shop_late_day: '🏪 Խանութ՝ վճարման ուշացում (օրը)',
  manager_order: '👔 Մենեջեր՝ առաքված պատվեր',
  manager_new_shop: '👔 Մենեջեր՝ նոր խանութ',
  up: '👍 Լավ գնահատական',
  down: '👎 Վատ գնահատական',
  shield_item: '✓ Վահանի ցանկի ամեն կետ (մեկ անգամ)',
  // SPEC §71. գործողություններ թիմում (անողին և ֆիրմային)
  accept_order: '👔 «Ընդունել» պատվերը',
  packed: '📦 Հավաքված է',
  invoice: '🧾 Ֆակտուրա',
  payment_confirm: '💳 Վճարման հաստատում',
  stock_count: '📋 Գույքագրում',
  return_received: '↩️ Վերադարձի ընդունում պահեստում',
  driver_delivered: '🚗 Վարորդ՝ առաքված',
  crew_done: '🚶 Առաքում՝ բարձել / ստուգել',
  shop_received: '🏪 Խանութ՝ «📥 Ստացա»',
};
const roleLabel: Record<string, string> = { shop: '🏪 Խանութ', firm: '🏢 Ֆիրմա', manager: '👔 Մենեջեր', driver: '🚗 Վարորդ', accountant: '🧮 Ազատ հաշվետար', staff: '🏢 Ներքին աշխատող' };
const catalog: Record<string, string[]> = {
  shop: ['phone', 'logo', 'gps', 'tax_id', 'legal_name'],
  firm: ['phone', 'logo', 'tax_id', 'legal_name', 'address', 'activated'],
  manager: ['phone', 'verified_firm'],
  driver: ['phone', 'license', 'vehicle'],
  accountant: ['phone'],
  staff: ['phone'],
};
const reasonLabel: Record<string, string> = { ...pointLabel, shield: '✓ Ցանկի կետ', admin: '🛡 Ադմին', brought: '📥 Բերած դիրք՝ ամրագրված (1 տարի)', reset: '↺ ՀՎՀՀ փոխվեց՝ զրոյից' };

/** ⚙️ Թվեր և ցանկեր */
const adFields = [
  ['activation_fee', 'Ակտիվացում (մեկ անգամ)'],
  ['tax_pct', 'Հարկ, % (հանվում է բալանսից)'],
  ['days_7', 'Գովազդ՝ 7 օր'],
  ['days_14', 'Գովազդ՝ 14 օր'],
  ['days_30', 'Գովազդ՝ 30 օր'],
] as const;

export function AdminSettings() {
  const [s, setS] = useState<Record<string, any> | null>(null); // eslint-disable-line @typescript-eslint/no-explicit-any
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('platform_settings').select('key, value');
    setS(Object.fromEntries((data ?? []).map((r) => [r.key, r.value])));
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (!s) return null;
  const save = async (key: string, value: unknown) => {
    const { error } = await supabase.rpc('admin_set_setting', { p_key: key, p_value: value });
    setMsg(error ? error.message : '✓ Պահված է');
    load();
  };
  const num = (v: string) => Number(v.replace(/[^\d-]/g, '')) || 0;
  return (
    <View style={{ gap: 12 }}>
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
      <Card style={{ gap: 8 }}>
        <Text style={styles.strong}>Միավորներ</Text>
        {Object.keys(pointLabel).map((k) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.body, { flex: 1 }]}>{pointLabel[k]}</Text>
            <TextInput accessibilityLabel={pointLabel[k]} value={String(s.points?.[k] ?? 0)} keyboardType="numbers-and-punctuation"
              onChangeText={(v) => setS({ ...s, points: { ...s.points, [k]: v === '-' ? v : num(v) } })} style={[inputStyle(), { width: 80, textAlign: 'right' }]} />
          </View>
        ))}
        <Button label="Պահել միավորները" onPress={() => save('points', Object.fromEntries(Object.entries(s.points).map(([k, v]) => [k, Number(v) || 0])))} />
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={styles.strong}>Դիրքեր (միավորների շեմ)</Text>
        {(s.levels as number[]).map((v, i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.body, { flex: 1 }]}>Դիրք {i + 2}՝ սկսած</Text>
            <TextInput accessibilityLabel={`Դիրք ${i + 2}`} value={String(v)} keyboardType="number-pad"
              onChangeText={(t) => setS({ ...s, levels: s.levels.map((x: number, j: number) => (j === i ? num(t) : x)) })} style={[inputStyle(), { width: 90, textAlign: 'right' }]} />
          </View>
        ))}
        <Button label="Պահել դիրքերը" onPress={() => save('levels', [...s.levels].sort((a: number, b: number) => a - b))} />
      </Card>
      <Card style={{ gap: 10 }}>
        <Text style={styles.strong}>✓ Վահանի ցանկեր՝ ըստ դերի</Text>
        {Object.keys(catalog).map((role) => (
          <View key={role} style={{ gap: 6 }}>
            <Text style={styles.body}>{roleLabel[role]}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {catalog[role].map((it) => {
                const on = (s.shield?.[role] ?? []).includes(it);
                return (
                  <Pressable key={it} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                    onPress={() => setS({ ...s, shield: { ...s.shield, [role]: on ? s.shield[role].filter((x: string) => x !== it) : [...(s.shield?.[role] ?? []), it] } })}
                    style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 16, borderWidth: 1, borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primarySoft : colors.card }}>
                    <Text style={{ color: colors.text, fontSize: 13 }}>{on ? '✓ ' : ''}{shieldItemLabel[it]}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
        <Button label="Պահել ցանկերը" onPress={() => save('shield', s.shield)} />
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={styles.strong}>📣 Ակտիվացում և գովազդ, ֏</Text>
        {adFields.map(([k, l]) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.body, { flex: 1 }]}>{l}</Text>
            <TextInput accessibilityLabel={l} value={String(s.ads?.[k] ?? 0)} keyboardType="number-pad"
              onChangeText={(t) => setS({ ...s, ads: { ...s.ads, [k]: Math.abs(num(t)) } })} style={[inputStyle(), { width: 90, textAlign: 'right' }]} />
          </View>
        ))}
        <Text style={styles.muted}>Ակտիվացման ամբողջ գումարը (հարկը հանած) նստում է ֆիրմայի գովազդի բալանսին։</Text>
        <Button label="Պահել" onPress={() => save('ads', s.ads)} />
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={styles.strong}>❤ Առողջ սնունդ</Text>
        {[['valid_months', 'Թղթի ժամկետ (ամիս)'], ['remind_days', 'Հիշեցում՝ ժամկետից առաջ (օր)']].map(([k, l]) => (
          <View key={k} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.body, { flex: 1 }]}>{l}</Text>
            <TextInput accessibilityLabel={l} value={String(s.heart?.[k] ?? 0)} keyboardType="number-pad"
              onChangeText={(t) => setS({ ...s, heart: { ...s.heart, [k]: num(t) } })} style={[inputStyle(), { width: 80, textAlign: 'right' }]} />
          </View>
        ))}
        <Button label="Պահել" onPress={() => save('heart', s.heart)} />
      </Card>
    </View>
  );
}

type Found = { kind: 'shop' | 'firm' | 'user'; id: string; name: string; card: ScoreCard | null; events: { delta: number; reason: string; note: string | null; at: string }[] };

/** 👤 Մարդիկ. գտնել կոդով (P-, S-, F-) → միավորներ, վահան, պատմություն */
export function AdminPeople() {
  const [code, setCode] = useState('');
  const [f, setF] = useState<Found | null>(null);
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [mail, setMail] = useState('');
  // 🔑 օգնություն՝ եթե մարդը չի կարողանում մտնել. վերականգնման նամակ նրա էլ. փոստին (SPEC §49)
  const sendReset = async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(mail.trim(), { redirectTo: resetLink });
    setMsg(error ? (error.status === 429 ? 'Շատ փորձեր. փորձեք մի քիչ ուշ' : error.message) : `✓ Հղումն ուղարկված է՝ ${mail.trim()}`);
    if (!error) setMail('');
  };
  const find = async (c = code) => {
    const { data, error } = await supabase.rpc('admin_find', { p_code: c });
    setF((data as Found) ?? null);
    setMsg(error ? error.message : data ? null : 'Չգտնվեց');
  };
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    setMsg(error ? error.message : '✓ Պահված է');
    if (!error) { setDelta(''); setNote(''); find(); }
  };
  const c = f?.card;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Կոդ" placeholder="Կոդ՝ P-…, S-…, F-…" autoCapitalize="characters" value={code} onChangeText={setCode} onSubmitEditing={() => find()} style={[inputStyle(), { flex: 1 }]} />
        <Button label="Գտնել" onPress={() => find()} />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Էլ. փոստ՝ վերականգնման համար" placeholder="Էլ. փոստ՝ գաղտնաբառը վերականգնելու" autoCapitalize="none" keyboardType="email-address" value={mail} onChangeText={setMail} style={[inputStyle(), { flex: 1 }]} />
        <Button kind="outline" label="🔑 Ուղարկել հղում" disabled={!mail.includes('@')} onPress={sendReset} />
      </View>
      {msg ? <Text style={{ color: msg.startsWith('✓') ? colors.primaryText : colors.warnText }}>{msg}</Text> : null}
      {f ? (
        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text style={[styles.strong, { fontSize: 18, flex: 1 }]}>{f.name}</Text>
            {c?.shield ? <ShieldMark size={24} /> : null}
          </View>
          {c ? (
            <>
              <Text style={styles.body}>
                {roleLabel[c.role] ?? c.role} · Դիրք {c.level} · {c.points} միավոր{pct(c) != null ? ` · 👍 ${pct(c)}% (${c.up + c.down})` : ''}
              </Text>
              <Text style={styles.muted}>Ցանկ՝ {c.items.map((i) => `${i.done ? '✓' : '○'} ${shieldItemLabel[i.item] ?? i.item}`).join(' · ') || '—'}</Text>
              <Text style={styles.strong}>Միավորներ ավելացնել / հանել</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Քանակ" placeholder="+100 / -50" keyboardType="numbers-and-punctuation" value={delta} onChangeText={setDelta} style={[inputStyle(), { width: 100 }]} />
                <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Պատճառ" placeholder="Պատճառ" value={note} onChangeText={setNote} style={[inputStyle(), { flex: 1 }]} />
              </View>
              <Button kind="dark" label="Պահել" disabled={!Number(delta) || !note.trim()}
                onPress={() => run(supabase.rpc('admin_adjust_points', { p_kind: f.kind, p_id: f.id, p_delta: Math.round(Number(delta)), p_note: note }))} />
              <Text style={styles.strong}>✓ Վահան {c.override == null ? '(ավտոմատ)' : c.override ? '(տրված ձեռքով)' : '(հանված ձեռքով)'}</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <Button kind="outline" label="Հանել" onPress={() => run(supabase.rpc('admin_set_shield', { p_kind: f.kind, p_id: f.id, p_value: false }))} style={{ flex: 1 }} />
                <Button kind="outline" label="Ավտոմատ" onPress={() => run(supabase.rpc('admin_set_shield', { p_kind: f.kind, p_id: f.id, p_value: null }))} style={{ flex: 1 }} />
                <Button label="Տալ ✓" onPress={() => run(supabase.rpc('admin_set_shield', { p_kind: f.kind, p_id: f.id, p_value: true }))} style={{ flex: 1 }} />
              </View>
            </>
          ) : (
            <Text style={styles.muted}>Ներքին աշխատող է՝ միավոր չունի</Text>
          )}
          {f.events.length ? <Text style={styles.strong}>Պատմություն</Text> : null}
          {f.events.map((e, i) => (
            <Text key={i} style={styles.muted}>
              {formatTime(e.at)} · {reasonLabel[e.reason] ?? e.reason}{e.delta ? ` · ${e.delta > 0 ? '+' : ''}${e.delta}` : ''}{e.note ? ` · ${e.note}` : ''}
            </Text>
          ))}
        </Card>
      ) : null}
    </View>
  );
}

type Cert = { id: string; product: string; sku: string | null; firm: string; photo: string; at: string };
type Complaint = { id: string; product_id: string; product: string; sku: string | null; firm: string; firm_id: string; shop: string | null; reason: string; photo: string | null; at: string; healthy: boolean; blocked: boolean; count: number };
type Blocked = { id: string; product: string; firm: string; note: string | null; at: string };
type Suspended = { id: string; firm: string; note: string | null; until: string };
type Queue = { certs: Cert[]; complaints: Complaint[]; blocked: Blocked[]; suspended: Suspended[] };

/** ❤ Որակի թղթեր (հաստատել) և բողոքներ (ընթացք տալ) */
export function AdminHealth({ onCount }: { onCount?: (n: number) => void }) {
  const [q, setQ] = useState<Queue | null>(null);
  const [note, setNote] = useState<Record<string, string>>({});
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.rpc('admin_health_queue');
    const v = { certs: [], complaints: [], blocked: [], suspended: [], ...(data ?? {}) } as Queue;
    setQ(v);
    onCount?.(v.certs.length + v.complaints.length);
  }, [onCount]);
  useEffect(() => {
    load();
  }, [load]);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => {
    const { error } = await p;
    setMsg(error?.message ?? null);
    load();
  };
  if (!q) return null;
  return (
    <View style={{ gap: 12 }}>
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      <Text style={styles.strong}>Որակի թղթեր · {q.certs.length}</Text>
      {!q.certs.length ? <Text style={styles.muted}>Սպասող թուղթ չկա</Text> : null}
      {q.certs.map((c) => (
        <Card key={c.id} style={{ gap: 8 }}>
          <Text style={[styles.strong, { fontSize: 17 }]}>{c.product}</Text>
          <Text style={styles.muted}>{c.firm}{c.sku ? ` · ${c.sku}` : ''} · {formatTime(c.at)}</Text>
          <Pressable accessibilityRole="link" onPress={() => Linking.openURL(c.photo)}>
            <Image source={{ uri: c.photo }} style={{ width: '100%', height: 220, borderRadius: radius.sm }} contentFit="contain" accessibilityLabel="Որակի թուղթ" />
          </Pressable>
          <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Մերժման պատճառ" placeholder="Մերժման պատճառ (եթե մերժում եք)" value={note[c.id] ?? ''} onChangeText={(t) => setNote({ ...note, [c.id]: t })} style={inputStyle()} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="outline" label="Մերժել" onPress={() => run(supabase.rpc('decide_health_cert', { p_cert: c.id, p_approve: false, p_note: note[c.id] || null }))} style={{ flex: 1 }} />
            <Button label="Հաստատել ❤" onPress={() => run(supabase.rpc('decide_health_cert', { p_cert: c.id, p_approve: true }))} style={{ flex: 1 }} />
          </View>
        </Card>
      ))}
      <Text style={[styles.strong, { marginTop: 8 }]}>⚠️ Բողոքներ որակից · {q.complaints.length}</Text>
      {!q.complaints.length ? <Text style={styles.muted}>Բաց բողոք չկա</Text> : null}
      {/* §120. ըստ մատակարարի. ⛔ ապրանքը, ⏸ ֆիրման */}
      {[...new Set(q.complaints.map((c) => c.firm_id))].map((fid) => {
        const list = q.complaints.filter((c) => c.firm_id === fid);
        const fk = `f-${fid}`;
        return (
          <View key={fid} style={{ gap: 8 }}>
            <Text style={[styles.strong, { fontSize: 17 }]}>🏭 {list[0].firm} · {list.length} բողոք</Text>
            {list.map((c) => (
              <Card key={c.id} style={{ gap: 8 }}>
                <Text style={styles.strong}>{c.product} {c.healthy ? '❤️' : ''}{c.blocked ? ' ⛔' : ''}</Text>
                <Text style={styles.muted}>{c.sku ? `${c.sku} · ` : ''}{formatTime(c.at)} · ընդամենը {c.count} բողոք{c.shop ? ` · գնորդ՝ ${c.shop}` : ''}</Text>
                <Text style={styles.body}>«{c.reason}»</Text>
                {c.photo ? <Image source={{ uri: c.photo }} style={{ width: '100%', height: 180, borderRadius: radius.sm }} contentFit="contain" accessibilityLabel="Բողոքի նկար" /> : null}
                <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Նշում" placeholder="Նշում / պատճառ" value={note[c.id] ?? ''} onChangeText={(t) => setNote({ ...note, [c.id]: t })} style={inputStyle()} />
                <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                  <Button kind="outline" label="Փակել" onPress={() => run(supabase.rpc('close_health_complaint', { p_id: c.id, p_note: note[c.id] || null }))} style={{ flex: 1 }} />
                  {c.healthy ? (
                    <Button kind="dark" label="Հանել ❤" disabled={!note[c.id]?.trim()}
                      onPress={async () => {
                        await run(supabase.rpc('revoke_health', { p_product: c.product_id, p_note: note[c.id] }));
                        await run(supabase.rpc('close_health_complaint', { p_id: c.id, p_note: note[c.id] }));
                      }} style={{ flex: 1 }} />
                  ) : null}
                  {c.blocked ? null : (
                    <Button kind="dark" label="⛔ Արգելափակել" disabled={!note[c.id]?.trim()}
                      onPress={() => run(supabase.rpc('admin_block_product', { p_product: c.product_id, p_block: true, p_note: note[c.id] }))} style={{ flex: 1 }} />
                  )}
                </View>
              </Card>
            ))}
            <Card style={{ gap: 8 }}>
              <TextInput placeholderTextColor={colors.textMuted} accessibilityLabel="Ֆիրման փակելու պատճառ" placeholder="Ֆիրման փակելու պատճառ" value={note[fk] ?? ''} onChangeText={(t) => setNote({ ...note, [fk]: t })} style={inputStyle()} />
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {[3, 7, 30].map((d) => (
                  <Button key={d} kind="outline" label={`⏸ ${d} օր`} disabled={!note[fk]?.trim()}
                    onPress={() => run(supabase.rpc('admin_suspend_firm', { p_firm: fid, p_days: d, p_note: note[fk] }))} style={{ flex: 1 }} />
                ))}
                <Button kind="dark" label="⏸ 30 օր + 🚫 գրանցում" disabled={!note[fk]?.trim()}
                  onPress={() => run(supabase.rpc('admin_suspend_firm', { p_firm: fid, p_days: 30, p_note: note[fk], p_block_signup: true }))} style={{ flex: 1 }} />
              </View>
            </Card>
          </View>
        );
      })}
      {q.blocked.length ? <Text style={[styles.strong, { marginTop: 8 }]}>⛔ Արգելափակված ապրանքներ · {q.blocked.length}</Text> : null}
      {q.blocked.map((b) => (
        <Card key={b.id} style={{ gap: 6 }}>
          <Text style={styles.strong}>{b.product}</Text>
          <Text style={styles.muted}>{b.firm} · {formatTime(b.at)}{b.note ? ` · ${b.note}` : ''}</Text>
          <Button kind="outline" label="✓ Վերականգնել" onPress={() => run(supabase.rpc('admin_block_product', { p_product: b.id, p_block: false }))} />
        </Card>
      ))}
      {q.suspended.length ? <Text style={[styles.strong, { marginTop: 8 }]}>⏸ Ժամանակավոր փակ ֆիրմաներ · {q.suspended.length}</Text> : null}
      {q.suspended.map((f) => (
        <Card key={f.id} style={{ gap: 6 }}>
          <Text style={styles.strong}>{f.firm}</Text>
          <Text style={styles.muted}>մինչև {formatTime(f.until)}{f.note ? ` · ${f.note}` : ''}</Text>
          <Button kind="outline" label="✓ Բացել հիմա" onPress={() => run(supabase.rpc('admin_suspend_firm', { p_firm: f.id, p_days: 0 }))} />
        </Card>
      ))}
    </View>
  );
}
