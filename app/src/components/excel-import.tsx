// 📊 Excel նմուշ → լրացնել → բեռնել → նախադիտում (սխալները՝ կարմիր) → ✓ Հաստատել (SPEC §78)
// Մեկ բաղադրիչ բոլոր տեղերի համար. մուտք, գույքագրում, պատվեր, ներքին պատվեր, աշխատողներ, գնորդներ
import { t } from '@/lib/i18n';
import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import readXlsxFile from 'read-excel-file/universal';

import { AppIcon } from '@/components/app-icon';
import { csvRows, readRows, type Col, type XRow } from '@/lib/excel';
import { exportCsv } from '@/lib/export';
import { colors, radius } from '@/lib/theme';
import { Button, styles } from '@/lib/ui';

type Cell = string | number | null | undefined;

/** Ընտրել .xlsx/.csv ֆայլ → աղյուսակ (առաջին թերթը). null՝ չընտրեց */
export async function pickTable(): Promise<unknown[][] | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/csv', 'text/comma-separated-values', 'text/plain', 'application/vnd.ms-excel'],
  });
  const f = res.canceled ? null : res.assets?.[0];
  if (!f) return null;
  const buf = await (await fetch(f.uri)).arrayBuffer();
  const isXlsx = /\.xlsx$/i.test(f.name) || new Uint8Array(buf.slice(0, 2)).join() === '80,75'; // «PK» = zip
  return isXlsx ? ((await readXlsxFile(buf))[0]?.data ?? []) : csvRows(new TextDecoder().decode(buf));
}

/** «⬇️ Excel նմուշ» + «📊 Բեռնել Excel-ից» → նախադիտում → հաստատում */
export function ExcelImport({ name, cols, template, check, onImport, onRow, onDone, hint }: {
  name: string;
  cols: Col[];
  /** նմուշի տողերը՝ օրինակ կամ արդեն լրացված ցանկ (օր.՝ ապրանքները՝ դատարկ քանակով) */
  template: Cell[][];
  check?: (r: XRow) => string | null;
  /** բոլորը միանգամից (օր.՝ ձևի մեջ լցնել). վերադարձնում է սխալը կամ null */
  onImport?: (rows: XRow[]) => Promise<string | null>;
  /** տող առ տող պահել բազայում. սխալի դեպքում պահվածները հանվում են ցանկից, կրկնելիս՝ միայն մնացածը */
  onRow?: (r: XRow) => Promise<string | null>;
  /** onRow-ից հետո (նաև սխալի դեպքում)՝ պահված տողերով */
  onDone?: (saved: XRow[]) => Promise<void> | void;
  hint?: string;
}) {
  const [prev, setPrev] = useState<{ rows: XRow[]; errors: string[] } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    setMsg(null);
    try {
      const t = await pickTable();
      if (t) setPrev(readRows(t, cols, check));
    } catch {
      setMsg({ ok: false, text: t('Ֆայլը չհաջողվեց կարդալ։ Պահեք .xlsx կամ .csv ձևաչափով (ներբեռնեք նմուշը)') });
    }
  };
  const confirm = async () => {
    if (!prev) return;
    setBusy(true);
    const saved: XRow[] = [];
    let err: string | null = null;
    try {
      if (onImport) err = await onImport(prev.rows);
      else if (onRow) {
        for (const r of prev.rows) {
          const e = await onRow(r);
          if (e) { err = t('Տող {n}՝ {e}', { n: r._line, e }); break; }
          saved.push(r);
        }
      }
    } catch (e) {
      err = e instanceof Error ? e.message : t('Չհաջողվեց');
    } finally {
      if (onRow) await onDone?.(saved);
      setBusy(false);
    }
    if (err) {
      setPrev({ ...prev, rows: prev.rows.filter((r) => !saved.includes(r)) });
      setMsg({ ok: false, text: saved.length ? t('Պահված է՝ {n}։ {e}. ուղղեք և կրկին հաստատեք (մնացածը)', { n: saved.length, e: err ?? '' }) : err });
    } else {
      setMsg({ ok: true, text: t('✓ Բեռնված է՝ {n} տող', { n: prev.rows.length }) });
      setPrev(null);
    }
  };
  const link = (emoji: string, label: string, onPress: () => void) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
      <AppIcon emoji={emoji} size={18} />
      <Text style={{ color: colors.primaryText, fontWeight: '400' }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
        {link('⬇️', t('Excel նմուշ'), () => exportCsv(`${name}-նմուշ`, [cols.map((c) => c.label), ...template]))}
        {link('📊', t('Բեռնել Excel-ից'), load)}
      </View>
      {hint && !prev ? <Text style={[styles.muted, { fontSize: 12 }]}>{hint}</Text> : null}
      {msg ? <Text style={{ color: msg.ok ? colors.primaryText : colors.warnText }}>{msg.text}</Text> : null}
      {prev ? (
        <View style={{ gap: 6, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10 }}>
          <Text style={styles.strong}>{t('Պատրաստ է՝ {n} տող', { n: prev.rows.length })}{prev.errors.length ? t(' · սխալ՝ {n}', { n: prev.errors.length }) : ''}</Text>
          {prev.rows.slice(0, 5).map((r) => (
            <Text key={r._line} style={styles.muted} numberOfLines={1}>{cols.map((c) => r[c.key]).filter(Boolean).join(' · ')}</Text>
          ))}
          {prev.rows.length > 5 ? <Text style={styles.muted}>{t('… և ևս {n}', { n: prev.rows.length - 5 })}</Text> : null}
          {prev.errors.slice(0, 10).map((e) => <Text key={e} style={{ color: colors.warnText, fontSize: 13 }}>{e}</Text>)}
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button kind="outline" label={t("Չեղարկել")} onPress={() => setPrev(null)} style={{ flex: 1 }} />
            <Button label={busy ? '…' : t('✓ Հաստատել')} disabled={busy || !prev.rows.length} onPress={confirm} style={{ flex: 1 }} />
          </View>
        </View>
      ) : null}
    </View>
  );
}
