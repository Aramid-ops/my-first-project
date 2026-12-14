// ⚙️ Կարգավորումներ՝ խմբերով (ներդիրներ). ամեն խումբ՝ մեկ «Պահել», ամեն դաշտ՝ կարճ բացատրությամբ
import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import { call, toast } from '../lib/util';
import { pointLabel } from '../lib/labels';
import { Card, go } from '../ui';

const roleLabel: Record<string, string> = { shop: '🏪 Սպառող', firm: '🏢 Ֆիրմա', manager: '👔 Մենեջեր', driver: '🚗 Վարորդ', accountant: '🧮 Ազատ հաշվետար', staff: '🏢 Ներքին աշխատող' };
const catalog: Record<string, string[]> = {
  shop: ['phone', 'logo', 'gps', 'tax_id', 'legal_name'], firm: ['phone', 'logo', 'tax_id', 'legal_name', 'address', 'activated'],
  manager: ['phone', 'verified_firm'], driver: ['phone', 'license', 'vehicle'], accountant: ['phone'], staff: ['phone'],
};
const itemLabel: Record<string, string> = {
  phone: '📞 Հեռախոս', logo: '🖼 Նկար / լոգո', gps: '📍 Հասցե քարտեզի վրա', tax_id: '🧾 ՀՎՀՀ', legal_name: '🏛 Իրավաբանական անուն', address: '🏢 Հասցե',
  activated: '🏦 Բանկային ակտիվացում', verified_firm: '✓ Ստուգված ֆիրմայում', license: '🪪 Վարորդական իրավունք', vehicle: '🚚 Համարանիշ',
};
type S = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const n = (v: string) => Number(v.replace(/[^\d-]/g, '')) || 0;

/** Դաշտ. անուն + բացատրություն ձախում, արժեքը՝ աջում */
function Field({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <div><div>{label}</div>{help ? <div className="muted small">{help}</div> : null}</div>
      <div className="fv">{children}</div>
    </div>
  );
}

function Num({ label, help, value, onChange, unit }: { label: string; help?: string; value: number | undefined; onChange: (v: number) => void; unit?: string }) {
  return (
    <Field label={label} help={help}>
      <input className="in r" style={{ width: 100 }} inputMode="numeric" value={String(value ?? 0)} onChange={(e) => onChange(n(e.target.value))} />
      {unit ? <span className="muted small" style={{ width: 44 }}>{unit}</span> : <span style={{ width: 44 }} />}
    </Field>
  );
}

function Check({ label, help, value, onChange }: { label: string; help?: string; value: boolean; onChange: (v: boolean) => void }) {
  return <Field label={label} help={help}><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} /></Field>;
}

/** Խմբի քարտ՝ վերնագիր, դաշտեր, ներքևում մեկ «Պահել» */
function Group({ title, note, onSave, disabled, children }: { title: string; note?: string; onSave?: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Card title={title}>
      {children}
      {note ? <div className="muted small" style={{ marginTop: 8 }}>{note}</div> : null}
      {onSave ? <div className="save"><button className="btn dark" disabled={disabled} onClick={onSave}>Պահել</button></div> : null}
    </Card>
  );
}

