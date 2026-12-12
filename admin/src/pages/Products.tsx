// 🔥 Ապրանքներ և գներ. թոփ ապրանքներ/կատեգորիաներ, գնաճը ըստ ֆիրմայի և ապրանքի (վերջին 14 օրը՝ 31–60 օր առաջվա համեմատ)
import { amd, num, short } from '../lib/util';
import { Card, Empty, go } from '../ui';
import type { OverviewData } from './Overview';

export function Products({ data: d }: { data: OverviewData | null }) {
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  return (
    <>
      <div className="top"><h2>🔥 Ապրանքներ և գներ</h2></div>
      <div className="grid g2">
        <Card title="Ամենաշատ վաճառվող ապրանքները · 30 օր">
          <table><thead><tr><th>Ապրանք</th><th>Ֆիրմա</th><th className="r">Քանակ</th><th className="r">Գումար</th></tr></thead><tbody>
            {d.top_products.map((p) => <tr key={p.id}><td>{p.name}</td><td className="muted">{p.firm}</td><td className="r">{num(p.qty)} {p.unit}</td><td className="r">{amd(p.sum)}</td></tr>)}
          </tbody></table>
        </Card>
        <Card title="Կատեգորիաներ · 30 օր">
          <table><tbody>{d.top_categories.map((c) => <tr key={c.name}><td>{c.name}</td><td className="r">{short(c.sum)} ֏</td></tr>)}</tbody></table>
        </Card>
        <Card title={`📈 Գնաճը ըստ ֆիրմայի · միջինը ${d.inflation.avg ?? 0}%`}>
          <table><thead><tr><th>Ֆիրմա</th><th className="r">Ապրանք</th><th className="r">Փոփոխություն</th></tr></thead><tbody>
            {d.inflation.firms.map((f) => <tr key={f.id} className="click" onClick={() => go(`/firm/${f.id}`)}><td>{f.name}</td><td className="r">{f.n}</td><td className={`r ${f.pct > 0 ? 'up' : 'down'}`}>{f.pct > 0 ? '+' : ''}{f.pct}%</td></tr>)}
          </tbody></table>
          {!d.inflation.firms.length ? <Empty>Համեմատելու տվյալ դեռ չկա</Empty> : null}
        </Card>
        <Card title="Գնաճը ըստ ապրանքի">
          <table><tbody>
            {[...d.inflation.up, ...d.inflation.down].map((x, i) => <tr key={i} className="click" onClick={() => go(`/firm/${x.firm_id}`)}><td>{x.name}</td><td className="muted">{x.firm}</td><td className={`r ${x.pct > 0 ? 'up' : 'down'}`}>{x.pct > 0 ? '+' : ''}{x.pct}%</td></tr>)}
          </tbody></table>
        </Card>
      </div>
    </>
  );
}
