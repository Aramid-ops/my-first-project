// 🔎 Ցուցակներ՝ էջերով (50-ական), ֆիլտրով
import { useState } from 'react';

import { amd, date, num, useRpc } from '../lib/util';
import { Card, go, Pill } from '../ui';

type Kind = 'shop' | 'firm' | 'user' | 'order';
const title: Record<Kind, string> = { shop: '🏪 Խանութներ', firm: '🏭 Ֆիրմաներ', user: '👤 Մարդիկ', order: '🛒 Պատվերներ' };
export const statusLabel: Record<string, [string, 'g' | 'o' | 'r' | undefined]> = {
  sent: ['Ուղարկված', 'o'], accepted: ['Ընդունված', undefined], preparing: ['Հավաքվում է', undefined], on_the_way: ['Ճանապարհին', undefined], delivered: ['Առաքված', 'g'], returned: ['Վերադարձ', 'r'],
};
type Row = Record<string, string | number | boolean | null>;

export function List({ kind }: { kind: Kind }) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(0);
  const { data } = useRpc<Row[]>('admin_list', { p_kind: kind, p_q: q || null, p_page: page });
  const rows = data ?? [];
  const open = (r: Row) => go(kind === 'order' ? `/order/${r.id}` : `/${kind}/${r.id}`);
  return (
    <>
      <div className="top"><h2>{title[kind]}</h2></div>
      <Card>
        <div className="row" style={{ marginBottom: 10 }}>
          <input className="in" style={{ width: 320 }} placeholder={kind === 'order' ? 'Խանութ, ֆիրմա կամ պատվերի №' : 'Անուն, կոդ…'} value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} />
          <span className="grow" style={{ flex: 1 }} />
          <button className="btn" disabled={!page} onClick={() => setPage(page - 1)}>←</button>
          <span className="small muted">էջ {page + 1}</span>
          <button className="btn" disabled={rows.length < 50} onClick={() => setPage(page + 1)}>→</button>
        </div>
        <table>
          <thead>
            {kind === 'shop' ? <tr><th>Խանութ</th><th>Կոդ</th><th>Տեսակ · թաղամաս</th><th className="r">Մատակարար</th><th className="r">30 օր</th><th>Գրանցված</th><th /></tr> : null}
            {kind === 'firm' ? <tr><th>Ֆիրմա</th><th>Կոդ · ՀՎՀՀ</th><th className="r">Թիմ</th><th className="r">Խանութ</th><th className="r">30 օր</th><th>Գրանցված</th><th /></tr> : null}
            {kind === 'user' ? <tr><th>Անուն</th><th>Էլ. փոստ</th><th>Կոդ</th><th>Վերջին մուտք</th><th>Գրանցված</th><th /></tr> : null}
            {kind === 'order' ? <tr><th>№</th><th>Օր</th><th>Խանութ</th><th>Ֆիրմա</th><th className="r">Գումար</th><th>Վիճակ</th></tr> : null}
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={String(r.id)} className="click" onClick={() => open(r)}>
                {kind === 'shop' ? <><td><b>{r.name}</b></td><td>{r.code}</td><td className="muted">{[r.kind, r.district].filter(Boolean).join(' · ')}</td><td className="r">{r.firms}</td><td className="r">{amd(Number(r.month))}</td><td>{date(String(r.created_at))}</td></> : null}
                {kind === 'firm' ? <><td><b>{r.name}</b> {r.verified ? <Pill kind="g">✓</Pill> : null}</td><td className="muted">{[r.code, r.tax_id].filter(Boolean).join(' · ')}</td><td className="r">{r.team}</td><td className="r">{r.shops}</td><td className="r">{amd(Number(r.month))}</td><td>{date(String(r.created_at))}</td></> : null}
                {kind === 'user' ? <><td><b>{r.name}</b></td><td className="muted">{r.email}</td><td>{r.code}</td><td>{date(r.last_sign_in_at as string | null)}</td><td>{date(String(r.created_at))}</td></> : null}
                {kind === 'order' ? <><td>{num(Number(r.order_no))}</td><td>{date(String(r.created_at))}</td><td>{r.shop}</td><td>{r.firm}</td><td className="r">{amd(Number(r.amt))}</td><td><Pill kind={statusLabel[String(r.status)]?.[1]}>{statusLabel[String(r.status)]?.[0] ?? r.status}</Pill></td></> : null}
                {kind !== 'order' ? <td>{r.blocked ? <Pill kind="r">🚫</Pill> : null}{r.archived_at ? <Pill>արխիվ</Pill> : null}</td> : null}
              </tr>
            ))}
          </tbody>
        </table>
        {data && !rows.length ? <div className="muted small" style={{ marginTop: 8 }}>Չգտնվեց</div> : null}
      </Card>
    </>
  );
}
