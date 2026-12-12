// 📣 Գովազդ (§140). գներ, լիցքավորման հայտեր, գովազդներ՝ դիտում/սեղմում/ծախս, «մինչև և հետո», արգելափակում
import { useEffect, useState } from 'react';

import { adStatus } from '../lib/labels';
import { supabase } from '../lib/supabase';
import { amd, call, date, num, pct, short, toast, useRpc } from '../lib/util';
import { BlockButton, Card, Empty, go, Pill, Stat } from '../ui';

type Campaign = {
  id: string; firm_id: string; firm: string; kind: 'show' | 'push'; target: string; what: string | null; status: string; active: boolean; created_at: string;
  price: number; budget: number; daily_cap: number | null; spent: number; views: number; clicks: number; sent: number; body: string | null; blocked_note: string | null;
  joined: number; joined_before: number; sales: number; sales_before: number; best_district: string | null;
};
type Topup = { id: string; firm_id: string; firm_name: string; firm_code: string | null; tax_id: string | null; amount: number; created_at: string };
type AdsData = { income: number; topups: number; balances: number; prices: { view_price: number; push_price: number }; campaigns: Campaign[]; topup_queue: Topup[] };

function Prices({ prices, onSaved }: { prices: AdsData['prices']; onSaved: () => void }) {
  const [v, setV] = useState(prices);
  useEffect(() => setV(prices), [prices]);
  const save = async () => {
    // մնացած բանալիները (ակտիվացում, հարկ) պահպանվում են. կարդալը չստացվեց՝ չպահել
    const { data: s, error } = await supabase.from('platform_settings').select('value').eq('key', 'ads').single();
    if (error || !s?.value) { toast(error?.message ?? 'Կարգավորումը չգտնվեց', true); return; }
    if (await call('admin_set_setting', { p_key: 'ads', p_value: { ...s.value, view_price: Number(v.view_price), push_price: Number(v.push_price) } }, '✓ Գները պահված են')) onSaved();
  };
  return (
    <Card title="⚙ Գովազդի գներ, ֏ (1 ֏ = 1 միավոր)">
      <div className="row">
        <label className="small">👁 1 դիտում <input className="in" style={{ width: 80 }} inputMode="numeric" value={v.view_price} onChange={(e) => setV({ ...v, view_price: Number(e.target.value.replace(/\D/g, '')) })} /></label>
        <label className="small">🔔 1 ծանուցում <input className="in" style={{ width: 80 }} inputMode="numeric" value={v.push_price} onChange={(e) => setV({ ...v, push_price: Number(e.target.value.replace(/\D/g, '')) })} /></label>
        <button className="btn dark" disabled={!v.view_price || !v.push_price} onClick={save}>Պահել</button>
      </div>
      <div className="muted small" style={{ marginTop: 6 }}>Արդեն միացված գովազդը շարունակում է իր գնով։ Փոփոխությունը՝ մատյանում։</div>
    </Card>
  );
}

