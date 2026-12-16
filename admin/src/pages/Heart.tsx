// ❤️ Որակի թղթեր (հաստատել), 🚩 բողոքներ ըստ մատակարարի (⛔ ապրանք, ⏸ ֆիրմա, ❤ հանել, §106, §120) և 📱 ծրագրի խնդիրներ (§170)
import { useState } from 'react';

import { call, date, useRpc } from '../lib/util';
import { Card, Empty, go } from '../ui';

type Cert = { id: string; product: string; sku: string | null; firm: string; photo: string; at: string };
type Complaint = { id: string; product_id: string; product: string; sku: string | null; firm: string; firm_id: string; shop: string | null; reason: string; photo: string | null; at: string; healthy: boolean; blocked: boolean; count: number };
type Issue = { id: string; reason: string; photo: string | null; at: string; place: string | null; who: string; email: string | null; shop: string | null };
type Queue = { certs: Cert[]; complaints: Complaint[]; issues: Issue[] };

export function Heart({ onChange }: { onChange: () => void }) {
  const { data, reload } = useRpc<Queue>('admin_health_queue');
  const [note, setNote] = useState<Record<string, string>>({});
  if (!data) return <div className="muted">Բեռնվում է…</div>;
  const q = { certs: data.certs ?? [], complaints: data.complaints ?? [], issues: data.issues ?? [] };
  const run = async (fn: string, args: Record<string, unknown>, ok: string) => { if (await call(fn, args, ok)) { reload(); onChange(); } };
  const firms = [...new Set(q.complaints.map((c) => c.firm_id))];
  return (
    <>
      <div className="top"><h2>❤️ Թղթեր և բողոքներ</h2></div>
      <Card title={`📱 Ծրագրի խնդիրներ · ${q.issues.length}`}>
        {q.issues.map((c) => (
          <div key={c.id} className="grid" style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
            <div><b>{c.who || c.email || '—'}</b> <span className="small muted">{[c.who ? c.email : null, c.shop, c.place, date(c.at)].filter(Boolean).join(' · ')}</span></div>
            <div style={{ whiteSpace: 'pre-wrap' }}>«{c.reason}»</div>
            {c.photo ? <a href={c.photo} target="_blank" rel="noreferrer"><img className="doc" src={c.photo} alt="Խնդրի նկար" /></a> : null}
            <div className="row">
              <input className="in" style={{ flex: 1 }} placeholder="Պատասխան (օգտատերը կտեսնի «Իմ բողոքները»-ում)" value={note[c.id] ?? ''} onChange={(e) => setNote({ ...note, [c.id]: e.target.value })} />
              <button className="btn ok" onClick={() => run('close_health_complaint', { p_id: c.id, p_note: note[c.id]?.trim() || null }, '✓ Փակված է')}>Փակել</button>
            </div>
          </div>
        ))}
        {!q.issues.length ? <Empty>Բաց խնդիր չկա</Empty> : null}
      </Card>
      <div style={{ height: 16 }} />
      <div className="grid g2">
        <Card title={`🚩 Բողոքներ ըստ մատակարարի · ${q.complaints.length}`}>
          {firms.map((fid) => {
            const list = q.complaints.filter((c) => c.firm_id === fid);
            const fk = `f-${fid}`;
            return (
              <div key={fid} style={{ marginBottom: 14 }}>
                <div className="row"><b style={{ cursor: 'pointer' }} onClick={() => go(`/firm/${fid}`)}>🏭 {list[0].firm}</b><span className="muted small">{list.length} բողոք</span></div>
                {list.map((c) => (
                  <div key={c.id} className="grid" style={{ borderBottom: '1px solid var(--line)', padding: '8px 0' }}>
                    <div><b>{c.product}</b> {c.healthy ? '❤️' : ''}{c.blocked ? ' ⛔' : ''} <span className="small muted">{c.sku ? `${c.sku} · ` : ''}{date(c.at)} · ընդամենը {c.count}{c.shop ? ` · ${c.shop}` : ''}</span></div>
                    <div>«{c.reason}»</div>
                    {c.photo ? <a href={c.photo} target="_blank" rel="noreferrer"><img className="doc" src={c.photo} alt="Բողոքի նկար" /></a> : null}
                    <input className="in" placeholder="Նշում / պատճառ" value={note[c.id] ?? ''} onChange={(e) => setNote({ ...note, [c.id]: e.target.value })} />
                    <div className="row">
                      <button className="btn" onClick={() => run('close_health_complaint', { p_id: c.id, p_note: note[c.id] || null }, '✓ Փակված է')}>Փակել</button>
                      {c.healthy ? <button className="btn dark" disabled={!note[c.id]?.trim()} onClick={async () => { await run('revoke_health', { p_product: c.product_id, p_note: note[c.id] }, '❤ Հանված է'); await run('close_health_complaint', { p_id: c.id, p_note: note[c.id] }, '✓ Փակված է'); }}>Հանել ❤</button> : null}
                      {c.blocked ? null : <button className="btn warn" disabled={!note[c.id]?.trim()} onClick={() => run('admin_block_product', { p_product: c.product_id, p_block: true, p_note: note[c.id] }, '⛔ Արգելափակված է')}>⛔ Արգելափակել ապրանքը</button>}
                    </div>
                  </div>
                ))}
                <div className="row" style={{ marginTop: 8 }}>
                  <input className="in" style={{ flex: 1 }} placeholder="Ֆիրման փակելու պատճառ" value={note[fk] ?? ''} onChange={(e) => setNote({ ...note, [fk]: e.target.value })} />
                  {[3, 7, 30].map((d) => <button key={d} className="btn" disabled={!note[fk]?.trim()} onClick={() => run('admin_suspend_firm', { p_firm: fid, p_days: d, p_note: note[fk] }, '⏸ Փակված է')}>⏸ {d} օր</button>)}
                  <button className="btn dark" disabled={!note[fk]?.trim()} onClick={() => run('admin_suspend_firm', { p_firm: fid, p_days: 30, p_note: note[fk], p_block_signup: true }, '⏸ Փակված է')}>⏸ 30 օր + 🚫 գրանցում</button>
                </div>
              </div>
            );
          })}
          {!q.complaints.length ? <Empty>Բաց բողոք չկա</Empty> : null}
        </Card>
        <Card title={`❤️ Որակի թղթեր · ${q.certs.length}`}>
          {q.certs.map((c) => (
            <div key={c.id} className="grid" style={{ borderBottom: '1px solid var(--line)', paddingBottom: 10, marginBottom: 10 }}>
              <b>{c.product}</b><span className="small muted">{c.firm}{c.sku ? ` · ${c.sku}` : ''} · {date(c.at)}</span>
              <a href={c.photo} target="_blank" rel="noreferrer"><img src={c.photo} alt="Որակի թուղթ" style={{ maxWidth: '100%', maxHeight: 260, borderRadius: 8 }} /></a>
              <input className="in" placeholder="Մերժման պատճառ (եթե մերժում եք)" value={note[c.id] ?? ''} onChange={(e) => setNote({ ...note, [c.id]: e.target.value })} />
              <div className="row">
                <button className="btn ok" onClick={() => run('decide_health_cert', { p_cert: c.id, p_approve: true }, '❤ Հաստատված է')}>Հաստատել ❤</button>
                <button className="btn warn" onClick={() => run('decide_health_cert', { p_cert: c.id, p_approve: false, p_note: note[c.id] || null }, 'Մերժված է')}>Մերժել</button>
              </div>
            </div>
          ))}
          {!q.certs.length ? <Empty>Սպասող թուղթ չկա</Empty> : null}
        </Card>
      </div>
    </>
  );
}
