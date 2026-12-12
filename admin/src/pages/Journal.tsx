// 📒 Մատյան. ադմինի ամեն քայլը (չի ջնջվում և չի փոխվում)
import { useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import { time, toast } from '../lib/util';
import { Card, go } from '../ui';
import { actionLabel } from './Cards';

type Row = { id: number; at: string; action: string; kind: string | null; target: string | null; target_name: string | null; note: string | null; data: Record<string, unknown> | null; admin: string | null };

export function Journal() {
  const [rows, setRows] = useState<Row[]>([]);
  const [more, setMore] = useState(true);
  const load = async (before?: number) => {
    const { data, error } = await supabase.rpc('admin_journal', { p_before: before ?? null });
    if (error) { toast(error.message, true); return; }
    const r = (data ?? []) as Row[];
    setRows((x) => (before ? [...x, ...r] : r));
    setMore(r.length === 100);
  };
  useEffect(() => { load(); }, []);
  return (
    <>
      <div className="top"><h2>📒 Մատյան</h2></div>
      <Card>
        <table><thead><tr><th>Երբ</th><th>Ով</th><th>Ինչ</th><th>Ում</th><th>Պատճառ</th><th>Մանրամասն</th></tr></thead><tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className="small">{time(r.at)}</td><td className="small">{r.admin ?? 'համակարգ'}</td><td>{actionLabel[r.action] ?? r.action}</td>
              <td className={r.target && r.kind && ['shop', 'firm', 'user'].includes(r.kind) ? 'click' : ''} style={{ cursor: 'pointer' }} onClick={() => r.target && r.kind && ['shop', 'firm', 'user'].includes(r.kind) && go(`/${r.kind}/${r.target}`)}>{r.target_name}</td>
              <td>{r.note}</td>
              <td className="small muted" style={{ maxWidth: 360, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={JSON.stringify(r.data)}>{r.data ? JSON.stringify(r.data) : ''}</td>
            </tr>
          ))}
        </tbody></table>
        {more && rows.length ? <button className="btn" style={{ marginTop: 10 }} onClick={() => load(rows[rows.length - 1].id)}>Ավելին</button> : null}
      </Card>
    </>
  );
}
