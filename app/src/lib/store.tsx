// Հավելվածի վիճակը՝ Supabase-ի հետ։
// Ամեն օգտատեր բազայից ստանում է միայն իրեն թույլատրվածը (RLS)։
//
// Կառուցվածքը.
//   store-types.ts  — տիպեր (Session, Store, Data)
//   data.ts         — բազայից բեռնում + պահում հեռախոսում (առանց ինտերնետի)
//   mappers.ts      — բազայի տողեր → հավելվածի տիպեր
//   actions/*.ts    — գործողություններ՝ ըստ թեմայի (պատվերներ, զամբյուղ, խանութ, ֆիրմա)
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Session as AuthSession } from '@supabase/supabase-js';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { cartActions } from './actions/cart';
import { firmActions } from './actions/firm';
import { orderActions } from './actions/orders';
import { shopActions } from './actions/shop';
import { emptyData, loadData, PLACE_KEY } from './data';
import { registerPush } from './push';
import type { ActionCtx, Cart, Data, Store } from './store-types';
import { channelName, supabase } from './supabase';

export type { Session, Store } from './store-types';

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthSession | null>(null);
  const [ready, setReady] = useState(false);
  const [data, setData] = useState<Data>(emptyData);
  const [cart, setCart] = useState<Cart>({});

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setAuth(data.session);
      if (!data.session) setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setAuth(s));
    return () => data.subscription.unsubscribe();
  }, []);

  // Ակնթարթային փոփոխություն (SPEC §87). patch-ը էկրանը փոխում է միանգամից, բեռնումը՝ հետին պլանում։
  // gen. եթե բեռնման ընթացքում տեղային փոփոխություն եղավ, հին պատասխանը չի ջնջում այն (կբեռնվի կրկին)
  const [ctl] = useState(() => {
    let gen = 0;
    let timer: ReturnType<typeof setTimeout> | null = null;
    return {
      gen: () => gen,
      bump: () => void gen++,
      later: (fn: () => void) => {
        if (timer) clearTimeout(timer);
        timer = setTimeout(fn, 400);
      },
    };
  });
  const reload = useCallback(async () => {
    if (!auth) {
      setData(emptyData);
      return;
    }
    const g = ctl.gen();
    const d = await loadData(auth.user.id);
    if (d && g === ctl.gen()) setData(d);
    setReady(true);
  }, [auth, ctl]);
  /** մի քանի իրար հաջորդող կանչ → մեկ բեռնում */
  const sync = useCallback(() => ctl.later(reload), [ctl, reload]);
  const patch = useCallback((fn: (d: Data) => Partial<Data>) => {
    ctl.bump();
    setData((d) => ({ ...d, ...fn(d) }));
  }, [ctl]);

  // առաջին բեռնումը (մուտքից հետո). setState-ը՝ բազայի պատասխանից հետո
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
  }, [reload]);

  useEffect(() => {
    if (auth) registerPush(auth.user.id);
  }, [auth]);

  // Ակնթարթային թարմացում. նոր պատվեր կամ փոփոխություն → վերբեռնել
  useEffect(() => {
    if (!auth) return;
    const ch = supabase
      .channel(channelName('orders-live'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => sync())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'text_orders' }, () => sync())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [auth, sync]);

  const value = useMemo<Store>(() => {
    const s = data.session;
    const me = s?.kind === 'employee' ? data.employees.find((x) => x.id === s.employeeId) : undefined;
    const c: ActionCtx = { ...data, me, cart, setCart, reload, sync, patch };
    return {
      ...data,
      ...orderActions(c),
      ...cartActions(c),
      ...shopActions(c),
      ...firmActions(c),
      ready,
      reload,
      sync,
      patch,
      userEmail: auth?.user.email ?? undefined,
      userId: auth?.user.id,
      signIn: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        // §141. ադմինը արգելափակել է մարդուն
        return error ? (/banned/i.test(error.message) ? '⛔ Ձեր հաշիվը ժամանակավորապես արգելափակված է։ Հարցերի համար՝ գրեք մեզ։' : error.message) : null;
      },
      signOut: async () => {
        setCart({});
        setData(emptyData);
        await supabase.auth.signOut();
      },
      // կոդն ընդունելուց հետո՝ միանգամից բացել այդ ճյուղը/պահեստը (SPEC §94)
      acceptInvite: async (code) => {
        const { data, error } = await supabase.rpc('accept_invite_open', { p_code: code.trim() });
        const r = data as { name: string; place: string | null } | null;
        if (r?.place) await AsyncStorage.setItem(PLACE_KEY, r.place).catch(() => {});
        await reload();
        return error ? { error: error.message } : { firm: r?.name ?? '' };
      },
    };
  }, [data, cart, ready, auth, reload, sync, patch]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
