// 🔎 Քարտեր՝ սպառող, ֆիրմա, մարդ, պատվեր։ Ադմինը կարող է ամեն ինչ. բլոկ, պարգև, միավոր, վահան, փողի ուղղում (պատճառով)
import { useState } from 'react';

import { supabase } from '../lib/supabase';
import { amd, call, date, num, short, time, toast, useRpc } from '../lib/util';
import { BlockButton, Card, Empty, FixButton, go, Pill, RewardButton, Stat } from '../ui';
import { adMoveLabel, adStatus, reasonLabel } from '../lib/labels';
import { statusLabel } from './List';
import { workLabel } from './Overview';

type Score = { points: number; up: number; down: number; trust: number | null; gold: boolean; shield: boolean; override: boolean | null } | null;
type History = {
  log: { at: string; action: string; note: string | null; data: Record<string, unknown> | null }[];
  rewards: { created_at: string; message: string; badge: string | null; badge_until: string | null; points: number; seen_at: string | null }[];
  points: { at: string; delta: number; reason: string; note: string | null }[];
  score: Score; level: number | null;
  downs: { created_at: string; reason: string }[];
};
type Kind = 'shop' | 'firm' | 'user';
export const actionLabel: Record<string, string> = {
  block: '🚫 Բլոկ', unblock: '✓ Բացում', reward: '🏆 Պարգև', points: '⭐ Միավոր', order_fix: '💰 Պատվերի ուղղում', payment_fix: '💰 Վճարման ուղղում',
  payment_undo: '💰 Վճարման չեղարկում', debt_fix: '💰 Պարտքի ուղղում', shop_show: '👁 Ցուցակում', shop_hide: '🙈 Թաքցված',
  admin_set_setting: '⚙️ Կարգավորում', admin_suspend_firm: '⏸ Ֆիրմա', admin_block_product: '⛔ Ապրանք', admin_set_shield: '✓ Վահան',
  decide_driver_verification: '🚚 Վարորդի ստուգում', decide_firm_claim: '🏭 Ֆիրմայի հայտ', decide_firm_activation: '🏦 Ակտիվացում', decide_ad_topup: '💳 Լիցքավորում',
  decide_health_cert: '❤️ Որակի թուղթ', close_health_complaint: '⚠️ Բողոք փակված', revoke_health: '❤️ Հանված', admin_set_product_category: '🏷 Ապրանքի կատեգորիա',
  rename_category: '🏷 Անվանափոխում', delete_category: '🏷 Ջնջում', categories_insert: '🏷 Նոր կատեգորիա', categories_delete: '🏷 Կատեգորիա ջնջված',
  category_keywords_insert: '🏷 Բանալի բառ', category_keywords_delete: '🏷 Բանալի բառ ջնջված',
};

