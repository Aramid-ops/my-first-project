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
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

import { cartActions } from './actions/cart';
import { firmActions } from './actions/firm';
import { orderActions } from './actions/orders';
import { shopActions } from './actions/shop';
import { emptyData, loadData } from './data';
import { INVITE_KEY, joinByCode } from './invites';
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

  const reload = useCallback(async () => {
    if (!auth) {
      setData(emptyData);
      return;
    }
    const d = await loadData(auth.user.id);
    if (d) setData(d);
    setReady(true);
  }, [auth]);

  useEffect(() => {
    reload();
  }, [reload]);

  /** Ակնթարթային փոփոխություն էկրանին (SPEC §87) */
  const patch = useCallback<Store['patch']>((f) => setData((d) => ({ ...d, ...f(d) })), []);

  useEffect(() => {
    if (auth) registerPush(auth.user.id);
  }, [auth]);

  // SPEC §84.6. Հրավերի հղումով եկավ, հետո գրանցվեց/մուտք գործեց → միանում է ինքնաբերաբար
  useEffect(() => {
    if (!auth) return;
    AsyncStorage.getItem(INVITE_KEY).then(async (code) => {
      if (!code) return;
      await AsyncStorage.removeItem(INVITE_KEY);
      const r = await joinByCode(code);
      if (r.info) reload();
      // չստացվեց՝ ցույց տալ պատճառը (էջը նորից կփորձի և կգրի սխալը)
      else router.push(`/join?code=${encodeURIComponent(code)}`);
    });
  }, [auth, reload]);

  // Ակնթարթային թարմացում. նոր պատվեր կամ փոփոխություն → վերբեռնել
  useEffect(() => {
    if (!auth) return;
    const ch = supabase
      .channel(channelName('orders-live'))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => reload())
      .on('postgres_changes', { event: '*', schema: 'public', table: 'text_orders' }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [auth, reload]);

  const value = useMemo<Store>(() => {
    const s = data.session;
    const me = s?.kind === 'employee' ? data.employees.find((x) => x.id === s.employeeId) : undefined;
    const c: ActionCtx = { ...data, me, cart, setCart, reload, patch };
    return {
      ...data,
      ...orderActions(c),
      ...cartActions(c),
      ...shopActions(c),
      ...firmActions(c),
      ready,
      reload,
      patch,
      userEmail: auth?.user.email ?? undefined,
      signIn: async (email, password) => {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        return error ? error.message : null;
      },
      signOut: async () => {
        setCart({});
        setData(emptyData);
        await supabase.auth.signOut();
      },
      joinByCode: async (code) => {
        const r = await joinByCode(code);
        if (r.info) await reload();
        return r;
      },
    };
  }, [data, cart, ready, auth, reload, patch]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('useStore must be used inside StoreProvider');
  return s;
}
