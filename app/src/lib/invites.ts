// SPEC §84. Հրավերի կոդով միանալ. ընդունելուց հետո բացվում է այն տեղը, ուր միացավ։
import AsyncStorage from '@react-native-async-storage/async-storage';

import { PLACE_KEY } from './data';
import { supabase } from './supabase';

/** Հրավերի հղումով եկած, բայց դեռ մուտք չգործած մարդու կոդը (մուտքից հետո՝ ինքնաբերաբար միանում է) */
export const INVITE_KEY = 'matakarar.invite';

/** join_by_code-ի պատասխանը */
export type JoinInfo = { kind: 'firm' | 'business'; name: string; title: string; role: string; place_id?: string | null; place?: string | null; warehouse?: boolean };

/** Ո՞ր տեղը բացել միանալուց հետո (PLACE_KEY). ճյուղ/պահեստ՝ իր id-ն, ֆիրմա՝ 'firm', հաշվետար/պահեստապետ՝ 'biz' */
export const placeFor = (j: JoinInfo) => (j.kind === 'firm' ? 'firm' : j.place_id ?? 'biz');

/** Կոդով միանալ և ընտրել նոր տեղը. վերադարձնում է սխալի տեքստը կամ JoinInfo */
export async function joinByCode(code: string): Promise<{ info?: JoinInfo; error?: string }> {
  const { data, error } = await supabase.rpc('join_by_code', { p_code: code.trim() });
  if (error) return { error: error.message };
  const info = data as JoinInfo;
  await AsyncStorage.setItem(PLACE_KEY, placeFor(info));
  return { info };
}

/** Հաջողության հաղորդագրություն՝ տեղի անունով */
export const joinedText = (j: JoinInfo) => `✓ Դուք միացաք՝ ${j.title}`;