/** ⭐ Միավոր (+/−) և ✓ վահան (տալ / հանել / ավտոմատ), 🏆 պարգևներ, ադմինի պատմություն */
function Scores({ kind, id, h, reload }: { kind: Kind; id: string; h: History; reload: () => void }) {
  const s = h.score;
  const shield = (v: boolean | null) => call('admin_set_shield', { p_kind: kind, p_id: id, p_value: v }, '✓ Պահված է').then((r) => r && reload());
  return (
    <div className="grid g3" style={{ marginTop: 12 }}>
      <Card title={`⭐ Դիրք ${h.level ?? 0} · ${num(s?.points ?? 0)} միավոր${s?.trust != null ? ` · վստահություն ${s.trust}` : kind !== 'user' ? ' · վստահություն — (90 օր պատվեր չկա)' : ''}`}>
        <div className="row" style={{ marginBottom: 8 }}>
          <FixButton label="± Միավոր" title="Միավոր ավելացնել / հանել" hint="Օր.՝ 100 կամ -50" onSave={(v, note) => call('admin_adjust_points', { p_kind: kind, p_id: id, p_delta: Math.round(v ?? 0), p_note: note }, '✓ Պահված է').then((r) => { if (r) reload(); return r; })} />
          <span className="small">✓ Վահան {s?.shield ? '✓' : '—'} {s?.override == null ? '(ավտոմատ)' : '(ձեռքով)'}</span>
          <button className="btn" onClick={() => shield(true)}>Տալ</button>
          <button className="btn" onClick={() => shield(false)}>Հանել</button>
          <button className="btn" onClick={() => shield(null)}>Ավտոմատ</button>
        </div>
        <div className="small muted">👍 {s?.up ?? 0} · 👎 {s?.down ?? 0}</div>
        {h.points.slice(0, 8).map((p, i) => <div key={i} className="small">{date(p.at)} · {p.delta > 0 ? '+' : ''}{p.delta} · {reasonLabel[p.reason] ?? p.reason}{p.note ? ` · ${p.note}` : ''}</div>)}
        {h.downs.length ? <div className="small" style={{ marginTop: 6 }}>👎 {h.downs.slice(0, 3).map((d) => `«${d.reason}»`).join(' · ')}</div> : null}
      </Card>
      <Card title="🏆 Պարգևներ">
        {h.rewards.map((r, i) => <div key={i} className="small">{date(r.created_at)} · {r.badge ? `${r.badge} · ` : ''}«{r.message}»{r.points ? ` · +${r.points}` : ''} {r.seen_at ? '👁' : ''}</div>)}
        {!h.rewards.length ? <Empty>Պարգև դեռ չկա</Empty> : null}
      </Card>
      <Card title="📒 Ադմինի քայլերը">
        {h.log.map((l, i) => <div key={i} className="small">{time(l.at)} · {actionLabel[l.action] ?? l.action}{l.note ? ` · ${l.note}` : ''}</div>)}
        {!h.log.length ? <Empty>Դեռ ոչինչ</Empty> : null}
      </Card>
    </div>
  );
}

type Payment = { id: string; at: string | null; amount: number; method: string; note: string | null; confirmed: boolean; undone_at: string | null; firm: string };
function Payments({ shop, firm, reload }: { shop: string; firm?: string; reload: () => void }) {
  const p = useRpc<Payment[]>('admin_payments', { p_shop: shop, p_firm: firm ?? null });
  const fix = (id: string) => (v: number | null, note: string) =>
    call('admin_payment_fix', { p_id: id, p_amount: v, p_note: note }, '✓ Ուղղված է').then((r) => { if (r) { p.reload(); reload(); } return r; });
  return (
    <Card title="💳 Վճարումներ">
      <table><tbody>
        {(p.data ?? []).map((x) => (
          <tr key={x.id}>
            <td className="small">{date(x.at)}</td><td>{x.firm}</td><td className="r">{amd(x.amount)}</td>
            <td className="small muted">{x.method === 'admin' ? '🛡' : ''} {x.undone_at ? 'չեղարկված' : x.confirmed ? '✓' : 'սպասում է'} {x.note ?? ''}</td>
            <td className="r">{x.undone_at ? null : <FixButton label="Ուղղել" title="💰 Վճարման ուղղում" initial={String(x.amount)} allowEmpty="Չեղարկել" onSave={fix(x.id)} />}</td>
          </tr>
        ))}
      </tbody></table>
      {p.data && !p.data.length ? <Empty>Վճարում չկա</Empty> : null}
    </Card>
  );
}

type ShopData = {
  shop: { id: string; name: string; kind: string | null; district: string | null; address: string | null; phone: string | null; code: string | null; tax_id: string | null; legal_name: string | null; created_at: string; listed: boolean | null; archived_at: string | null; blocked_until: string | null; blocked_note: string | null; verified: boolean };
  month: { n: number; sum: number }; all: { n: number; sum: number; returned: number }; debt: number; overdue: number;
  suppliers: { id: string; name: string; status: string; discount_pct: number | null; credit_limit: number | null; payment_days: number | null; month: number; debt: number | null; overdue: number | null }[];
  orders: { id: string; order_no: number; created_at: string; status: string; amt: number; firm: string }[];
  people: { id: string; name: string; email: string; last_sign_in_at: string | null; banned_until: string | null }[];
  history: History;
};

