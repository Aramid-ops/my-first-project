// Գծեր (առաքման ուղղություններ). օրեր, վարորդ, պատվերի վերջնաժամ, հիշեցում։
// Օգտագործում են ղեկավարը (բոլոր գծերը) և մենեջերը (իր գնորդների գծերը / բոլորը, եթե ֆիրման ղեկավար չունի)։
import { t, tOpts } from '@/lib/i18n';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';

import { useStore } from '@/lib/store';
import { local } from '@/lib/actions/common';
import { supabase } from '@/lib/supabase';
import { colors } from '@/lib/theme';
import type { Line, Weekday } from '@/lib/types';
import { crewTitle } from '@/lib/flow';
import { Button, Card, Chips, confirm, Field, styles } from '@/lib/ui';

const days: { d: Weekday; label: string }[] = [
  { d: 1, label: 'երկ' }, { d: 2, label: 'երք' }, { d: 3, label: 'չրք' }, { d: 4, label: 'հնգ' }, { d: 5, label: 'ուրբ' }, { d: 6, label: 'շբթ' }, { d: 7, label: 'կիր' },
];
const reminders = [
  { value: 'off', label: 'Անջատ' },
  { value: '30', label: '30 ր առաջ' },
  { value: '60', label: '1 ժ առաջ' },
  { value: '120', label: '2 ժ առաջ' },
];
/** «1730» → «17:30»; վավեր է միայն 00:00–23:59 */
// «1800» → «18:00»; գրելիս «:»-ը ինքն է դրվում
const toTime = (v: string) => {
  const d = v.replace(/\D/g, '').slice(0, 4);
  return d.length > 2 ? `${d.slice(0, 2)}:${d.slice(2)}` : d;
};
// §101. պահելիս՝ կարճը լրացնում ենք. «9» → «09:00», «18» → «18:00», «930» → «09:30»
const fullTime = (t: string) => {
  const d = t.replace(/\D/g, '');
  if (!d) return '';
  const [h, m] = d.length <= 2 ? [d, '00'] : d.length === 3 ? [d.slice(0, 1), d.slice(1)] : [d.slice(0, 2), d.slice(2)];
  return `${h.padStart(2, '0')}:${m}`;
};
const validTime = (t: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

export function LinesExplainer() {
  return (
    <Text style={styles.muted}>
      {t('Գիծը գնորդների խումբ է, որին առաքում եք նույն օրերին։ Գնորդը տեսնում է «Առաքում՝ երկուշաբթի · պատվիրեք մինչև կիրակի 17:00»։ Վերջնաժամից հետո պատվերը գնում է հաջորդ առաքման օրվան։ Գծերը պարտադիր չեն. առանց գծի գնորդին առաքում են հաջորդ օրը։')}
    </Text>
  );
}

type Draft = { days: Weekday[]; driverId: string | null; crew: string[]; cutoff: string; reminder: string };
const draftOf = (l?: Line): Draft => ({ days: l?.deliveryDays ?? [], driverId: l?.driverId ?? null, crew: l?.crew ?? [], cutoff: l?.orderCutoff ?? '', reminder: l?.reminderMinutes ? String(l.reminderMinutes) : 'off' });
const same = (a: Draft, b: Draft) => JSON.stringify(a) === JSON.stringify(b);

/** §219. Գծի օրեր, վարորդ, խումբ, վերջնաժամ, հիշեցում՝ նախ նշում է, հետո մեկ կոճակով պահպանում (նոր գիծ՝ «+ Ավելացնել գիծ», եղածը՝ «💾 Պահպանել») */
function LineForm({ line, firmId, onDone }: { line?: Line; firmId: string; onDone?: () => void }) {
  const { employees, patch: patchData, sync, reload } = useStore();
  const drivers = employees.filter((e) => e.firmId === firmId && e.role === 'driver');
  const saved = draftOf(line);
  const [name, setName] = useState('');
  const [d, setD] = useState<Draft>(saved);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const set = (x: Partial<Draft>) => { setMsg(null); setD({ ...d, ...x }); };
  const cut = fullTime(d.cutoff);
  const badTime = d.cutoff !== '' && !validTime(cut);
  const save = async () => {
    setBusy(true);
    const row = { delivery_days: d.days, driver_id: d.driverId, order_cutoff: cut || null, reminder_minutes: cut && d.reminder !== 'off' ? Number(d.reminder) : null };
    const res = line
      ? await supabase.from('lines').update(row).eq('id', line.id).select('id').single()
      : await supabase.from('lines').insert({ firm_id: firmId, name: name.trim(), ...row }).select('id').single();
    const id = res.data?.id as string | undefined;
    let error = res.error?.message ?? null;
    if (id) {
      const was = line?.crew ?? [];
      for (const e of [...d.crew.filter((x) => !was.includes(x)), ...was.filter((x) => !d.crew.includes(x))]) {
        const r = await supabase.rpc('set_line_crew', { p_line: id, p_employee: e, p_on: d.crew.includes(e) });
        error = error ?? r.error?.message ?? null;
      }
    }
    setBusy(false);
    if (error) { setMsg({ ok: false, text: error }); reload(); return; }
    if (line) patchData(local('lines', (x) => x.id === line.id, { deliveryDays: d.days, driverId: d.driverId, crew: d.crew, orderCutoff: cut || null, reminderMinutes: row.reminder_minutes }));
    setMsg({ ok: true, text: line ? t('✓ Պահպանված է') : t('✓ Գիծը ավելացված է') });
    if (!line) { setName(''); setD(draftOf()); }
    await sync();
    onDone?.();
  };
  return (
    <>
      {line ? null : <Field label={t("➕ Նոր գիծ (օր.՝ Ավան)")} value={name} onChangeText={setName} autoComplete="off" />}
      <Text style={styles.muted}>{t('Առաքման օրեր{a}', { a: d.days.length === 0 ? (d.cutoff ? t(' (ոչ մեկը նշված չէ՝ ամեն օր)') : t('. Օրեր և ժամ չկան՝ գնորդները պատվիրում են երբ ուզեն, առաքման օրը որոշում եք դուք')) : '' })}</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {days.map(({ d: w, label }) => {
          const on = d.days.includes(w);
          return (
            <Pressable key={w} accessibilityRole="button" accessibilityState={{ selected: on }}
              onPress={() => set({ days: on ? d.days.filter((x) => x !== w) : [...d.days, w].sort() })}
              style={{ minWidth: 44, minHeight: 40, borderRadius: 999, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, backgroundColor: on ? colors.dark : colors.card, borderWidth: 1, borderColor: on ? colors.dark : colors.borderStrong }}>
              <Text style={{ color: on ? '#FFFFFF' : colors.text }}>{t(label)}</Text>
            </Pressable>
          );
        })}
      </View>
      {drivers.length ? (
        <>
          <Text style={styles.muted}>{t('Վարորդ')}</Text>
          <Chips options={drivers.map((x) => ({ value: x.id, label: x.name }))} value={d.driverId} onChange={(v) => set({ driverId: v, crew: d.crew.filter((x) => x !== v) })} />
          {drivers.some((x) => x.id !== d.driverId) ? (
            <>
              {/* SPEC §70. առաքման խումբ՝ ընդունված պատվերը ինքն է գնում բոլորին */}
              <Text style={styles.muted}>{t('👥 Խումբ (առաքիչ, բանվոր…)')}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {drivers.filter((x) => x.id !== d.driverId).map((x) => {
                  const on = d.crew.includes(x.id);
                  return (
                    <Pressable key={x.id} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={`👥 ${x.name}`}
                      onPress={() => set({ crew: on ? d.crew.filter((y) => y !== x.id) : [...d.crew, x.id] })}
                      style={{ paddingHorizontal: 12, minHeight: 36, justifyContent: 'center', borderRadius: 18, borderWidth: 1, borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primary : colors.card }}>
                      <Text style={{ color: on ? '#FFFFFF' : colors.text }}>{on ? '✓ ' : ''}{x.name} · {crewTitle(x)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </>
          ) : null}
        </>
      ) : null}
      <Field label={t("Պատվերի վերջնաժամ")} value={d.cutoff} onChangeText={(v) => set({ cutoff: toTime(v) })} keyboardType="number-pad" placeholder={t("օր.՝ 18:00")} />
      {badTime ? (
        <Text style={{ color: colors.warnText }}>{t('Ժամը՝ 00:00-ից 23:59, օր.՝ 18 → 18:00, 1830 → 18:30')}</Text>
      ) : (
        <Text style={styles.muted}>
          {cut ? t('✓ Գնորդները պատվիրում են առաքումից նախորդ օրը՝ մինչև {a}', { a: cut }) : t('Գրեք ժամը, օր.՝ 18 → 18:00, 1830 → 18:30։ Դատարկ՝ գնորդները կարող են պատվիրել ցանկացած ժամի')}
        </Text>
      )}
      {cut && !badTime ? (
        <>
          <Text style={styles.muted}>{t('Հիշեցում գնորդներին, որոնք դեռ չեն պատվիրել')}</Text>
          <Chips options={tOpts(reminders)} value={d.reminder} onChange={(v) => set({ reminder: v })} />
        </>
      ) : null}
      {line ? (
        !same(d, saved) ? <Button label={busy ? '…' : t('💾 Պահպանել')} disabled={busy || badTime} onPress={save} /> : null
      ) : (
        <Button label={busy ? '…' : t('+ Ավելացնել գիծ')} disabled={busy || !name.trim() || badTime} onPress={save} />
      )}
      {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}
    </>
  );
}

/** `shopIds`՝ որ գնորդները կարող է դնել գծի վրա (ղեկավար՝ բոլորը, մենեջեր՝ իրենը) */
export function LinesEditor({ lines, firmId, canCreate, shopIds }: { lines: Line[]; firmId: string; canCreate: boolean; shopIds: string[] }) {
  const { links, shops, setLinkLine, reload, sync, patch: patchData } = useStore();
  const [msg, setMsg] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [shopsOf, setShopsOf] = useState<string | null>(null);
  const rename = async (id: string, name: string) => {
    patchData(local('lines', (x) => x.id === id, { name }));
    const { error } = await supabase.from('lines').update({ name }).eq('id', id);
    setMsg(error?.message ?? null);
    if (error) reload();
    else sync();
  };

  return (
    <View style={{ gap: 10 }}>
      {msg ? <Text style={{ color: colors.warnText }}>{msg}</Text> : null}
      {canCreate ? (
        <Card style={{ gap: 8 }}>
          <LineForm firmId={firmId} />
        </Card>
      ) : null}
      {lines.map((l) => (
        <Card key={l.id} style={{ gap: 8 }}>
          {renaming?.id === l.id ? (
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}>
                <Field label={t("Գծի անունը")} value={renaming.name} onChangeText={(v) => setRenaming({ id: l.id, name: v })} autoComplete="off" />
              </View>
              <Button label={t("Պահել")} disabled={!renaming.name.trim()} onPress={async () => { await rename(l.id, renaming.name.trim()); setRenaming(null); }} />
            </View>
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
              <Text style={[styles.strong, { flex: 1 }]}>{l.name}</Text>
              {canCreate ? (
                <>
                  <Pressable accessibilityRole="button" accessibilityLabel={t("Փոխել անունը")} onPress={() => setRenaming({ id: l.id, name: l.name })} hitSlop={8}>
                    <Text style={{ fontSize: 18 }}>✏️</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={t("Ջնջել գիծը")} hitSlop={8}
                    onPress={() =>
                      confirm(t('Ջնջե՞լ «{a}» գիծը։ Նրա գնորդները կմնան առանց գծի։', { a: l.name }), async () => {
                        patchData((s) => ({ lines: s.lines.filter((x) => x.id !== l.id) }));
                        const { error } = await supabase.from('lines').delete().eq('id', l.id);
                        setMsg(error?.message ?? null);
                        if (error) reload();
                        else sync();
                      })
                    }>
                    <Text style={{ fontSize: 18 }}>🗑</Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          )}
          {/* Գնորդները այս գծի վրա. նշել / հանել */}
          <Pressable accessibilityRole="button" onPress={() => setShopsOf(shopsOf === l.id ? null : l.id)} hitSlop={6}>
            <Text style={{ color: colors.primaryText, fontWeight: '400' }}>
              🏪 {t('Գնորդներ')} ({links.filter((x) => x.lineId === l.id && x.status === 'active').length}) {shopsOf === l.id ? '▴' : '▾'}
            </Text>
          </Pressable>
          {shopsOf === l.id
            ? links
                .filter((x) => x.firmId === firmId && x.status === 'active' && shopIds.includes(x.shopId))
                .map((x) => {
                  const on = x.lineId === l.id;
                  const other = !on && x.lineId ? lines.find((y) => y.id === x.lineId)?.name : null;
                  return (
                    <Pressable key={x.shopId} accessibilityRole="checkbox" accessibilityState={{ checked: on }}
                      onPress={() => setLinkLine(x.shopId, firmId, on ? null : l.id)}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 }}>
                      <Text style={{ fontSize: 18 }}>{on ? '☑' : '☐'}</Text>
                      <Text style={[styles.body, { flex: 1 }]}>{shops.find((sh) => sh.id === x.shopId)?.name}</Text>
                      {other ? <Text style={styles.muted}>{other}</Text> : null}
                    </Pressable>
                  );
                })
            : null}
          <LineForm key={l.id} line={l} firmId={firmId} />
        </Card>
      ))}
    </View>
  );
}
