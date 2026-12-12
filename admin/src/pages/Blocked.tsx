// 🚫 Հիմա բլոկավորված. խանութ, ֆիրմա, մարդ, ապրանք, գովազդ (վաղաժամ բացում)
import { call, date, useRpc } from '../lib/util';
import { BlockButton, Card, Empty, go, Pill } from '../ui';

type B = { kind: 'shop' | 'firm' | 'user' | 'product' | 'ad'; id: string; name: string; note: string | null; until: string | null };
const label = { shop: '🏪 Խանութ', firm: '🏭 Ֆիրմա', user: '👤 Մարդ', product: '⛔ Ապրանք', ad: '📣 Գովազդ' };

export function Blocked() {
  const { data, reload } = useRpc<B[]>('admin_blocked');
  if (!data) return <div className="muted">Բեռնվում է…</div>;
  const forever = (u: string | null) => !!u && new Date(u).getFullYear() - new Date().getFullYear() > 50;
  return (
    <>
      <div className="top"><h2>🚫 Բլոկավորված</h2></div>
      <Card>
        <table><thead><tr><th>Տեսակ</th><th>Անուն</th><th>Պատճառ</th><th>Մինչև</th><th /></tr></thead><tbody>
          {data.map((b) => (
            <tr key={b.kind + b.id}>
              <td>{label[b.kind]}</td>
              <td className={['shop', 'firm', 'user'].includes(b.kind) ? 'click' : ''} style={{ cursor: 'pointer' }} onClick={() => ['shop', 'firm', 'user'].includes(b.kind) && go(`/${b.kind}/${b.id}`)}><b>{b.name}</b></td>
              <td>{b.note}</td>
              <td>{b.kind === 'ad' ? <Pill kind="r">ընդմիշտ</Pill> : b.until ? (forever(b.until) ? 'ընդմիշտ' : date(b.until)) : '—'}</td>
              <td className="r">
                {b.kind === 'product' ? <button className="btn" onClick={() => call('admin_block_product', { p_product: b.id, p_block: false }, '✓ Վերականգնված է').then((r) => r && reload())}>✓ Վերականգնել</button>
                  : b.kind === 'ad' ? null : <BlockButton kind={b.kind} id={b.id} blocked onDone={reload} />}
              </td>
            </tr>
          ))}
        </tbody></table>
        {!data.length ? <Empty>Բլոկավորված ոչինչ չկա</Empty> : null}
      </Card>
    </>
  );
}
