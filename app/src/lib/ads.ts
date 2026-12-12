// SPEC §73, §140. 📣 Գովազդի կարգավորումները (ադմինը փոխում է). view_price՝ մեկ դիտում, push_price՝ մեկ ծանուցում
import { useEffect, useState } from 'react';

import { company } from '@/lib/company';
import { supabase } from '@/lib/supabase';

export type AdSettings = { activation_fee: number; tax_pct: number; view_price: number; push_price: number };
export const adDefaults: AdSettings = { activation_fee: company.fee, tax_pct: 0, view_price: 0, push_price: 0 };

export function useAdSettings(): AdSettings {
  const [s, setS] = useState<AdSettings>(adDefaults);
  useEffect(() => {
    let live = true;
    supabase.from('platform_settings').select('value').eq('key', 'ads').maybeSingle().then(({ data }) => {
      if (live && data?.value) setS({ ...adDefaults, ...(data.value as Partial<AdSettings>) });
    });
    return () => {
      live = false;
    };
  }, []);
  return s;
}

/** Բալանսին նստող գումարը՝ հարկը հանած */
export const netOf = (gross: number, taxPct: number) => Math.round((gross * (100 - taxPct)) / 100);