type Cat = { name: string; products: number; keywords: string[] };
type Loose = { id: string; name: string; firm_name: string };
function Categories() {
  const [cats, setCats] = useState<Cat[]>([]);
  const [loose, setLoose] = useState<Loose[]>([]);
  const [add, setAdd] = useState('');
  const [edit, setEdit] = useState<{ name: string; newName: string; keywords: string } | null>(null);
  const [place, setPlace] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const [c, l] = await Promise.all([supabase.rpc('category_stats'), supabase.rpc('uncategorized_products')]);
    setCats((c.data ?? []) as Cat[]); setLoose((l.data ?? []) as Loose[]);
  }, []);
  useEffect(() => { load(); }, [load]);
  const fail = (e: { message: string; code?: string } | null, ok: string) => { if (e) toast(e.code === '23505' ? 'Այդ կատեգորիան արդեն կա' : e.message, true); else { toast(ok); load(); } return !e; };
  const save = async () => {
    if (!edit) return;
    const name = edit.newName.trim().replace(/\s+/g, ' ');
    if (name !== edit.name && !(await call('rename_category', { p_old: edit.name, p_new: name }))) return;
    // բանալի բառեր. փոխարինում ենք ամբողջությամբ
    const words = [...new Set(edit.keywords.split(/[,\n]/).map((w) => w.trim().toLowerCase()).filter((w) => w.length >= 2))];
    await supabase.from('category_keywords').delete().eq('category', name);
    const { error } = words.length ? await supabase.from('category_keywords').insert(words.map((keyword) => ({ category: name, keyword }))) : { error: null };
    if (fail(error, '✓ Պահված է')) setEdit(null);
  };
  return (
    <Card title="🏷 Կատեգորիաներ · ֆիրմաները ընտրում են միայն այս ցանկից">
      <div className="muted small" style={{ marginBottom: 10 }}>Բանալի բառերով նոր ապրանքը ինքն է ընկնում ճիշտ կատեգորիա։ Անունը փոխելիս եղած կատեգորիայի անունով՝ երկուսը կմիավորվեն։</div>
      <div className="row" style={{ marginBottom: 10 }}>
        <input className="in" style={{ flex: 1 }} placeholder="Նոր կատեգորիա, օր.՝ Կենդանիների կեր" value={add} onChange={(e) => setAdd(e.target.value)} />
        <button className="btn ok" disabled={add.trim().length < 2} onClick={async () => { const { error } = await supabase.from('categories').insert({ name: add.trim().replace(/\s+/g, ' ') }); if (fail(error, '✓ Ավելացված է')) setAdd(''); }}>+ Ավելացնել</button>
      </div>
      <table><tbody>
        {cats.map((c) => edit?.name === c.name ? (
          <tr key={c.name}><td colSpan={3}>
            <div className="grid">
              <input className="in" value={edit.newName} onChange={(e) => setEdit({ ...edit, newName: e.target.value })} title="Եղած կատեգորիայի անունով՝ կմիավորվեն" />
              <input className="in" placeholder="Բանալի բառեր (ստորակետով)" value={edit.keywords} onChange={(e) => setEdit({ ...edit, keywords: e.target.value })} />
              <div className="row"><button className="btn ok" disabled={edit.newName.trim().length < 2} onClick={save}>Պահել</button><button className="btn" onClick={() => setEdit(null)}>Չեղարկել</button></div>
            </div>
          </td></tr>
        ) : (
          <tr key={c.name}>
            <td><b>{c.name}</b><div className="small muted">{c.keywords.join(', ')}</div></td>
            <td className="r small">{c.products} ապրանք</td>
            <td className="r">
              <button className="btn" onClick={() => setEdit({ name: c.name, newName: c.name, keywords: c.keywords.join(', ') })}>✏️</button>{' '}
              {c.name === 'Այլ' ? null : <button className="btn warn" onClick={() => confirm(`Ջնջե՞լ «${c.name}»-ը։ Ապրանքները կտեղափոխվեն «Այլ»`) && call('delete_category', { p_name: c.name }, '✓ Ջնջված է').then((r) => r && load())}>🗑</button>}
            </td>
          </tr>
        ))}
      </tbody></table>
      {loose.length ? <h3 style={{ marginTop: 14 }}>«Այլ»-ում ընկած ապրանքներ · {loose.length}</h3> : null}
      {loose.map((p) => (
        <div key={p.id} className="row" style={{ marginBottom: 6 }}>
          <span style={{ flex: 1 }}>{p.name} <span className="muted small">{p.firm_name}</span></span>
          <select className="in" value={place[p.id] ?? ''} onChange={(e) => setPlace({ ...place, [p.id]: e.target.value })}>
            <option value="">— ընտրել —</option>
            {cats.filter((c) => c.name !== 'Այլ').map((c) => <option key={c.name}>{c.name}</option>)}
          </select>
          <button className="btn" disabled={!place[p.id]} onClick={() => call('admin_set_product_category', { p_product: p.id, p_category: place[p.id] }, `✓ «${p.name}» → ${place[p.id]}`).then((r) => r && load())}>Տեղավորել</button>
        </div>
      ))}
    </Card>
  );
}

const tabs = [
  ['prices', '💰 Գներ'],
  ['hours', '🕒 Գների ժամեր'],
  ['points', '⭐ Միավորներ'],
  ['stars', '🏅 Աստղեր և ոսկե'],
  ['shield', '✓ Վահան'],
  ['photo', '📷 Նկարներ'],
  ['heart', '❤ Առողջ սնունդ'],
  ['company', '🏦 Ռեկվիզիտներ'],
  ['categories', '🏷 Կատեգորիաներ'],
] as const;

