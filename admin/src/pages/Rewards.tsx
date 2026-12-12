// 🏆 Պարգևներ. ամսվա թեկնածուները՝ ինքնաշխատ (30 օր), պարգևատրել մեկ սեղմումով
import { num, short, useRpc } from '../lib/util';
import { Card, Empty, go, RewardButton } from '../ui';

type Cand = { people: { grp: string; id: string; name: string; n: number; firm: string | null }[]; shops: { id: string; name: string; n: number; sum: number }[]; firms: { id: string; name: string; n: number }[] };
const grp: Record<string, string> = { driver: '🚚 Վարորդներ', warehouse: '📦 Պահեստ', manager: '👔 Մենեջերներ', accountant: '🧮 Հաշվապահներ' };

export function Rewards() {
  const { data: d, reload } = useRpc<Cand>('admin_reward_candidates');
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  return (
    <>
      <div className="top"><h2>🏆 Պարգևներ · ամսվա թեկնածուներ</h2></div>
      <div className="muted small" style={{ marginBottom: 10 }}>Պարգևը հավելվածում բացվում է շնորհակալության անիմացիայով (push չկա), նշանը դառնում է ⭐ աստղ և մնում է միշտ, բոնուս միավորը՝ միայն +։</div>
      <div className="grid g3">
        {Object.keys(grp).map((g) => (
          <Card key={g} title={grp[g]}>
            {d.people.filter((p) => p.grp === g).map((p) => (
              <div key={p.id} className="row" style={{ marginBottom: 6 }}>
                <span style={{ cursor: 'pointer' }} onClick={() => go(`/user/${p.id}`)}><b>{p.name}</b> <span className="muted small">{p.firm} · {num(p.n)}</span></span>
                <span style={{ marginLeft: 'auto' }}><RewardButton kind="user" id={p.id} onDone={reload} /></span>
              </div>
            ))}
            {!d.people.some((p) => p.grp === g) ? <Empty>Թեկնածու չկա</Empty> : null}
          </Card>
        ))}
        <Card title="🏪 Սպառողներ">
          {d.shops.map((s) => <div key={s.id} className="row" style={{ marginBottom: 6 }}><span style={{ cursor: 'pointer' }} onClick={() => go(`/shop/${s.id}`)}><b>{s.name}</b> <span className="muted small">{short(s.sum)} ֏</span></span><span style={{ marginLeft: 'auto' }}><RewardButton kind="shop" id={s.id} onDone={reload} /></span></div>)}
          {!d.shops.length ? <Empty>Թեկնածու չկա</Empty> : null}
        </Card>
        <Card title="🏭 Ֆիրմաներ · վստահություն">
          {d.firms.map((f) => <div key={f.id} className="row" style={{ marginBottom: 6 }}><span style={{ cursor: 'pointer' }} onClick={() => go(`/firm/${f.id}`)}><b>{f.name}</b> <span className="muted small">{f.n}</span></span><span style={{ marginLeft: 'auto' }}><RewardButton kind="firm" id={f.id} onDone={reload} /></span></div>)}
          {!d.firms.length ? <Empty>Թեկնածու չկա</Empty> : null}
        </Card>
      </div>
    </>
  );
}
