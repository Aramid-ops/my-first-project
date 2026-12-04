// SPEC §73. 📣 Վճարովի գովազդի կարգավորումները (ադմինը փոխում է ⚙️-ում)
import { useEffect, useState } from 'react';

import { company } from '@/lib/company';
import { supabase } from '@/lib/supabase';

export type AdSettings = { activation_fee: number; tax_pct: number; days_7: number; days_14: number; days_30: number };
export const AD_DAYS = [7, 14, 30] as const;
export const adDefaults: AdSettings = { activation_fee: company.fee, tax_pct: 0, days_7: 0, days_14: 0, days_30: 0 };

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