export function Settings({ tab = 'prices' }: { tab?: string }) {
  const [s, setS] = useState<S | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('platform_settings').select('key, value');
    setS(Object.fromEntries((data ?? []).map((r) => [r.key, r.value])));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!s) return <div className="muted">Բեռնվում է…</div>;
  const save = (key: string, value: unknown) => call('admin_set_setting', { p_key: key, p_value: value }, '✓ Պահված է').then(load);
  const set = (key: string, k: string, v: unknown) => setS({ ...s, [key]: { ...s[key], [k]: v } });
  let body;
  switch (tab) {
    case 'points': body = (
      <div className="grid g2">
        <Group title="⭐ Միավորներ ըստ գործողության" note="Բացասական թիվը՝ հանում է։ Ազդում է միայն նոր գործողությունների վրա։" onSave={() => save('points', s.points)}>
          {Object.keys(pointLabel).map((k) => <Num key={k} label={pointLabel[k]} value={s.points?.[k]} onChange={(v) => set('points', k, v)} />)}
        </Group>
        <Group title="📶 Դիրքեր" note="Դիրք 1-ը՝ մինչև առաջին շեմը։ Պահելիս շեմերը դասավորվում են աճման կարգով։" onSave={() => save('levels', [...s.levels].sort((a: number, b: number) => a - b))}>
          {(s.levels as number[] ?? []).map((v, i) => <Num key={i} label={`Դիրք ${i + 2}`} help="միավորներ՝ սկսած" value={v} onChange={(x) => setS({ ...s, levels: s.levels.map((y: number, j: number) => (j === i ? x : y)) })} />)}
        </Group>
      </div>); break;
    case 'stars': body = (
      <div className="grid g2">
        <Group title="⭐ Աստղեր" note="Առաջադրումները և քվեարկությունը՝ «⭐ Աստղեր» բաժնում։" disabled={(s.stars?.min_votes ?? 0) < 1} onSave={() => save('stars', s.stars)}>
          <Num label="Առաջադրման գինը" help="Ֆիրման վճարում է գովազդային միավորով" unit="միավ." value={s.stars?.nominate_price} onChange={(v) => set('stars', 'nominate_price', v)} />
          <Num label="Նվազագույն ձայներ" help="Այսքան և ավելի ձայնի դեպքում՝ ⭐ ամսվա վերջում" value={s.stars?.min_votes} onChange={(v) => set('stars', 'min_votes', v)} />
        </Group>
        <Group title="🥇 Ոսկե նշան" note="Վստահության ինդեքսը հաշվվում է ամեն գիշեր. փոփոխությունը կերևա հաջորդ օրը։ 90 օրում պատվեր չունեցողի ինդեքսը չկա (—)։"
          onSave={() => save('gold', { ...s.gold, index: Math.min(100, Math.max(0, s.gold?.index ?? 90)) })}>
          <Num label="Վստահության ինդեքս" help="Ոսկե նշանը՝ սկսած այս թվից (0–100)" value={s.gold?.index} onChange={(v) => set('gold', 'index', v)} />
          <Num label="Սպառողի պատվերներ" help="90 օրում՝ լրիվ միավորի համար" value={s.gold?.shop_orders} onChange={(v) => set('gold', 'shop_orders', v)} />
          <Num label="Ֆիրմայի պատվերներ" help="90 օրում՝ լրիվ միավորի համար" value={s.gold?.firm_orders} onChange={(v) => set('gold', 'firm_orders', v)} />
          <Num label="Վճարումներ" help="Լրիվ միավորի համար" value={s.gold?.pay_count} onChange={(v) => set('gold', 'pay_count', v)} />
          <Num label="Մենեջերի պատվերներ" help="90 օրում՝ լրիվ միավորի համար (լռելյայն 20)" value={s.gold?.manager_orders ?? 20} onChange={(v) => set('gold', 'manager_orders', v)} />
        </Group>
      </div>); break;
    case 'shield': body = (
      <Group title="✓ Վահանի ցանկեր՝ ըստ դերի" note="Ով լրացնում է իր դերի բոլոր նշված կետերը, ստանում է ✓ վահան։" onSave={() => save('shield', s.shield)}>
        {Object.keys(catalog).map((role) => (
          <div key={role} className="field col">
            <div>{roleLabel[role]}</div>
            <div className="row">
              {catalog[role].map((it) => {
                const on = (s.shield?.[role] ?? []).includes(it);
                return <button key={it} className={`btn${on ? ' ok' : ''}`} onClick={() => setS({ ...s, shield: { ...s.shield, [role]: on ? s.shield[role].filter((x: string) => x !== it) : [...(s.shield?.[role] ?? []), it] } })}>{on ? '✓ ' : ''}{itemLabel[it]}</button>;
              })}
            </div>
          </div>
        ))}
      </Group>); break;
    case 'photo': body = <PhotoCard value={s.photo} onSave={(v) => save('photo', v)} />; break;
    case 'heart': body = (
      <Group title="❤ Առողջ սնունդ" onSave={() => save('heart', s.heart)}>
        <Num label="Թղթի ժամկետը" help="Որակի թուղթը վավեր է այսքան ամիս" unit="ամիս" value={s.heart?.valid_months} onChange={(v) => set('heart', 'valid_months', v)} />
        <Num label="Հիշեցում" help="Ֆիրման ծանուցում է ստանում ժամկետից այսքան առաջ" unit="օր" value={s.heart?.remind_days} onChange={(v) => set('heart', 'remind_days', v)} />
      </Group>); break;
    case 'hours': {
      // §148. երեք ժամն էլ պարտադիր են (դատարկը՝ չի պահվում)
      const h = (s.prices ?? {}) as Record<'open' | 'close' | 'apply', number | null | undefined>;
      const ok = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 23;
      const empty = !ok(h.open) || !ok(h.close) || !ok(h.apply);
      const bad = empty || !(h.open! < h.close! && h.close! <= h.apply!);
      const hour = (k: 'open' | 'close' | 'apply', label: string, help: string) => (
        <Field label={`${label} *`} help={help}>
          <input className="in r" style={{ width: 100 }} inputMode="numeric" placeholder="0–23" value={h[k] ?? ''}
            onChange={(e) => { const t = e.target.value.replace(/\D/g, ''); set('prices', k, t === '' ? null : Math.min(23, Number(t))); }} />
          <span className="muted small" style={{ width: 44 }}>ժ</span>
        </Field>
      );
      body = (
        <Group title="🕒 Գների ժամեր · Երևանի ժամով" disabled={bad} onSave={() => save('prices', { open: h.open, close: h.close, apply: h.apply })}
          note={empty ? '⚠️ Երեք ժամն էլ պարտադիր են (0–23)' : bad ? '⚠️ Պետք է՝ սկիզբ < ավարտ ≤ ուժի մեջ' : `Մատակարարները գները փոխում են ${h.open}:00–${h.close}:00, նոր գները գործում են ${h.apply}:00-ից, և սպառողները ստանում են ծանուցում։`}>
          {hour('open', 'Սկիզբ', 'Այս ժամից մատակարարները կարող են փոխել գները')}
          {hour('close', 'Ավարտ', 'Այս ժամից հետո գները փոխել չի կարելի')}
          {hour('apply', 'Ուժի մեջ', 'Նոր գները գործում են, սպառողներին՝ ծանուցում')}
        </Group>);
      break;
    }
    case 'company': body = <CompanyCard value={s.company} onSave={(v) => save('company', v)} />; break;
    case 'categories': body = <Categories />; break;
    default: body = (
      <Group title="💰 Գներ և վճարներ" note="Արդեն միացված գովազդը շարունակում է իր գնով։ Ամեն փոփոխություն՝ 📒 մատյանում։" disabled={!s.ads?.view_price || !s.ads?.push_price}
        onSave={() => save('ads', s.ads)}>
        <Num label="Ակտիվացում" help="Նոր ֆիրման վճարում է մեկ անգամ" unit="֏" value={s.ads?.activation_fee} onChange={(v) => set('ads', 'activation_fee', Math.abs(v))} />
        <Num label="👁 1 դիտում" help="Գովազդի մեկ ցուցադրման գինը" unit="միավ." value={s.ads?.view_price} onChange={(v) => set('ads', 'view_price', Math.abs(v))} />
        <Num label="🔔 1 ծանուցում" help="Մեկ սպառողին ուղարկված ծանուցման գինը" unit="միավ." value={s.ads?.push_price} onChange={(v) => set('ads', 'push_price', Math.abs(v))} />
        <Num label="Հարկ" help="Լիցքավորումից հանվում է. 0-ի դեպքում 1 ֏ = 1 միավոր" unit="%" value={s.ads?.tax_pct} onChange={(v) => set('ads', 'tax_pct', Math.abs(v))} />
      </Group>);
  }
  return (
    <>
      <div className="top"><h2>⚙️ Կարգավորումներ</h2></div>
      <div className="row" style={{ marginBottom: 12 }}>
        {tabs.map(([k, l]) => <button key={k} className={`btn${(tab ?? 'prices') === k ? ' dark' : ''}`} onClick={() => go(`/settings/${k}`)}>{l}</button>)}
      </div>
      <div className="settings">{body}</div>
    </>
  );
}

