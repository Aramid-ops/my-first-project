import { useCallback, useEffect, useState } from 'react';

import { supabase } from './supabase';

export const amd = (n: number | null | undefined) => (n == null ? '—' : `${Math.round(Number(n)).toLocaleString('ru-RU').replace(/,/g, ' ')} ֏`);
export const num = (n: number | null | undefined) => (n == null ? '—' : Math.round(Number(n)).toLocaleString('ru-RU'));
export const short = (n: number | null | undefined) => {
  const v = Number(n ?? 0);
  if (Math.abs(v) >= 1e6) return `${(v / 1e6).toFixed(1).replace('.', ',')} մլն`;
  if (Math.abs(v) >= 1e4) return `${Math.round(v / 1e3)} հզ`;
  return num(v);
};
export const date = (s: string | null | undefined) => (s ? new Date(s).toLocaleDateString('hy-AM', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
export const time = (s: string | null | undefined) => (s ? new Date(s).toLocaleString('hy-AM', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
export const hhmm = (s: string) => new Date(s).toLocaleTimeString('hy-AM', { hour: '2-digit', minute: '2-digit' });
export const pct = (a: number, b: number) => (b ? Math.round((100 * (a - b)) / b) : null);

// Ընդհանուր ծանուցում (✓ / սխալ)
type Toast = { text: string; err: boolean } | null;
let setToastGlobal: ((t: Toast) => void) | null = null;
export const bindToast = (f: (t: Toast) => void) => { setToastGlobal = f; };
export const toast = (text: string, err = false) => {
  setToastGlobal?.({ text, err });
  setTimeout(() => setToastGlobal?.(null), err ? 6000 : 2500);
};

/** RPC կանչ. սխալը՝ ծանուցումով */
export async function call<T = unknown>(fn: string, args?: Record<string, unknown>, ok?: string): Promise<T | null> {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) {
    toast(error.message, true);
    return null;
  }
  if (ok) toast(ok);
  return (data ?? true) as T;
}

/** Տվյալ՝ RPC-ից, թարմացմամբ */
export function useRpc<T>(fn: string, args?: Record<string, unknown>, every?: number) {
  const [data, setData] = useState<T | null>(null);
  const key = JSON.stringify(args ?? {});
  const load = useCallback(async () => {
    const { data: d, error } = await supabase.rpc(fn, JSON.parse(key));
    if (error) toast(error.message, true);
    else setData(d as T);
  }, [fn, key]);
  useEffect(() => {
    load();
    if (!every) return;
    const t = setInterval(load, every);
    return () => clearInterval(t);
  }, [load, every]);
  return { data, reload: load };
}