export function ShopCard({ id }: { id: string }) {
  const { data: d, reload } = useRpc<ShopData>('admin_shop', { p_id: id });
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  const s = d.shop;
  const blocked = !!s.blocked_until && new Date(s.blocked_until) > new Date();
  const debtFix = (firm: string) => (v: number | null, note: string) =>
    call('admin_debt_fix', { p_shop: id, p_firm: firm, p_delta: v, p_note: note }, '✓ Պարտքն ուղղված է').then((r) => { if (r) reload(); return r; });
  return (
    <>
      <div className="top">
        <h2>🏪 {s.name}</h2><Pill>{s.kind ?? 'Այլ'}</Pill>{s.verified ? <Pill kind="g">✓ Ստուգված</Pill> : null}{blocked ? <Pill kind="r">🚫 մինչև {date(s.blocked_until)} · {s.blocked_note}</Pill> : null}
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="muted small">{[s.district, s.address, s.code, s.tax_id && `ՀՎՀՀ ${s.tax_id}`, s.phone, `գրանցված ${date(s.created_at)}`].filter(Boolean).join(' · ')}</span>
        <span style={{ flex: 1 }} />
        <button className="btn" onClick={() => call('admin_set_listed', { p_shop: id, p_listed: s.listed === false }, '✓ Պահված է').then((r) => r && reload())}>{s.listed === false ? '👁 Ցույց տալ ցուցակում' : '🙈 Թաքցնել ցուցակից'}</button>
        <RewardButton kind="shop" id={id} onDone={reload} />
        <BlockButton kind="shop" id={id} blocked={blocked} onDone={reload} />
      </div>
      <div className="grid g6">
        <Stat hot label="Գնումներ · 30 օր" value={`${short(d.month.sum)} ֏`} />
        <Stat label="Պատվերներ · ընդամենը" value={num(d.all.n)} delta={`${short(d.all.sum)} ֏`} />
        <Stat label="Վերադարձ" value={`${d.all.n ? Math.round((100 * d.all.returned) / d.all.n) : 0}%`} />
        <Stat label="Պարտք" value={amd(d.debt)} delta={d.overdue ? `ուշ՝ ${amd(d.overdue)}` : undefined} bad={!!d.overdue} />
        <Stat label="👍 / 👎" value={`${d.history.score?.up ?? 0} / ${d.history.score?.down ?? 0}`} />
        <Stat label="Մատակարարներ" value={d.suppliers.length} />
      </div>
      <div className="grid g3" style={{ marginTop: 12 }}>
        <Card title="🏭 Մատակարարներ · զեղչ · պարտք">
          <table><thead><tr><th>Ֆիրմա</th><th className="r">Զեղչ</th><th className="r">Ամիս</th><th className="r">Պարտք</th><th /></tr></thead><tbody>
            {d.suppliers.map((f) => (
              <tr key={f.id}>
                <td className="click" style={{ cursor: 'pointer' }} onClick={() => go(`/firm/${f.id}`)}>{f.name}</td>
                <td className="r">{f.discount_pct ? <Pill kind="g">−{f.discount_pct}%</Pill> : '—'}</td>
                <td className="r">{short(f.month)}</td>
                <td className="r">{amd(f.debt ?? 0)}{f.overdue ? ' ⏰' : ''}</td>
                <td className="r"><FixButton label="±" title={`💰 Պարտքի ուղղում · ${f.name}`} hint="Դրական՝ պարտքը մեծանում է, բացասական՝ փոքրանում" onSave={debtFix(f.id)} /></td>
              </tr>
            ))}
          </tbody></table>
        </Card>
        <Card title="🛒 Վերջին պատվերները">
          <table><tbody>
            {d.orders.map((o) => (
              <tr key={o.id} className="click" onClick={() => go(`/order/${o.id}`)}>
                <td className="small">{date(o.created_at)}</td><td>{o.firm}</td><td className="r">{short(o.amt)}</td>
                <td><Pill kind={statusLabel[o.status]?.[1]}>{statusLabel[o.status]?.[0] ?? o.status}</Pill></td>
              </tr>
            ))}
          </tbody></table>
        </Card>
        <Card title="👤 Մարդիկ">
          {d.people.map((p) => (
            <div key={p.id} className="row" style={{ cursor: 'pointer', marginBottom: 6 }} onClick={() => go(`/user/${p.id}`)}>
              <b>{p.name}</b><span className="muted small">{p.email}</span><span className="muted small" style={{ marginLeft: 'auto' }}>մուտք՝ {date(p.last_sign_in_at)}</span>
            </div>
          ))}
        </Card>
      </div>
      <div style={{ marginTop: 12 }}><Payments shop={id} reload={reload} /></div>
      <Scores kind="shop" id={id} h={d.history} reload={reload} />
    </>
  );
}

