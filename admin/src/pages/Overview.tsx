// 📊 Ամփոփ — ամեն ինչ մեկ էջում, թարմանում է 30 վրկ-ը մեկ
import { amd, hhmm, num, pct, short } from '../lib/util';
import { Card, Empty, go, Pill, Stat } from '../ui';

type Sum = { n: number; sum: number };
type Named = { id: string; name: string; sum: number; n?: number; firm?: string; district?: string };
export type TopProduct = { id: string; name: string; firm: string; unit: string; sum: number; qty: number; n?: number };
export type OverviewData = {
  people: { shops: number; shops_new: number; firms: number; firms_new: number; employees: number; employees_new: number; drivers: number; drivers_new: number; users: number; roles: Record<string, number> };
  trade: { today: Sum; week: Sum; month: Sum; prev: Sum; returned_pct: number | null; weeks: { from: string; sum: number; ads: boolean }[] };
  top_products: TopProduct[];
  top_products_n?: TopProduct[];
  top_products_qty?: TopProduct[];
  top_categories: { name: string; sum: number }[];
  top_firms: Named[]; top_shops: Named[]; top_districts: { name: string; sum: number }[];
  inflation: { avg: number | null; up: { name: string; firm: string; firm_id: string; pct: number }[]; down: { name: string; firm: string; firm_id: string; pct: number }[]; firms: { id: string; name: string; pct: number; n: number }[] };
  trust: { best: { id: string; name: string; trust: number; gold: boolean; returned_pct: number | null }[]; worst: { id: string; name: string; trust: number; returned_pct: number | null }[] };
  debts: { total: number; overdue: number; top: { id: string; name: string; debt: number }[] };
  discounts: { links: number; firms: number; avg: number | null; top: { id: string; name: string; n: number; avg: number }[] };
  work: { by: Record<string, number>; idle: number };
  ads: { active: number; income: number };
  feed: { at: string; kind: string; id: string; txt: string }[];
};

export const workLabel: Record<string, string> = {
  accept_order: '👔 Մենեջերներ · ընդունած պատվեր', packed: '📦 Պահեստ · հավաքած', driver_delivered: '🚚 Վարորդներ · առաքում', crew_done: '🚶 Առաքիչներ',
  invoice: '🧾 Ֆակտուրա', payment_confirm: '💳 Վճարման հաստատում', stock_count: '📋 Գույքագրում', return_received: '↩️ Վերադարձ',
};

