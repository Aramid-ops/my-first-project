// ⭐ Աստղեր (SPEC §142). առաջադրումներ (հաստատել / մերժել, միավորի վերադարձ), 🗳 քվեարկություն (ով ում, չեղարկել), ⚙ կարգավորում
import { useCallback, useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import { call, num, time, useRpc } from '../lib/util';
import { Card, Empty, go, Modal, Pill } from '../ui';

type Nom = { id: string; kind: 'user' | 'shop'; subject: string; name: string | null; firm_id: string; firm: string; note: string | null; price: number;
  status: string; decide_note: string | null; refunded: boolean; created_at: string; decided_at: string | null; stars: number };
type Votes = { month: string; min_votes: number;
  totals: { kind: 'firm' | 'user'; subject: string; name: string | null; firm: string | null; votes: number; reward_id: string | null }[];
  votes: { shop: string; shop_id: string; kind: string; subject: string | null; firm: string; at: string }[] };

const link = (kind: string, id: string) => go(`/${kind}/${id}`);
const monthStart = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;

export function Stars({ pending, onChange }: { pending?: number; onChange: () => void }) {
  const [tab, setTab] = useState<'nom' | 'vote' | 'set'>('nom');
  return (
    <>
      <div className="top"><h2>⭐ Աստղեր</h2></div>
      <div className="row" style={{ marginBottom: 12 }}>
        {([['nom', '⭐ Առաջադրումներ'], ['vote', '🗳 Քվեարկություն'], ['set', '⚙ Կարգավորում']] as const).map(([k, l]) => (
          <button key={k} className={`btn${tab === k ? ' dark' : ''}`} onClick={() => setTab(k)}>{l}{k === 'nom' && pending ? <span className="cnt">{pending}</span> : null}</button>
        ))}
      </div>
      {tab === 'nom' ? <Nominations onChange={onChange} /> : tab === 'vote' ? <Voting /> : <StarSettings />}
    </>
  );
}

function Nominations({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('pending');
  const { data, reload } = useRpc<Nom[]>('admin_nominations', { p_status: status }, 30000);
  const pend = useRpc<Nom[]>('admin_nominations', { p_status: 'pending' }, 30000);
  const done = () => { reload(); pend.reload(); onChange(); };
  const [rej, setRej] = useState<Nom | null>(null);
  const [note, setNote] = useState('');
  const [refund, setRefund] = useState(false);
  const approve = (n: Nom) => call('admin_decide_nomination', { p_id: n.id, p_approve: true }, `✓ ${n.name ?? ''}՝ ⭐`).then((r) => r && done());
  const reject = async () => {
    if (!rej) return;
    if (await call('admin_decide_nomination', { p_id: rej.id, p_approve: false, p_note: note, p_refund: refund }, '✓ Մերժված է')) { setRej(null); setNote(''); setRefund(false); done(); }
  };
  return (
    <Card title="Առաջադրումներ">
      <div className="row" style={{ marginBottom: 10 }}>
        {([['pending', 'Սպասող'], ['approved', 'Հաստատված'], ['rejected', 'Մերժված']] as const).map(([k, l]) => (
          <button key={k} className={`btn${status === k ? ' dark' : ''}`} onClick={() => setStatus(k)}>{l}{k === 'pending' && pend.data?.length ? <span className="cnt">{pend.data.length}</span> : null}</button>
        ))}
      </div>
      {!data ? <div className="muted">Բեռնվում է…</div> : !data.length ? <Empty>Առաջադրում չկա</Empty> : (
        <table><thead><tr><th>Ում</th><th>Ով առաջադրեց</th><th>Ինչու</th><th className="r">Գին</th><th>Երբ</th><th /></tr></thead><tbody>
          {data.map((n) => (
            <tr key={n.id}>
              <td><span className="click" onClick={() => link(n.kind === 'user' ? 'user' : 'shop', n.subject)}>{n.kind === 'user' ? '👤' : '🏪'} <b>{n.name ?? '—'}</b></span>
                {n.stars ? <span className="small muted"> · ⭐×{n.stars}</span> : null}</td>
              <td><span className="click" onClick={() => link('firm', n.firm_id)}>{n.firm}</span></td>
              <td className="small">{n.note ?? '—'}{n.decide_note ? <div className="muted">🛡 {n.decide_note}</div> : null}</td>
              <td className="r">{num(n.price)}</td>
              <td className="small muted">{time(n.created_at)}</td>
              <td className="r">
                {n.status === 'pending' ? (
                  <span className="row" style={{ justifyContent: 'flex-end' }}>
                    <button className="btn ok" onClick={() => approve(n)}>✓ Հաստատել</button>
                    <button className="btn warn" onClick={() => setRej(n)}>Մերժել</button>
                  </span>
                ) : n.status === 'approved' ? <Pill kind="g">⭐ Հաստատված</Pill> : <Pill kind="r">Մերժված{n.refunded ? ' · վերադարձված' : ''}</Pill>}
              </td>
            </tr>
          ))}
        </tbody></table>
      )}
      {rej ? (
        <Modal title={`Մերժել՝ ${rej.name ?? ''}`} onClose={() => setRej(null)}>
          <input className="in" placeholder="Պատճառը (ֆիրման կտեսնի)" value={note} onChange={(e) => setNote(e.target.value)} />
          <label className="row small"><input type="checkbox" checked={refund} onChange={(e) => setRefund(e.target.checked)} /> Վերադարձնել {num(rej.price)} գովազդային միավորը</label>
          <button className="btn warn" disabled={note.trim().length < 2} onClick={reject}>Մերժել</button>
        </Modal>
      ) : null}
    </Card>
  );
}

function Voting() {
  const [month, setMonth] = useState(monthStart());
  const { data: d, reload } = useRpc<Votes>('admin_votes', { p_month: month });
  const [cancel, setCancel] = useState<Votes['totals'][number] | null>(null);
  const [note, setNote] = useState('');
  const doCancel = async () => {
    if (!cancel?.reward_id) return;
    if (await call('admin_cancel_reward', { p_id: cancel.reward_id, p_note: note }, '✓ Աստղը չեղարկված է')) { setCancel(null); setNote(''); reload(); }
  };
  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <input className="in" type="month" value={month.slice(0, 7)} onChange={(e) => e.target.value && setMonth(`${e.target.value}-01`)} />
        {d ? <span className="muted small">⭐ տրվում է {d.min_votes} և ավելի ձայնի դեպքում (ամսվա վերջում)</span> : null}
      </div>
      {!d ? <div className="muted">Բեռնվում է…</div> : (
        <div className="grid g3" style={{ alignItems: 'start' }}>
          <Card title="Արդյունք">
            {!d.totals.length ? <Empty>Ձայն չկա</Empty> : (
              <table><tbody>
                {d.totals.map((t) => (
                  <tr key={t.kind + t.subject}>
                    <td><span className="click" onClick={() => link(t.kind, t.subject)}>{t.kind === 'firm' ? '🏭' : '👔'} <b>{t.name ?? '—'}</b></span>
                      {t.kind === 'user' && t.firm ? <span className="small muted"> · {t.firm}</span> : null}</td>
                    <td className="r"><b>{t.votes}</b></td>
                    <td className="r">{t.reward_id ? <button className="btn warn" onClick={() => setCancel(t)}>⭐ Չեղարկել</button> : null}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </Card>
          <Card title="Ով ում ձայն տվեց">
            {!d.votes.length ? <Empty>Ձայն չկա</Empty> : (
              <table><tbody>
                {d.votes.map((v, i) => (
                  <tr key={i}>
                    <td><span className="click" onClick={() => link('shop', v.shop_id)}>🏪 {v.shop}</span></td>
                    <td className="small">→ {v.kind === 'firm' ? v.firm : `${v.subject ?? '—'} (${v.firm})`}</td>
                    <td className="small muted r">{time(v.at)}</td>
                  </tr>
                ))}
              </tbody></table>
            )}
          </Card>
        </div>
      )}
      {cancel ? (
        <Modal title={`Չեղարկել աստղը՝ ${cancel.name ?? ''}`} onClose={() => setCancel(null)}>
          <input className="in" placeholder="Պատճառը (օր.՝ արհեստական ձայներ)" value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn warn" disabled={note.trim().length < 2} onClick={doCancel}>Չեղարկել</button>
        </Modal>
      ) : null}
    </>
  );
}

function StarSettings() {
  const [v, setV] = useState<{ nominate_price: number; min_votes: number } | null>(null);
  const load = useCallback(async () => {
    const { data } = await supabase.from('platform_settings').select('value').eq('key', 'stars').maybeSingle();
    setV(data?.value ?? { nominate_price: 1000, min_votes: 10 });
  }, []);
  useEffect(() => { load(); }, [load]);
  if (!v) return <div className="muted">Բեռնվում է…</div>;
  const n = (s: string) => Number(s.replace(/\D/g, '')) || 0;
  return (
    <Card title="⚙ Աստղեր">
      <label className="row small" style={{ marginBottom: 8 }}>Առաջադրման գինը (գովազդային միավոր)
        <input className="in" style={{ marginLeft: 'auto', width: 120 }} inputMode="numeric" value={v.nominate_price} onChange={(e) => setV({ ...v, nominate_price: n(e.target.value) })} /></label>
      <label className="row small" style={{ marginBottom: 8 }}>Քվեարկությամբ ⭐-ի նվազագույն ձայները
        <input className="in" style={{ marginLeft: 'auto', width: 120 }} inputMode="numeric" value={v.min_votes} onChange={(e) => setV({ ...v, min_votes: n(e.target.value) })} /></label>
      <button className="btn dark" disabled={v.min_votes < 1} onClick={() => call('admin_set_setting', { p_key: 'stars', p_value: v }, '✓ Պահված է').then(load)}>Պահել</button>
    </Card>
  );
}
