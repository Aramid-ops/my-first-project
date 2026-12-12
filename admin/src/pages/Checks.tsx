// ✅ Ստուգումներ. վարորդներ (KYC նկարներ), ֆիրմայի «վերցնել» հայտեր, նոր ֆիրմայի բանկային ակտիվացում
import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import { call, date } from '../lib/util';
import { Card, Empty } from '../ui';

type Ver = { user_id: string; name: string; phone: string | null; license_categories: string[]; front: string; back: string; selfie: string; document_type: string; urls?: string[] };
type Claim = { id: string; firm_name: string; data: Record<string, string>; email: string; code: string; paid_at: string | null };
type Activation = { firm_id: string; firm_name: string; tax_id: string; code: string; paid_at: string | null; email: string };

const Kv = ({ k, v }: { k: string; v?: string | null }) => (v ? <div className="small"><span className="muted">{k}՝</span> <b style={{ userSelect: 'all' }}>{v}</b></div> : null);

export function Checks({ onChange }: { onChange: () => void }) {
  const [vers, setVers] = useState<Ver[] | null>(null);
  const [claims, setClaims] = useState<Claim[]>([]);
  const [acts, setActs] = useState<Activation[]>([]);
  const [note, setNote] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    const [v, c, a] = await Promise.all([supabase.rpc('pending_verifications'), supabase.rpc('pending_claims'), supabase.rpc('pending_firm_activations')]);
    setClaims((c.data ?? []) as Claim[]); setActs((a.data ?? []) as Activation[]);
    setVers(await Promise.all(((v.data ?? []) as Ver[]).map(async (x) => {
      const { data } = await supabase.storage.from('kyc').createSignedUrls([x.front, x.back, x.selfie], 600);
      return { ...x, urls: (data ?? []).map((d) => d.signedUrl ?? '').filter(Boolean) };
    })));
  }, []);
  useEffect(() => { load(); }, [load]);
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => { if (await call(fn, args, ok)) { load(); onChange(); } };
  if (!vers) return <div className="muted">Բեռնվում է…</div>;
  return (
    <>
      <div className="top"><h2>✅ Ստուգումներ</h2></div>
      <div className="grid g2">
        <Card title={`🚚 Վարորդներ · ${vers.length}`}>
          {vers.map((v) => (
            <div key={v.user_id} className="grid" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10, marginBottom: 10 }}>
              <b>{v.name}</b>
              <Kv k="Հեռախոս" v={v.phone} />
              <div className="small muted">Կարգեր՝ {v.license_categories.join(', ')} · {v.document_type === 'id_card' ? 'ID քարտ' : 'անձնագիր'}</div>
              <div className="row">{(v.urls ?? []).map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer"><img className="doc" src={u} alt={['Իրավունք առջև', 'Իրավունք հետև', 'Սելֆի'][i]} /></a>)}</div>
              <input className="in" placeholder="Մերժման պատճառ (եթե մերժում եք)" value={note[v.user_id] ?? ''} onChange={(e) => setNote({ ...note, [v.user_id]: e.target.value })} />
              <div className="row">
                <button className="btn ok" onClick={() => run('decide_driver_verification', { p_user: v.user_id, p_approve: true }, '✓ Հաստատված է')}>Հաստատել ✓</button>
                <button className="btn warn" onClick={() => run('decide_driver_verification', { p_user: v.user_id, p_approve: false, p_note: note[v.user_id] || null }, 'Մերժված է')}>Մերժել</button>
              </div>
            </div>
          ))}
          {!vers.length ? <Empty>Ստուգման սպասող վարորդ չկա</Empty> : null}
        </Card>
        <div className="grid" style={{ alignContent: 'start' }}>
          <Card title={`🏦 Նոր ֆիրմաներ · ակտիվացում · ${acts.length}`}>
            {acts.map((a) => (
              <div key={a.firm_id} className="grid" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 8, marginBottom: 8 }}>
                <b>{a.firm_name}</b><span className="small muted">{a.paid_at ? `նշել է «Վճարել եմ» · ${date(a.paid_at)}` : 'դեռ չի վճարել'}</span>
                <Kv k="Կոդ" v={a.code} /><Kv k="ՀՎՀՀ" v={a.tax_id} /><Kv k="Էլ. փոստ" v={a.email} />
                <div className="row">
                  <button className="btn ok" onClick={() => run('decide_firm_activation', { p_firm: a.firm_id, p_approve: true }, '✓ Ակտիվացված է')}>Ստացվել է ✓</button>
                  <button className="btn warn" onClick={() => run('decide_firm_activation', { p_firm: a.firm_id, p_approve: false }, 'Մերժված է')}>Փոխանցում չկա</button>
                </div>
              </div>
            ))}
            {!acts.length ? <Empty>Հայտ չկա</Empty> : null}
          </Card>
          <Card title={`🏭 Ֆիրմայի «վերցնել» հայտեր · ${claims.length}`}>
            {claims.map((c) => (
              <div key={c.id} className="grid" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 8, marginBottom: 8 }}>
                <b>{c.firm_name}</b><span className="small muted">{c.paid_at ? 'նշել է «Վճարել եմ»' : 'դեռ չի վճարել'}{c.data.via === 'director_code' ? ' · 👑 տնօրենի կոդով' : ''}</span>
                <Kv k="Կոդ (նպատակ)" v={c.code} /><Kv k="Անվանում" v={c.data.legal_name} /><Kv k="ՀՎՀՀ" v={c.data.tax_id} /><Kv k="Հասցե" v={c.data.address} />
                <Kv k="Ֆիրմայի հեռախոս" v={c.data.firm_phone} /><Kv k="Անուն" v={c.data.name} /><Kv k="Հեռախոս" v={c.data.phone} /><Kv k="Էլ. փոստ" v={c.email} />
                <div className="row">
                  <button className="btn ok" onClick={() => run('decide_firm_claim', { p_claim: c.id, p_approve: true }, '✓ Հաստատված է')}>Հաստատել ✓</button>
                  <button className="btn warn" onClick={() => run('decide_firm_claim', { p_claim: c.id, p_approve: false }, 'Մերժված է')}>Մերժել</button>
                </div>
              </div>
            ))}
            {!claims.length ? <Empty>Հայտ չկա</Empty> : null}
          </Card>
        </div>
      </div>
    </>
  );
}