export function Overview({ data: d }: { data: OverviewData | null }) {
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  const max = Math.max(1, ...d.trade.weeks.map((w) => w.sum));
  const ch = pct(d.trade.month.sum, d.trade.prev.sum);
  const pmax = Math.max(1, ...d.top_products.map((p) => p.sum));
  return (
    <>
      <div className="top"><h2>Ամփոփ</h2><span className="live">կենդանի</span></div>
      <div className="grid g6">
        <Stat label="🏪 Սպառողներ" value={num(d.people.shops)} delta={`+${d.people.shops_new} ամիս`} />
        <Stat label="🏭 Ֆիրմաներ · 👥 աշխատող" value={`${num(d.people.firms)} · ${num(d.people.employees)}`} delta={`+${d.people.firms_new} · +${d.people.employees_new}`} />
        <Stat label="🚚 Վարորդներ · 👤 հաշիվներ" value={`${num(d.people.drivers)} · ${num(d.people.users)}`} delta={`+${d.people.drivers_new}`} />
        <Stat hot label="Շրջանառություն · 30 օր" value={`${short(d.trade.month.sum)} ֏`} delta={ch == null ? undefined : `${ch >= 0 ? '+' : ''}${ch}% նախորդից`} />
        <Stat label="Պատվերներ · 30 օր" value={num(d.trade.month.n)} delta={`այսօր ${d.trade.today.n} · ${short(d.trade.today.sum)} ֏`} />
        <Stat label="Պարտք · ուշացած" value={`${short(d.debts.total)} ֏`} delta={`${short(d.debts.overdue)} ֏ ուշացած`} bad={d.debts.overdue > 0} />
      </div>
      <div className="grid g3" style={{ marginTop: 12 }}>
        <Card title="Շրջանառություն ըստ շաբաթների · կանաչ՝ գովազդի շաբաթներ">
          <div className="bars">{d.trade.weeks.map((w) => <div key={w.from} className={w.ads ? 'ad' : ''} style={{ height: `${(100 * w.sum) / max}%` }} title={`${w.from} · ${amd(w.sum)}`} />)}</div>
          <div className="muted small" style={{ marginTop: 6 }}>Վերադարձ՝ {d.trade.returned_pct ?? 0}% · շաբաթ՝ {amd(d.trade.week.sum)}</div>
        </Card>
        <Card title="🔥 Ամենաշատ վաճառվողը · 30 օր">
          {d.top_products.slice(0, 6).map((p) => (
            <div key={p.id} className="row" style={{ marginBottom: 6 }}>
              <span style={{ width: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${p.name} · ${p.firm}`}>{p.name}</span>
              <div style={{ flex: 1 }}><div className="hbar" style={{ width: `${(100 * p.sum) / pmax}%` }} /></div>
              <span className="small">{short(p.sum)}</span>
            </div>
          ))}
          <div className="muted small">{d.top_categories.slice(0, 4).map((c) => `${c.name} ${short(c.sum)}`).join(' · ')}</div>
        </Card>
        <Card title={<>📈 Գնաճ · 30 օր {d.inflation.avg != null ? <span className={d.inflation.avg > 0 ? 'up' : 'down'}>{d.inflation.avg > 0 ? '+' : ''}{d.inflation.avg}%</span> : null}</>}>
          <table><tbody>
            {d.inflation.up.slice(0, 5).map((x, i) => <tr key={i} className="click" onClick={() => go(`/firm/${x.firm_id}`)}><td>{x.firm} · {x.name}</td><td className="r up">+{x.pct}%</td></tr>)}
            {d.inflation.down.slice(0, 2).map((x, i) => <tr key={`d${i}`} className="click" onClick={() => go(`/firm/${x.firm_id}`)}><td>{x.firm} · {x.name}</td><td className="r down">{x.pct}%</td></tr>)}
          </tbody></table>
          {!d.inflation.up.length && !d.inflation.down.length ? <Empty>Գնի փոփոխություն չկա</Empty> : null}
        </Card>
        <Card title="🛡 Բարեխիղճ ֆիրմաներ">
          <table><thead><tr><th>Ֆիրմա</th><th className="r">Վստահություն</th><th className="r">Վերադարձ</th></tr></thead><tbody>
            {d.trust.best.map((f) => <tr key={f.id} className="click" onClick={() => go(`/firm/${f.id}`)}><td>{f.gold ? '🥇 ' : ''}{f.name}</td><td className="r"><Pill kind="g">{f.trust}</Pill></td><td className="r">{f.returned_pct ?? 0}%</td></tr>)}
            {d.trust.worst.map((f) => <tr key={f.id} className="click" onClick={() => go(`/firm/${f.id}`)}><td>⚠️ {f.name}</td><td className="r"><Pill kind="r">{f.trust}</Pill></td><td className="r">{f.returned_pct ?? 0}%</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="⚙️ Ով ինչքան է աշխատում · 30 օր">
          <table><tbody>
            {Object.entries(d.work.by).sort((a, b) => b[1] - a[1]).map(([k, n]) => <tr key={k}><td>{workLabel[k] ?? k}</td><td className="r">{num(n)}</td></tr>)}
            <tr><td>😴 30 օր գործ չունեն</td><td className="r"><Pill kind="o">{d.work.idle}</Pill></td></tr>
          </tbody></table>
        </Card>
        <Card title="🕒 Հենց հիմա">
          <div className="feed">
            {d.feed.map((f, i) => (
              <div key={i} style={{ cursor: 'pointer' }} onClick={() => go(`/${f.kind === 'order' ? 'shop' : f.kind}/${f.id}`)}><span>{hhmm(f.at)}</span><span>{f.txt}</span></div>
            ))}
          </div>
        </Card>
        <Card title="💳 Պարտքեր">
          <table><tbody>{d.debts.top.map((s) => <tr key={s.id} className="click" onClick={() => go(`/shop/${s.id}`)}><td>{s.name}</td><td className="r">{amd(s.debt)}</td></tr>)}</tbody></table>
          {!d.debts.top.length ? <Empty>Պարտք չկա</Empty> : null}
        </Card>
        <Card title={`🏷 Զեղչեր · ${d.discounts.links} կապ · միջինը ${d.discounts.avg ?? 0}%`}>
          <table><tbody>{d.discounts.top.map((f) => <tr key={f.id} className="click" onClick={() => go(`/firm/${f.id}`)}><td>{f.name}</td><td className="r">{f.n} սպառող · {f.avg}%</td></tr>)}</tbody></table>
          {!d.discounts.top.length ? <Empty>Զեղչ չկա</Empty> : null}
        </Card>
        <Card title="🏆 Լավագույնները · 30 օր">
          <div className="small muted">Ֆիրմաներ</div>
          {d.top_firms.slice(0, 3).map((f) => <div key={f.id} className="row click" style={{ cursor: 'pointer' }} onClick={() => go(`/firm/${f.id}`)}>{f.name}<span className="muted small" style={{ marginLeft: 'auto' }}>{short(f.sum)} ֏</span></div>)}
          <div className="small muted" style={{ marginTop: 6 }}>Սպառողներ</div>
          {d.top_shops.slice(0, 3).map((f) => <div key={f.id} className="row" style={{ cursor: 'pointer' }} onClick={() => go(`/shop/${f.id}`)}>{f.name}<span className="muted small" style={{ marginLeft: 'auto' }}>{short(f.sum)} ֏</span></div>)}
          <div className="small muted" style={{ marginTop: 6 }}>Թաղամասեր՝ {d.top_districts.slice(0, 3).map((x) => x.name).join(', ')}</div>
        </Card>
      </div>
    </>
  );
}