type FirmData = {
  firm: { id: string; name: string; code: string | null; tax_id: string | null; legal_name: string | null; phone: string | null; address: string | null; created_at: string; status: string; verified: boolean; archived_at: string | null; suspended_until: string | null; suspended_note: string | null; ad_balance: number; director: boolean };
  month: { n: number; sum: number }; all: { n: number; sum: number; returned: number };
  shops: { active: number; all: number; discount: number; avg_discount: number | null }; debt: number; overdue: number;
  products: { all: number; blocked: number };
  top_products: { id: string; name: string; price: number; blocked_at: string | null; sum: number }[];
  team: { id: string; user_id: string | null; name: string; role: string; department: string | null; active: boolean; phone: string | null; last_sign_in_at: string | null; work: number }[];
  orders: { id: string; order_no: number; created_at: string; status: string; amt: number; shop: string }[];
  ads: { id: string; created_at: string; kind: string; target: string; category: string | null; spent: number; budget: number; views: number; clicks: number; sent: number; status: string }[];
  ad_moves: { created_at: string; delta: number; reason: string }[];
  history: History;
};
const roleLabel: Record<string, string> = { admin: '👑 Ղեկավար', manager: '👔 Մենեջեր', driver: '🚚 Վարորդ', staff: '🏢 Աշխատող', accountant: '🧮 Հաշվապահ' };

