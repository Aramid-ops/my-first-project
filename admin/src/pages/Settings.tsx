// ⚙️ Կարգավորումներ. միավորներ, դիրքեր, ✓ վահանի ցանկեր, ակտիվացում/հարկ, ❤ առողջ սնունդ, 🏷 կատեգորիաներ
import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import { call, toast } from '../lib/util';
import { pointLabel } from '../lib/labels';
import { Card } from '../ui';

const roleLabel: Record<string, string> = { shop: '🏪 Խանութ', firm: '🏢 Ֆիրմա', manager: '👔 Մենեջեր', driver: '🚗 Վարորդ', accountant: '🧮 Ազատ հաշվետար', staff: '🏢 Ներքին աշխատող' };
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

function Num({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <div className="row" style={{ marginBottom: 4 }}>
      <span style={{ flex: 1 }}>{label}</span>
      <input className="in r" style={{ width: 90 }} value={String(value ?? 0)} onChange={(e) => onChange(n(e.target.value))} />
    </div>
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

export function Settings() {
  const [s, setS] = useState<S | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('platform_settings').select('key, value');
    setS(Object.fromEntries((data ?? []).map((r) => [r.key, r.value])));
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!s) return <div className="muted">Բեռնվում է…</div>;
  const save = (key: string, value: unknown) => call('admin_set_setting', { p_key: key, p_value: value }, '✓ Պահված է').then(load);
  return (
    <>
      <div className="top"><h2>⚙️ Կարգավորումներ</h2></div>
      <div className="grid g3" style={{ alignItems: 'start' }}>
        <CompanyCard value={s.company} onSave={(v) => save('company', v)} />
        <Card title="⭐ Միավորներ">
          {Object.keys(pointLabel).map((k) => <Num key={k} label={pointLabel[k]} value={s.points?.[k]} onChange={(v) => setS({ ...s, points: { ...s.points, [k]: v } })} />)}
          <button className="btn dark" onClick={() => save('points', s.points)}>Պահել միավորները</button>
        </Card>
        <div className="grid">
          <Card title="Դիրքեր (միավորների շեմ)">
            {(s.levels as number[] ?? []).map((v, i) => <Num key={i} label={`Դիրք ${i + 2}՝ սկսած`} value={v} onChange={(x) => setS({ ...s, levels: s.levels.map((y: number, j: number) => (j === i ? x : y)) })} />)}
            <button className="btn dark" onClick={() => save('levels', [...s.levels].sort((a: number, b: number) => a - b))}>Պահել դիրքերը</button>
          </Card>
          <Card title="🏦 Ակտիվացում և հարկ, ֏">
            <Num label="Ակտիվացում (մեկ անգամ)" value={s.ads?.activation_fee} onChange={(v) => setS({ ...s, ads: { ...s.ads, activation_fee: Math.abs(v) } })} />
            <Num label="Հարկ, % (հանվում է բալանսից)" value={s.ads?.tax_pct} onChange={(v) => setS({ ...s, ads: { ...s.ads, tax_pct: Math.abs(v) } })} />
            <div className="muted small" style={{ marginBottom: 6 }}>Գովազդի գները՝ «📣 Գովազդ» բաժնում։</div>
            <button className="btn dark" onClick={() => save('ads', s.ads)}>Պահել</button>
          </Card>
          <Card title="❤ Առողջ սնունդ">
            <Num label="Թղթի ժամկետ (ամիս)" value={s.heart?.valid_months} onChange={(v) => setS({ ...s, heart: { ...s.heart, valid_months: v } })} />
            <Num label="Հիշեցում՝ ժամկետից առաջ (օր)" value={s.heart?.remind_days} onChange={(v) => setS({ ...s, heart: { ...s.heart, remind_days: v } })} />
            <button className="btn dark" onClick={() => save('heart', s.heart)}>Պահել</button>
          </Card>
          <PhotoCard value={s.photo} onSave={(v) => save('photo', v)} />
          <Card title="🥇 Ոսկե նշան (վստահություն)">
            <Num label="Վստահության ինդեքս՝ սկսած (0–100)" value={s.gold?.index} onChange={(v) => setS({ ...s, gold: { ...s.gold, index: v } })} />
            <Num label="Խանութի պատվերներ 90 օրում (լրիվ միավորի համար)" value={s.gold?.shop_orders} onChange={(v) => setS({ ...s, gold: { ...s.gold, shop_orders: v } })} />
            <Num label="Ֆիրմայի պատվերներ 90 օրում (լրիվ միավորի համար)" value={s.gold?.firm_orders} onChange={(v) => setS({ ...s, gold: { ...s.gold, firm_orders: v } })} />
            <Num label="Վճարումներ (լրիվ միավորի համար)" value={s.gold?.pay_count} onChange={(v) => setS({ ...s, gold: { ...s.gold, pay_count: v } })} />
            <div className="muted small" style={{ marginBottom: 6 }}>Ինդեքսը հաշվվում է ամեն գիշեր. փոփոխությունը կերևա հաջորդ օրը։</div>
            <button className="btn dark" onClick={() => save('gold', { ...s.gold, index: Math.min(100, Math.max(0, s.gold?.index ?? 90)) })}>Պահել</button>
          </Card>
        </div>
        <Card title="✓ Վահանի ցանկեր՝ ըստ դերի">
          {Object.keys(catalog).map((role) => (
            <div key={role} style={{ marginBottom: 10 }}>
              <div className="small" style={{ marginBottom: 4 }}>{roleLabel[role]}</div>
              <div className="row">
                {catalog[role].map((it) => {
                  const on = (s.shield?.[role] ?? []).includes(it);
                  return <button key={it} className={`btn${on ? ' ok' : ''}`} onClick={() => setS({ ...s, shield: { ...s.shield, [role]: on ? s.shield[role].filter((x: string) => x !== it) : [...(s.shield?.[role] ?? []), it] } })}>{on ? '✓ ' : ''}{itemLabel[it]}</button>;
                })}
              </div>
            </div>
          ))}
          <button className="btn dark" onClick={() => save('shield', s.shield)}>Պահել ցանկերը</button>
        </Card>
      </div>
      <div style={{ marginTop: 12 }}><Categories /></div>
    </>
  );
}

// ⚙ Նկարներ. ապրանքի նկարի ֆոնի ստուգումը (հավելվածում՝ վերբեռնելիս)
type Photo = { on: boolean; strict_pct: number; bg: 'any' | 'light' | 'white'; min_px: number; square: boolean; mode: 'reject' | 'warn' };
const photoDefault: Photo = { on: true, strict_pct: 80, bg: 'any', min_px: 600, square: false, mode: 'reject' };
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

function PhotoCard({ value, onSave }: { value?: Partial<Photo>; onSave: (v: Photo) => void }) {
  const [p, setP] = useState<Photo>({ ...photoDefault, ...value });
  const key = JSON.stringify(value ?? null);   // միայն պահված արժեքը փոխվելիս (այլ քարտ պահելիս՝ սևագիրը մնում է)
  useEffect(() => setP({ ...photoDefault, ...JSON.parse(key) }), [key]);
  return (
    <Card title="⚙ Նկարներ · ապրանքի նկարի ֆոնի ստուգում">
      <label className="row small" style={{ marginBottom: 6 }}><input type="checkbox" checked={p.on} onChange={(e) => setP({ ...p, on: e.target.checked })} /> Ստուգումը միացված է</label>
      <Num label="Եզրի միագույն մասը, % (50–100)" value={p.strict_pct} onChange={(v) => setP({ ...p, strict_pct: v })} />
      <div className="row" style={{ marginBottom: 4 }}>
        <span style={{ flex: 1 }}>Ֆոնի գույնը</span>
        <select className="in" value={p.bg} onChange={(e) => setP({ ...p, bg: e.target.value as Photo['bg'] })}>
          <option value="any">Ցանկացած միագույն</option><option value="light">Բաց</option><option value="white">Սպիտակ</option>
        </select>
      </div>
      <Num label="Նվազագույն կողմը, պիքսել (0–4000)" value={p.min_px} onChange={(v) => setP({ ...p, min_px: v })} />
      <label className="row small" style={{ marginBottom: 4 }}><input type="checkbox" checked={p.square} onChange={(e) => setP({ ...p, square: e.target.checked })} /> Կտրել քառակուսի</label>
      <div className="row" style={{ marginBottom: 8 }}>
        <span style={{ flex: 1 }}>Եթե չի համապատասխանում</span>
        <select className="in" value={p.mode} onChange={(e) => setP({ ...p, mode: e.target.value as Photo['mode'] })}>
          <option value="reject">Չընդունել</option><option value="warn">Միայն զգուշացնել</option>
        </select>
      </div>
      <button className="btn dark" onClick={() => onSave({ ...p, strict_pct: clamp(p.strict_pct, 50, 100), min_px: clamp(p.min_px, 0, 4000) })}>Պահել</button>
    </Card>
  );
}

// 🏦 «Մատակարար»-ի ռեկվիզիտները. ֆիրմաները տեսնում են ակտիվացման և գովազդի լիցքավորման էջերում
type Company = { name: string; tax_id: string; bank: string; account: string; phone: string; email: string };
const companyFields: [keyof Company, string, string][] = [
  ['name', 'Ստացող', '«Մատակարար» ՍՊԸ'], ['tax_id', 'ՀՎՀՀ', '0xxxxxxx'], ['bank', 'Բանկ', 'օր.՝ Ամերիաբանկ'],
  ['account', 'Հաշվեհամար', '1570000000000000'], ['phone', 'Հեռախոս', '+374 …'], ['email', 'Էլ. փոստ', '…@…'],
];

function CompanyCard({ value, onSave }: { value?: Partial<Company>; onSave: (v: Company) => void }) {
  const empty: Company = { name: '', tax_id: '', bank: '', account: '', phone: '', email: '' };
  const [c, setC] = useState<Company>({ ...empty, ...value });
  const key = JSON.stringify(value ?? null);
  useEffect(() => setC({ ...empty, ...JSON.parse(key) }), [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Card title="🏦 Մեր ռեկվիզիտներ · ակտիվացման և գովազդի վճարման համար">
      {companyFields.map(([k, l, ph]) => (
        <div key={k} className="row" style={{ marginBottom: 4 }}>
          <span style={{ width: 110 }}>{l}</span>
          <input className="in" style={{ flex: 1 }} placeholder={ph} value={c[k]} onChange={(e) => setC({ ...c, [k]: e.target.value })} />
        </div>
      ))}
      <div className="muted small" style={{ margin: '4px 0 6px' }}>Մինչ բանկն ու հաշվեհամարը լրացված չեն, ֆիրմաները տեսնում են «շուտով կավելացվեն»։</div>
      <button className="btn dark" disabled={!c.name.trim()} onClick={() => onSave(Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v.trim()])) as Company)}>Պահել</button>
    </Card>
  );
}
