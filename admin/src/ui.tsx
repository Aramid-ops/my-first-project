import { type ReactNode, useEffect, useState } from 'react';

import { call } from './lib/util';

// Էջերի միջև անցում՝ #/shop/<id> տեսքով (հետ կոճակը աշխատում է)
export const go = (path: string) => { location.hash = path; };
export function useRoute() {
  const [r, setR] = useState(location.hash.slice(1) || '/');
  useEffect(() => {
    const f = () => setR(location.hash.slice(1) || '/');
    addEventListener('hashchange', f);
    return () => removeEventListener('hashchange', f);
  }, []);
  return r.split('/').filter(Boolean);
}

export const Card = ({ title, children, className = '' }: { title?: ReactNode; children: ReactNode; className?: string }) => (
  <div className={`card ${className}`}>{title ? <h3>{title}</h3> : null}{children}</div>
);

export const Stat = ({ label, value, delta, hot, bad }: { label: ReactNode; value: ReactNode; delta?: ReactNode; hot?: boolean; bad?: boolean }) => (
  <div className={`card stat${hot ? ' hot' : ''}`}>
    <div className="l">{label}</div>
    <div className="v">{value}</div>
    {delta != null ? <div className={`d${bad ? ' bad' : ''}`}>{delta}</div> : null}
  </div>
);

export const Pill = ({ kind, children }: { kind?: 'g' | 'o' | 'r'; children: ReactNode }) => <span className={`pill ${kind ?? ''}`}>{children}</span>;

export const Empty = ({ children }: { children: ReactNode }) => <div className="muted small">{children}</div>;

export function Modal({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  return (
    <div className="modal-bg" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h3>{title}</h3>
        {children}
      </div>
    </div>
  );
}

/** 🚫 Բլոկավորում. պատճառ + 1/7/30 օր/ընդմիշտ (գովազդը՝ միայն ընդմիշտ) */
export function BlockButton({ kind, id, blocked, onDone, label }: { kind: 'shop' | 'firm' | 'user' | 'product' | 'ad'; id: string; blocked?: boolean; onDone: () => void; label?: string }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState('');
  const run = async (days: number) => {
    if (await call('admin_block', { p_kind: kind, p_id: id, p_days: days, p_note: note || null }, days ? '✓ Բլոկավորված է' : '✓ Բացված է')) {
      setOpen(false); setNote(''); onDone();
    }
  };
  if (blocked && kind !== 'ad') return <button className="btn" onClick={() => run(0)}>✓ Բացել հիմա</button>;
  if (blocked) return <Pill kind="r">Արգելափակված</Pill>;
  return (
    <>
      <button className="btn warn" onClick={() => setOpen(true)}>🚫 {label ?? 'Բլոկավորել'}</button>
      {open ? (
        <Modal title="🚫 Բլոկավորել" onClose={() => setOpen(false)}>
          <textarea className="in" rows={3} placeholder="Պատճառը (պարտադիր)" value={note} onChange={(e) => setNote(e.target.value)} />
          {kind === 'ad' ? <div className="muted small">Գովազդը կանգնում է ընդմիշտ, մնացած միավորները չեն վերադարձվում։</div> : null}
          {kind === 'user' ? <div className="muted small">Մարդը չի կարող մուտք գործել, բաց նիստերը փակվում են։</div> : null}
          <div className="row">
            {kind === 'ad' ? null : [1, 7, 30].map((d) => <button key={d} className="btn" disabled={!note.trim()} onClick={() => run(d)}>{d} օր</button>)}
            <button className="btn dark" disabled={!note.trim()} onClick={() => run(-1)}>Ընդմիշտ</button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}

/** 🏆 Պարգև. խոսք + ⭐ նշան (միշտ) + բոնուս միավոր */
export function RewardButton({ kind, id, onDone }: { kind: 'shop' | 'firm' | 'user'; id: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [msg, setMsg] = useState('');
  const [badge, setBadge] = useState('');
  const [pts, setPts] = useState('');
  const send = async () => {
    if (await call('admin_reward', { p_kind: kind, p_id: id, p_message: msg, p_badge: badge || null, p_points: Number(pts) || 0 }, '✓ Պարգևն ուղարկված է')) {
      setOpen(false); setMsg(''); setBadge(''); setPts(''); onDone();
    }
  };
  const badges = { shop: 'Ամսվա լավագույն խանութ', firm: 'Ամսվա լավագույն մատակարար', user: 'Ամսվա լավագույն աշխատող' };
  return (
    <>
      <button className="btn ok" onClick={() => setOpen(true)}>🏆 Պարգևատրել</button>
      {open ? (
        <Modal title="🏆 Պարգև" onClose={() => setOpen(false)}>
          <textarea className="in" rows={3} placeholder="Շնորհակալության խոսք (կերևա անիմացիայով)" value={msg} onChange={(e) => setMsg(e.target.value)} />
          <label className="row small"><input type="checkbox" checked={!!badge} onChange={(e) => setBadge(e.target.checked ? badges[kind] : '')} /> ⭐ {badges[kind]} (աստղը մնում է միշտ)</label>
          <input className="in" placeholder="Բոնուս միավոր (ըստ ցանկության)" inputMode="numeric" value={pts} onChange={(e) => setPts(e.target.value.replace(/\D/g, ''))} />
          <button className="btn ok" disabled={msg.trim().length < 2} onClick={send}>Ուղարկել</button>
        </Modal>
      ) : null}
    </>
  );
}

/** Փոքր ձև՝ թիվ + պատճառ (փողի ուղղում, միավոր) */
export function FixButton({ label, title, hint, onSave, allowEmpty, initial }: {
  label: string; title: string; hint?: string; allowEmpty?: string; initial?: string;
  onSave: (value: number | null, note: string) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(initial ?? '');
  const [note, setNote] = useState('');
  const save = async (value: number | null) => {
    if (await onSave(value, note)) { setOpen(false); setNote(''); setV(initial ?? ''); }
  };
  return (
    <>
      <button className="btn" onClick={() => setOpen(true)}>{label}</button>
      {open ? (
        <Modal title={title} onClose={() => setOpen(false)}>
          {hint ? <div className="muted small">{hint}</div> : null}
          <input className="in" inputMode="decimal" placeholder="Թիվ" value={v} onChange={(e) => setV(e.target.value.replace(/[^\d.,-]/g, ''))} />
          <input className="in" placeholder="Պատճառը (պարտադիր)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="row">
            <button className="btn dark" disabled={note.trim().length < 3 || v === '' || isNaN(Number(v.replace(',', '.')))} onClick={() => save(Number(v.replace(',', '.')))}>Պահել</button>
            {allowEmpty ? <button className="btn warn" disabled={note.trim().length < 3} onClick={() => save(null)}>{allowEmpty}</button> : null}
          </div>
        </Modal>
      ) : null}
    </>
  );
}