// 📷 Նկարներ. ապրանքի նկարի ֆոնի ստուգումը (հավելվածում՝ վերբեռնելիս)
type Photo = { on: boolean; strict_pct: number; bg: 'any' | 'light' | 'white'; min_px: number; square: boolean; mode: 'reject' | 'warn' };
const photoDefault: Photo = { on: true, strict_pct: 80, bg: 'any', min_px: 600, square: false, mode: 'reject' };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function PhotoCard({ value, onSave }: { value?: Partial<Photo>; onSave: (v: Photo) => void }) {
  const [p, setP] = useState<Photo>({ ...photoDefault, ...value });
  const key = JSON.stringify(value ?? null);   // միայն պահված արժեքը փոխվելիս
  useEffect(() => setP({ ...photoDefault, ...JSON.parse(key) }), [key]);
  return (
    <Group title="📷 Ապրանքի նկարի ստուգում" note="Ստուգվում է, երբ ֆիրման ապրանքի նկար է վերբեռնում։"
      onSave={() => onSave({ ...p, strict_pct: clamp(p.strict_pct, 50, 100), min_px: clamp(p.min_px, 0, 4000) })}>
      <Check label="Ստուգումը միացված է" value={p.on} onChange={(v) => setP({ ...p, on: v })} />
      <Num label="Միագույն եզր" help="Նկարի եզրի քանի տոկոսը պիտի լինի միագույն (50–100)" unit="%" value={p.strict_pct} onChange={(v) => setP({ ...p, strict_pct: v })} />
      <Field label="Ֆոնի գույնը" help="Ինչ ֆոն է ընդունելի">
        <select className="in" value={p.bg} onChange={(e) => setP({ ...p, bg: e.target.value as Photo['bg'] })}>
          <option value="any">Ցանկացած միագույն</option><option value="light">Բաց</option><option value="white">Սպիտակ</option>
        </select>
      </Field>
      <Num label="Նվազագույն չափը" help="Նկարի փոքր կողմը (0–4000)" unit="px" value={p.min_px} onChange={(v) => setP({ ...p, min_px: v })} />
      <Check label="Կտրել քառակուսի" help="Նկարը ավտոմատ կտրվում է քառակուսի" value={p.square} onChange={(v) => setP({ ...p, square: v })} />
      <Field label="Եթե չի համապատասխանում" help="Չընդունել նկարը, թե միայն զգուշացնել">
        <select className="in" value={p.mode} onChange={(e) => setP({ ...p, mode: e.target.value as Photo['mode'] })}>
          <option value="reject">Չընդունել</option><option value="warn">Միայն զգուշացնել</option>
        </select>
      </Field>
    </Group>
  );
}

