// 🔎 Ընդհանուր որոնում (խանութ, ֆիրմա, մարդ). անուն, կոդ, ՀՎՀՀ, հեռախոս, էլ. փոստ
import { useEffect, useState } from 'react';

import { supabase } from '../lib/supabase';
import { go } from '../ui';

type Hit = { kind: 'shop' | 'firm' | 'user'; id: string; name: string; sub: string | null; blocked: boolean | null };
const icon = { shop: '🏪', firm: '🏭', user: '👤' };

export function Search() {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const t = setTimeout(async () => {
      const { data } = await supabase.rpc('admin_search', { p_q: q });
      setHits((data ?? []) as Hit[]);
    }, 250);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div style={{ position: 'absolute', right: 26, top: 20, zIndex: 20 }}>
      <input className="search" placeholder="🔎 խանութ, ֆիրմա, մարդ, կոդ, հեռախոս…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Escape' && setQ('')} />
      {hits.length ? (
        <div className="card" style={{ position: 'absolute', right: 0, top: 44, width: 420, maxHeight: 420, overflow: 'auto', padding: 6 }}>
          {hits.map((h) => (
            <div key={h.kind + h.id} className="nav" style={{ color: 'var(--text)', cursor: 'pointer' }} onClick={() => { go(`/${h.kind}/${h.id}`); setQ(''); }}>
              {icon[h.kind]} <b>{h.name}</b> <span className="muted small">{h.sub}</span>{h.blocked ? ' 🚫' : ''}
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
