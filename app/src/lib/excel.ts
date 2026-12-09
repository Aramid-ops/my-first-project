// Excel/CSV աղյուսակ → տողեր՝ ըստ սյուների վերնագրերի (SPEC §78). մաքուր ֆունկցիաներ (թեստվող)
/** fill՝ «լրացնելու» սյուն (քանակ, փաստացի). տողը հաշվվում է միայն եթե այն լրացված է (նմուշում ամբողջ ցանկն է) */
export type Col = { key: string; label: string; alias?: string[]; required?: boolean; num?: boolean; fill?: boolean };
export type XRow = Record<string, string> & { _line: string };

/** CSV տեքստ → տողեր (; կամ , բաժանիչով) */
export function csvRows(text: string): string[][] {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = (lines[0].match(/;/g)?.length ?? 0) > (lines[0].match(/,/g)?.length ?? 0) ? ';' : ',';
  return lines.map((l) => l.split(sep).map((c) => c.trim().replace(/^"|"$/g, '')));
}

export const xnum = (v: string | undefined) => Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
const low = (v: unknown) => String(v ?? '').trim().toLowerCase();

/** Աղյուսակ → տողեր՝ ըստ սյուների վերնագրերի (հայերեն/անգլերեն) + սխալներ */
export function readRows(table: unknown[][], cols: Col[], check?: (r: XRow) => string | null): { rows: XRow[]; errors: string[] } {
  const head = (table[0] ?? []).map(low);
  const idx = Object.fromEntries(cols.map((c) => [c.key, head.findIndex((h) => h === low(c.label) || (c.alias ?? []).includes(h))]));
  const missing = cols.filter((c) => (c.required || c.fill) && idx[c.key] < 0);
  if (missing.length) return { rows: [], errors: [`Առաջին տողում չկա՝ ${missing.map((c) => `«${c.label}»`).join(', ')} (ներբեռնեք նմուշը)`] };
  const rows: XRow[] = [];
  const errors: string[] = [];
  table.slice(1).forEach((r, i) => {
    const row = { _line: String(i + 2) } as XRow;
    for (const c of cols) row[c.key] = idx[c.key] >= 0 ? String(r[idx[c.key]] ?? '').trim() : '';
    if (cols.every((c) => !row[c.key])) return; // դատարկ տող
    if (cols.some((c) => c.fill) && cols.every((c) => !c.fill || !row[c.key])) return; // չլրացված տող
    const miss = cols.find((c) => c.required && !row[c.key]);
    const nan = cols.find((c) => c.num && row[c.key] && !(xnum(row[c.key]) >= 0));
    const bad = miss ? `չկա «${miss.label}»` : nan ? `«${nan.label}»-ը թիվ չէ` : (check?.(row) ?? null);
    if (bad) errors.push(`Տող ${row._line}՝ ${bad}`);
    else rows.push(row);
  });
  return { rows, errors };
}