// 🏦 «Մատակարար»-ի ռեկվիզիտները. ֆիրմաները տեսնում են ակտիվացման և գովազդի լիցքավորման էջերում
type Company = { name: string; tax_id: string; bank: string; account: string; phone: string; email: string };
const companyFields: [keyof Company, string, string, string][] = [
  ['name', 'Ստացող', 'Ընկերության անունը', '«Մատակարար» ՍՊԸ'], ['tax_id', 'ՀՎՀՀ', '', '0xxxxxxx'], ['bank', 'Բանկ', '', 'օր.՝ Ամերիաբանկ'],
  ['account', 'Հաշվեհամար', 'Ֆիրմաները փոխանցում են այստեղ', '1570000000000000'], ['phone', 'Հեռախոս', 'Հարցերի համար', '+374 …'], ['email', 'Էլ. փոստ', 'Հարցերի համար', '…@…'],
];

function CompanyCard({ value, onSave }: { value?: Partial<Company>; onSave: (v: Company) => void }) {
  const empty: Company = { name: '', tax_id: '', bank: '', account: '', phone: '', email: '' };
  const [c, setC] = useState<Company>({ ...empty, ...value });
  const key = JSON.stringify(value ?? null);
  useEffect(() => setC({ ...empty, ...JSON.parse(key) }), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Group title="🏦 Մեր ռեկվիզիտներ" note="Ֆիրմաները տեսնում են ակտիվացման և գովազդի լիցքավորման էջերում։ Մինչ բանկն ու հաշվեհամարը լրացված չեն՝ «շուտով կավելացվեն»։"
      disabled={!c.name.trim()} onSave={() => onSave(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.trim()])) as Company)}>
      {companyFields.map(([k, l, h, ph]) => (
        <Field key={k} label={l} help={h || undefined}>
          <input className="in" style={{ width: 260 }} placeholder={ph} value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
        </Field>
      ))}
    </Group>
  );
}
