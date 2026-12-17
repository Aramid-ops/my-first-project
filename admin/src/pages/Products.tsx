// 🔥 Ապրանքներ և գներ. թոփ ապրանքներ (ըստ պատվերների / քանակի / գումարի)/կատեգորիաներ, գնաճը ըստ ֆիրմայի և ապրանքի (վերջին 14 օրը՝ 31–60 օր առաջվա համեմատ)
import { useState } from 'react';

import { amd, num, short } from '../lib/util';
import { Card, Empty, go } from '../ui';
import type { OverviewData } from './Overview';

const SORTS = [['n', '🧾 Ըստ պատվերների'], ['qty', '📦 Ըստ քանակի'], ['sum', '💰 Ըստ գումարի']] as const;
type Sort = (typeof SORTS)[number][0];

export function Products({ data: d }: { data: OverviewData | null }) {
  const [sort, setSort] = useState<Sort>('sum');
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  const top = (sort === 'n' ? d.top_products_n : sort === 'qty' ? d.top_products_qty : d.top_products) ?? d.top_products;
  const th = (k: Sort, label: string) => <th className="r click" onClick={() => setSort(k)}>{label}{sort === k ? ' ▼' : ''}</th>;
  return (
    <>
      <div className="top"><h2>🔥 Ապրանքներ և գներ</h2></div>
      <div className="grid g2">
        <Card title="Ամենաշատ վաճառվող ապրանքները · 30 օր">
          <div className="row" style={{ marginBottom: 10 }}>
            {SORTS.map(([k, label]) => <button key={k} className={`btn${sort === k ? ' dark' : ''}`} onClick={() => setSort(k)}>{label}</button>)}
          </div>
          <table><thead><tr><th>Ապրանք</th><th>Ֆիրմա</th>{th('n', 'Պատվեր')}{th('qty', 'Քանակ')}{th('sum', 'Գումար')}</tr></thead><tbody>
            {top.map((p) => <tr key={p.id}><td>{p.name}</td><td className="muted">{p.firm}</td><td className="r">{p.n ?? '—'}</td><td className="r">{num(p.qty)} {p.unit}</td><td className="r">{amd(p.sum)}</td></tr>)}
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