export function Ads({ onChange }: { onChange: () => void }) {
  const { data: d, reload } = useRpc<AdsData>('admin_ads');
  const [sel, setSel] = useState<string | null>(null);
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  const active = d.campaigns.filter((c) => c.active);
  const c = d.campaigns.find((x) => x.id === sel) ?? d.campaigns[0];
  const views = d.campaigns.reduce((a, x) => a + x.views, 0);
  const clicks = d.campaigns.reduce((a, x) => a + x.clicks, 0);
  const decide = async (id: string, ok: boolean) => {
    if (await call('decide_ad_topup', { p_id: id, p_approve: ok }, ok ? '✓ Միավորները ավելացան' : 'Մերժված է')) { reload(); onChange(); }
  };
  return (
    <>
      <div className="top"><h2>📣 Գովազդ</h2></div>
      <div className="grid g6">
        <Stat hot label="Եկամուտ · 30 օր" value={`${short(d.income)} ֏`} />
        <Stat label="Հիմա գովազդվում են" value={active.length} />
        <Stat label="Բալանսներում" value={`${short(d.balances)} ֏`} />
        <Stat label="👁 Դիտում · 👆 սեղմում" value={`${short(views)} · ${short(clicks)}`} delta={views ? `${Math.round((100 * clicks) / views)}% սեղմեցին` : undefined} />
        <Stat label="Լիցքավորում · 30 օր" value={`${short(d.topups)} ֏`} />
        <Stat label="Լիցքավորման հայտեր" value={d.topup_queue.length} delta="սպասում են" bad={!!d.topup_queue.length} />
      </div>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <Card title={`💳 Լիցքավորման հայտեր · ${d.topup_queue.length} · համեմատել քաղվածքի հետ (կոդ + ՀՎՀՀ + գումար)`}>
          {d.topup_queue.map((t) => (
            <div key={t.id} className="row" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}>
              <b style={{ cursor: 'pointer' }} onClick={() => go(`/firm/${t.firm_id}`)}>{t.firm_name}</b><span className="small muted">{t.firm_code} · ՀՎՀՀ {t.tax_id}</span>
              <b style={{ marginLeft: 'auto' }}>{amd(t.amount)}</b><span className="small muted">{date(t.created_at)}</span>
              <button className="btn ok" onClick={() => decide(t.id, true)}>Ստացվել է ✓</button>
              <button className="btn warn" onClick={() => decide(t.id, false)}>Փոխանցում չկա</button>
            </div>
          ))}
          {!d.topup_queue.length ? <Empty>Սպասող հայտ չկա</Empty> : null}
        </Card>
        <Prices prices={d.prices} onSaved={reload} />
      </div>
      <div className="grid g2" style={{ marginTop: 12 }}>
        <Card title="Գովազդներ և արդյունքը · վերջին 90 օր">
          <table><thead><tr><th>Ֆիրմա</th><th>Ինչ</th><th className="r">👁</th><th className="r">👆</th><th className="r">🔔</th><th className="r">Ծախս</th><th /></tr></thead><tbody>
            {d.campaigns.map((x) => (
              <tr key={x.id} className="click" onClick={() => setSel(x.id)} style={x.id === c?.id ? { background: 'var(--soft)' } : undefined}>
                <td>{x.firm}</td><td className="small">{x.kind === 'push' ? '🔔' : '👁'} {x.what ?? x.target}</td>
                <td className="r">{num(x.views)}</td><td className="r">{num(x.clicks)}</td><td className="r">{num(x.sent)}</td>
                <td className="r">{short(x.spent)} / {short(x.budget)}</td>
                <td><Pill kind={x.status === 'active' ? 'g' : x.status === 'blocked' ? 'r' : undefined}>{adStatus[x.status] ?? x.status}</Pill></td>
              </tr>
            ))}
          </tbody></table>
          {!d.campaigns.length ? <Empty>Գովազդ դեռ չկա</Empty> : null}
        </Card>
        {c ? (
          <Card title={`${c.firm} · մինչև և հետո գովազդի (30 օր)`}>
            <div className="grid g3">
              <Stat label="👁 Տեսան" value={num(c.views)} />
              <Stat label="👆 Սեղմեցին" value={num(c.clicks)} delta={c.views ? `${Math.round((100 * c.clicks) / c.views)}%` : undefined} />
              <Stat label={c.kind === 'push' ? '🔔 Ստացան' : '💰 Ծախս'} value={c.kind === 'push' ? num(c.sent) : amd(c.spent)} />
            </div>
            <table style={{ marginTop: 10 }}><thead><tr><th /><th className="r">30 օր առաջ</th><th className="r">Գովազդով</th><th className="r">Փոփոխ.</th></tr></thead><tbody>
              <tr><td>🤝 Նոր խանութներ</td><td className="r">{c.joined_before}</td><td className="r down">{c.joined}</td><td className="r">{pct(c.joined, c.joined_before) ?? '—'}{c.joined_before ? '%' : ''}</td></tr>
              <tr><td>🛒 Վաճառք</td><td className="r">{short(c.sales_before)}</td><td className="r down">{short(c.sales)}</td><td className="r">{pct(c.sales, c.sales_before) ?? '—'}{c.sales_before ? '%' : ''}</td></tr>
            </tbody></table>
            <div className="small muted" style={{ marginTop: 8 }}>
              {date(c.created_at)} · գինը՝ {amd(c.price)} · բյուջե {amd(c.budget)}{c.daily_cap ? ` · օրական ≤ ${amd(c.daily_cap)}` : ''}{c.best_district ? ` · լավագույն թաղամաս՝ ${c.best_district}` : ''}
              {c.body ? <div>«{c.body}»</div> : null}{c.blocked_note ? <div>🚫 {c.blocked_note}</div> : null}
            </div>
            <div className="row" style={{ marginTop: 10 }}>{c.active ? <BlockButton kind="ad" id={c.id} onDone={() => { reload(); onChange(); }} label="Արգելափակել գովազդը" /> : null}</div>
          </Card>
        ) : null}
      </div>
    </>
  );
}