export function FirmCard({ id }: { id: string }) {
  const { data: d, reload } = useRpc<FirmData>('admin_firm', { p_id: id });
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  const f = d.firm;
  const blocked = !!f.suspended_until && new Date(f.suspended_until) > new Date();
  return (
    <>
      <div className="top">
        <h2>🏭 {f.name}</h2>{f.verified ? <Pill kind="g">✓ Ստուգված</Pill> : <Pill kind="o">Չստուգված</Pill>}{blocked ? <Pill kind="r">⏸ մինչև {date(f.suspended_until)} · {f.suspended_note}</Pill> : null}
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="muted small">{[f.code, f.tax_id && `ՀՎՀՀ ${f.tax_id}`, f.legal_name, f.phone, f.address, `գրանցված ${date(f.created_at)}`].filter(Boolean).join(' · ')}</span>
        <span style={{ flex: 1 }} />
        <RewardButton kind="firm" id={id} onDone={reload} />
        <BlockButton kind="firm" id={id} blocked={blocked} onDone={reload} label="Փակել ֆիրման" />
      </div>
      <div className="grid g6">
        <Stat hot label="Վաճառք · 30 օր" value={`${short(d.month.sum)} ֏`} delta={`${d.month.n} պատվեր`} />
        <Stat label="Սպառողներ" value={`${d.shops.active} / ${d.shops.all}`} delta={d.shops.discount ? `${d.shops.discount} զեղչով · ${d.shops.avg_discount}%` : undefined} />
        <Stat label="Վերադարձ" value={`${d.all.n ? Math.round((100 * d.all.returned) / d.all.n) : 0}%`} />
        <Stat label="Իրեն պարտք են" value={amd(d.debt)} delta={d.overdue ? `ուշ՝ ${amd(d.overdue)}` : undefined} bad={!!d.overdue} />
        <Stat label="Ապրանքներ" value={num(d.products.all)} delta={d.products.blocked ? `⛔ ${d.products.blocked}` : undefined} bad={!!d.products.blocked} />
        <Stat label="📣 Գովազդային միավորներ" value={num(d.firm.ad_balance)} />
      </div>
      <div className="grid g3" style={{ marginTop: 12 }}>
        <Card title="🔥 Թոփ ապրանքներ · 30 օր">
          <table><tbody>
            {d.top_products.map((p) => (
              <tr key={p.id}><td>{p.name} {p.blocked_at ? '⛔' : ''}</td><td className="r">{short(p.sum)}</td>
                <td className="r">{p.blocked_at
                  ? <button className="btn" onClick={() => call('admin_block_product', { p_product: p.id, p_block: false }, '✓ Վերականգնված է').then((r) => r && reload())}>✓</button>
                  : <BlockButton kind="product" id={p.id} onDone={reload} label="⛔" />}</td></tr>
            ))}
          </tbody></table>
        </Card>
        <Card title="👥 Թիմ · գործ 30 օրում">
          <table><tbody>
            {d.team.map((e) => (
              <tr key={e.id} className={e.user_id ? 'click' : ''} onClick={() => e.user_id && go(`/user/${e.user_id}`)}>
                <td>{e.name}{e.active ? '' : ' (դուրս եկած)'}</td><td className="small muted">{e.role === 'staff' ? e.department ?? roleLabel.staff : roleLabel[e.role] ?? e.role}</td>
                <td className="small">{e.phone ? <a href={`tel:${e.phone}`} onClick={(ev) => ev.stopPropagation()}>📞 {e.phone}</a> : null}</td>
                <td className="r">{e.work}</td><td className="small muted">{date(e.last_sign_in_at)}</td>
              </tr>
            ))}
          </tbody></table>
        </Card>
        <Card title="📣 Գովազդային միավորներ">
          <div className="row" style={{ marginBottom: 8 }}>
            <b style={{ fontSize: 20 }}>{num(d.firm.ad_balance)}</b>
            <span style={{ marginLeft: 'auto' }}>
              <FixButton label="➕ Լիցքավորել / ուղղել" title="📣 Գովազդային միավորներ" hint={`Հիմա՝ ${num(d.firm.ad_balance)}։ Գրեք + (լիցքավորում) կամ − (ուղղում), օր.՝ 5000 կամ -1000։ Մնացորդը 0-ից չի իջնի։`}
                onSave={(v, note) => call('admin_ad_adjust', { p_firm: id, p_amount: Math.round(v ?? 0), p_note: note }, '✓ Միավորները թարմացված են').then((r) => { if (r) reload(); return r; })} />
            </span>
          </div>
          <table><tbody>
            {d.ad_moves.map((m, i) => (
              <tr key={i}><td className="small muted">{time(m.created_at)}</td><td className="small">{adMoveLabel[m.reason] ?? m.reason}</td>
                <td className="r">{m.delta > 0 ? '+' : ''}{num(m.delta)}</td></tr>
            ))}
          </tbody></table>
          {!d.ad_moves.length ? <Empty>Շարժ չկա</Empty> : null}
        </Card>
        <Card title="🛒 Վերջին պատվերները">
          <table><tbody>
            {d.orders.map((o) => (
              <tr key={o.id} className="click" onClick={() => go(`/order/${o.id}`)}>
                <td className="small">{date(o.created_at)}</td><td>{o.shop}</td><td className="r">{short(o.amt)}</td>
                <td><Pill kind={statusLabel[o.status]?.[1]}>{statusLabel[o.status]?.[0] ?? o.status}</Pill></td>
              </tr>
            ))}
          </tbody></table>
        </Card>
      </div>
      <Card title="📣 Գովազդներ" className="" >
        <table><thead><tr><th>Օր</th><th>Տեսակ</th><th className="r">👁</th><th className="r">👆</th><th className="r">🔔</th><th className="r">Ծախս / բյուջե</th><th>Վիճակ</th><th /></tr></thead><tbody>
          {d.ads.map((a) => (
            <tr key={a.id}><td>{date(a.created_at)}</td><td>{a.kind === 'push' ? '🔔 Ծանուցում' : '👁 Ցուցադրում'} · {a.category ?? a.target}</td>
              <td className="r">{num(a.views)}</td><td className="r">{num(a.clicks)}</td><td className="r">{num(a.sent)}</td><td className="r">{amd(a.spent)} / {amd(a.budget)}</td>
              <td><Pill kind={a.status === 'active' ? 'g' : a.status === 'blocked' ? 'r' : undefined}>{adStatus[a.status] ?? a.status}</Pill></td>
              <td>{a.status === 'active' ? <BlockButton kind="ad" id={a.id} onDone={reload} label="Արգելափակել" /> : null}</td></tr>
          ))}
        </tbody></table>
        {!d.ads.length ? <Empty>Գովազդ չկա</Empty> : null}
      </Card>
      <Scores kind="firm" id={id} h={d.history} reload={reload} />
    </>
  );
}

