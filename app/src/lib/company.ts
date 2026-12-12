// «Մատակարար»-ի ռեկվիզիտները (բանկային փոխանցման համար)։ Լրացնում է ադմինը՝ platform_settings, key = 'company' (SPEC §137, §144)
import { useEffect, useState } from 'react';

import { supabase } from './supabase';

export type Company = { name: string; tax_id: string; bank: string; account: string; phone: string; email: string };
const empty: Company = { name: '«Մատակարար» ՍՊԸ', tax_id: '', bank: '', account: '', phone: '', email: '' };

/** `ready`՝ բանկն ու հաշիվը լրացված են (մինչ այդ՝ «շուտով կավելացվեն») */
export function useCompany(): Company & { ready: boolean } {
  const [c, setC] = useState<Company>(empty);
  useEffect(() => {
    let live = true;
    supabase.from('platform_settings').select('value').eq('key', 'company').maybeSingle().then(({ data }) => {
      if (live && data?.value) setC({ ...empty, ...(data.value as Partial<Company>) });
    });
    return () => {
      live = false;
    };
  }, []);
  return { ...c, ready: !!c.bank.trim() && !!c.account.trim() };
}
