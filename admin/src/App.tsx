import { useEffect, useRef, useState } from 'react';

import { Login } from './Login';
import { supabase } from './lib/supabase';
import { bindToast, useRpc } from './lib/util';
import { Ads } from './pages/Ads';
import { Blocked } from './pages/Blocked';
import { FirmCard, OrderCard, PersonCard, ShopCard } from './pages/Cards';
import { Checks } from './pages/Checks';
import { Heart } from './pages/Heart';
import { Journal } from './pages/Journal';
import { List } from './pages/List';
import { Overview, type OverviewData } from './pages/Overview';
import { Products } from './pages/Products';
import { Rewards } from './pages/Rewards';
import { Settings } from './pages/Settings';
import { Stars } from './pages/Stars';
import { go, useRoute } from './ui';
import { Search } from './pages/Search';

const sections = [
  ['', '📊 Ամփոփ'],
  ['shops', '🏪 Սպառողներ'],
  ['firms', '🏭 Ֆիրմաներ'],
  ['people', '👤 Մարդիկ'],
  ['orders', '🛒 Պատվերներ'],
  ['products', '🔥 Ապրանքներ և գներ'],
  ['ads', '📣 Գովազդ'],
  ['checks', '✅ Ստուգումներ'],
  ['heart', '❤️ Բողոքներ'],
  ['blocked', '🚫 Բլոկավորված'],
  ['rewards', '🏆 Պարգևներ'],
  ['stars', '⭐ Աստղեր'],
  ['journal', '📒 Մատյան'],
  ['settings', '⚙️ Կարգավորումներ'],
] as const;

function useTheme() {
  const [t, setT] = useState<string>(() => localStorage.getItem('theme') ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  useEffect(() => { document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); }, [t]);
  return [t, () => setT(t === 'dark' ? 'light' : 'dark')] as const;
}

type Badges = { now: string; pending: Record<string, number>; new: Record<string, number> };

/** Ամեն բաժնի վերջին բացման պահը (այս դիտարկիչում). բաց բաժինը միշտ «տեսած» է */
function useSeen(cur: string, serverNow: React.MutableRefObject<string | null>) {
  const [seen, setSeen] = useState<Record<string, string>>(() => {
    const now = new Date().toISOString();
    let old: Record<string, unknown> = {};
    try { old = JSON.parse(localStorage.getItem('seen') ?? '{}') ?? {}; } catch { /* վնասված՝ զրոյից */ }
    const ok = (v: unknown) => typeof v === 'string' && !isNaN(Date.parse(v));
    return Object.fromEntries(sections.map(([k]) => [k, ok(old[k]) ? (old[k] as string) : now]));
  });
  useEffect(() => {
    // սերվերի ժամով (համակարգչի ժամը կարող է սխալ լինել)
    const mark = (k: string) => setSeen((s) => {
      const n = { ...s, [k]: serverNow.current ?? new Date().toISOString() };
      localStorage.setItem('seen', JSON.stringify(n));
      return n;
    });
    mark(cur);
    const t = setInterval(() => mark(cur), 60000);
    return () => { clearInterval(t); mark(cur); };   // դուրս գալիս էլ՝ «տեսա»
  }, [cur, serverNow]);
  return seen;
}

function Shell({ onOut }: { onOut: () => void }) {
  const route = useRoute();
  const [theme, toggle] = useTheme();
  const ov = useRpc<OverviewData>('admin_overview', undefined, 60000);
  const [me, setMe] = useState('');
  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data.user?.email ?? '')); }, []);
  const [page, id] = route;
  const cur = { shop: 'shops', firm: 'firms', user: 'people', order: 'orders' }[page ?? ''] ?? page ?? '';
  const serverNow = useRef<string | null>(null);
  const seen = useSeen(cur, serverNow);
  const badges = useRpc<Badges>('admin_badges', { p_seen: seen }, 30000);
  serverNow.current = badges.data?.now ?? null;
  const refresh = () => { ov.reload(); badges.reload(); };
  let body;
  switch (page) {
    case undefined: body = <Overview data={ov.data} />; break;
    case 'shops': body = <List kind="shop" />; break;
    case 'firms': body = <List kind="firm" />; break;
    case 'people': body = <List kind="user" />; break;
    case 'orders': body = <List kind="order" />; break;
    case 'shop': body = <ShopCard id={id} />; break;
    case 'firm': body = <FirmCard id={id} />; break;
    case 'user': body = <PersonCard id={id} />; break;
    case 'order': body = <OrderCard id={id} />; break;
    case 'products': body = <Products data={ov.data} />; break;
    case 'ads': body = <Ads onChange={refresh} />; break;
    case 'checks': body = <Checks onChange={refresh} />; break;
    case 'heart': body = <Heart onChange={refresh} />; break;
    case 'blocked': body = <Blocked />; break;
    case 'rewards': body = <Rewards />; break;
    case 'stars': body = <Stars pending={badges.data?.pending.stars} onChange={refresh} />; break;
    case 'journal': body = <Journal />; break;
    case 'settings': body = <Settings tab={id} />; break;
    default: body = <div className="muted">Էջը չի գտնվել</div>;
  }
  return (
    <div className="shell">
      <nav className="side">
        <h1>🛡 Ադմին</h1>
        <div className="sub">Մատակարար</div>
        {sections.map(([k, l]) => (
          <button key={k} className={`nav${cur === k ? ' on' : ''}`} onClick={() => go(`/${k}`)}>
            {l}
            {badges.data?.pending[k] ? <span className="n" title="Սպասում է ձեր որոշմանը">{badges.data.pending[k]}</span> : null}
            {badges.data?.new[k] && cur !== k ? <span className="n new" title="Նոր՝ վերջին բացումից հետո">+{badges.data.new[k]}</span> : null}
          </button>
        ))}
        <div className="foot">
          <div>{me}</div>
          <button onClick={toggle}>{theme === 'dark' ? '☀️ Բաց թեմա' : '🌙 Մուգ թեմա'}</button>
          <button onClick={onOut}>↩ Դուրս գալ</button>
        </div>
      </nav>
      <main className="main">
        <Search />
        {body}
      </main>
    </div>
  );
}

export function App() {
  const [ready, setReady] = useState(false);
  const [t, setT] = useState<{ text: string; err: boolean } | null>(null);
  useEffect(() => bindToast(setT), []);
  const out = async () => { await supabase.auth.signOut(); setReady(false); };
  return (
    <>
      {ready ? <Shell onOut={out} /> : <Login onIn={() => setReady(true)} />}
      {t ? <div className={`toast${t.err ? ' err' : ''}`}>{t.text}</div> : null}
    </>
  );
}