type PersonData = {
  user: { id: string; email: string; name: string | null; created_at: string; last_sign_in_at: string | null; banned_until: string | null; block_note: string | null; code: string | null; platform_admin: boolean };
  jobs: { id: string; firm_id: string; firm: string; role: string; department: string | null; active: boolean; phone: string | null; created_at: string; left_at: string | null }[];
  shops: { id: string; name: string }[];
  driver: { name: string; phone: string | null; status: string; vehicle: string | null } | null;
  work: Record<string, { month: number; all: number }>;
  history: History;
};
const RESET_LINK = 'https://aramid-ops.github.io/my-first-project/reset';

export function PersonCard({ id }: { id: string }) {
  const { data: d, reload } = useRpc<PersonData>('admin_person', { p_id: id });
  const [sent, setSent] = useState(false);
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  const u = d.user;
  const blocked = !!u.banned_until && new Date(u.banned_until) > new Date();
  // 🔑 մարդը չի կարողանում մտնել → վերականգնման նամակ նրա էլ. փոստին (SPEC §49)
  const reset = async () => {
    const { error } = await supabase.auth.resetPasswordForEmail(u.email, { redirectTo: RESET_LINK });
    if (error) toast(error.status === 429 ? 'Շատ փորձեր. փորձեք մի քիչ ուշ' : error.message, true); else { toast(`✓ Հղումն ուղարկված է՝ ${u.email}`); setSent(true); }
  };
  const phones = [...new Set([...d.jobs.filter((j) => j.active).map((j) => j.phone), d.driver?.phone, ...d.jobs.map((j) => j.phone)].filter((p): p is string => !!p))];
  return (
    <>
      <div className="top"><h2>👤 {u.name ?? u.email}</h2>{u.platform_admin ? <Pill kind="g">🛡 Ադմին</Pill> : null}{blocked ? <Pill kind="r">🚫 {u.block_note}</Pill> : null}</div>
      <div className="row" style={{ marginBottom: 12 }}>
        {phones.map((p) => <a key={p} className="btn" href={`tel:${p}`}>📞 {p}</a>)}
        <span className="muted small">{[u.email, u.code, `գրանցված ${date(u.created_at)}`, `վերջին մուտք ${time(u.last_sign_in_at)}`].filter(Boolean).join(' · ')}</span>
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={sent} onClick={reset}>🔑 Գաղտնաբառի հղում</button>
        <RewardButton kind="user" id={id} onDone={reload} />
        {u.platform_admin ? null : <BlockButton kind="user" id={id} blocked={blocked} onDone={reload} />}
      </div>
      <div className="grid g3">
        <Card title="💼 Աշխատանք">
          {d.jobs.map((j) => (
            <div key={j.id} className="row" style={{ cursor: 'pointer', marginBottom: 6 }} onClick={() => go(`/firm/${j.firm_id}`)}>
              <b>{j.firm}</b><span className="small muted">{j.role === 'staff' ? j.department : roleLabel[j.role] ?? j.role}</span>
              {j.phone ? <span className="small">📞 {j.phone}</span> : null}
              <span className="small muted" style={{ marginLeft: 'auto' }}>{j.active ? `${date(j.created_at)}-ից` : `դուրս՝ ${date(j.left_at)}`}</span>
            </div>
          ))}
          {d.shops.map((s) => <div key={s.id} className="row" style={{ cursor: 'pointer' }} onClick={() => go(`/shop/${s.id}`)}>🏪 <b>{s.name}</b></div>)}
          {d.driver ? <div className="small">🚚 Վարորդ՝ {d.driver.name} · {d.driver.phone} · {d.driver.status}</div> : null}
          {!d.jobs.length && !d.shops.length && !d.driver ? <Empty>Աշխատանք չկա</Empty> : null}
        </Card>
        <Card title="⚙️ Գործ (30 օր / ընդամենը)">
          <table><tbody>{Object.entries(d.work).map(([k, v]) => <tr key={k}><td>{workLabel[k] ?? k}</td><td className="r">{v.month} / {v.all}</td></tr>)}</tbody></table>
          {!Object.keys(d.work).length ? <Empty>Գործողություն չկա</Empty> : null}
        </Card>
      </div>
      <Scores kind="user" id={id} h={d.history} reload={reload} />
    </>
  );
}

