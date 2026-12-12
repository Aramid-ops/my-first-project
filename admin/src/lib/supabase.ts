import { createClient } from '@supabase/supabase-js';

// Հանրային (publishable) բանալին՝ նույնը, ինչ հավելվածում։ Ադմինի տվյալները բազան տալիս է միայն
// platform_admins-ին՝ հեռախոսի կոդից հետո (aal2), տե՛ս supabase/migrations/0500_admin_app.sql։
const url = import.meta.env.VITE_SUPABASE_URL ?? 'https://wtramatlfdxbxakaoyyq.supabase.co';
const key = import.meta.env.VITE_SUPABASE_KEY ?? 'sb_publishable_kcWRtnp3028fKymmlOdMwg_RQxm84A2';

export const supabase = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'matakarar-admin' } });