type OrderData = {
  order: { id: string; order_no: number; status: string; created_at: string; delivery_date: string | null; shop_id: string; shop: string; firm_id: string; firm: string };
  items: { id: string; name: string; unit: string; qty: number; q: number; pr: number; amt: number; price: number }[];
  events: { at: string; actor_name: string; text: string }[];
};

export function OrderCard({ id }: { id: string }) {
  const { data: d, reload } = useRpc<OrderData>('admin_order', { p_id: id });
  if (!d) return <div className="muted">Բեռնվում է…</div>;
  const o = d.order;
  const total = d.items.reduce((a, i) => a + Number(i.amt), 0);
  const fix = (item: string, field: 'qty' | 'price') => (v: number | null, note: string) =>
    call('admin_order_item_fix', { p_item: item, p_qty: field === 'qty' ? v : null, p_price: field === 'price' ? v : null, p_note: note }, '✓ Ուղղված է').then((r) => { if (r) reload(); return r; });
  return (
    <>
      <div className="top"><h2>🛒 Պատվեր №{o.order_no}</h2><Pill kind={statusLabel[o.status]?.[1]}>{statusLabel[o.status]?.[0] ?? o.status}</Pill></div>
      <div className="row" style={{ marginBottom: 12 }}>
        <span className="small">
          <a href={`#/shop/${o.shop_id}`}>{o.shop}</a> ← <a href={`#/firm/${o.firm_id}`}>{o.firm}</a> · {time(o.created_at)} · առաքում՝ {date(o.delivery_date)}
        </span>
      </div>
      <div className="grid g2">
        <Card title={`Ապրանքներ · ${amd(total)}`}>
          <table><thead><tr><th>Ապրանք</th><th className="r">Քանակ</th><th className="r">Գին</th><th className="r">Գումար</th><th /></tr></thead><tbody>
            {d.items.map((i) => (
              <tr key={i.id}>
                <td>{i.name}</td><td className="r">{Number(i.q)} {i.unit}</td><td className="r">{amd(i.pr)}</td><td className="r">{amd(i.amt)}</td>
                <td className="r row" style={{ justifyContent: 'flex-end' }}>
                  <FixButton label="Քանակ" title={`💰 ${i.name} · քանակ`} hint="0՝ տողը չի հաշվվում" initial={String(Number(i.q))} onSave={fix(i.id, 'qty')} />
                  <FixButton label="Գին" title={`💰 ${i.name} · գին`} initial={String(Number(i.pr))} onSave={fix(i.id, 'price')} />
                </td>
              </tr>
            ))}
          </tbody></table>
          <div className="muted small" style={{ marginTop: 8 }}>Ամեն ուղղում՝ պատճառով, երևում է պատվերի պատմության մեջ («🛡 Ադմինի ուղղում») և մատյանում։</div>
        </Card>
        <Card title="Պատմություն">
          {d.events.map((e, i) => <div key={i} className="small" style={{ marginBottom: 4 }}>{time(e.at)} · <b>{e.actor_name}</b> · {e.text}</div>)}
        </Card>
      </div>
    </>
  );
}
