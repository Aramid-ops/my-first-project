// Նկարներ. ընտրել հեռախոսից → բեռնել Supabase Storage (media) → հանրային հղում
import * as ImagePicker from 'expo-image-picker';

import { supabase } from './supabase';
import { t } from './i18n';

/** `folder`՝ «firm/<firmId>» կամ «shop/<shopId>» (թույլտվությունները՝ բազայում) */
export async function pickAndUpload(folder: string): Promise<{ url?: string; error?: string }> {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, allowsEditing: true });
  if (res.canceled || !res.assets?.[0]) return {};
  const a = res.assets[0];
  const ext = (a.mimeType?.split('/')[1] ?? 'jpg').replace('jpeg', 'jpg');
  const path = `${folder}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const body = await (await fetch(a.uri)).arrayBuffer();
  const { error } = await supabase.storage.from('media').upload(path, body, { contentType: a.mimeType ?? 'image/jpeg' });
  if (error) return { error: error.message };
  return { url: supabase.storage.from('media').getPublicUrl(path).data.publicUrl };
}

type PhotoCfg = { on: boolean; strict_pct: number; bg: 'any' | 'light' | 'white'; min_px: number; square: boolean; mode: 'reject' | 'warn' };

function photoMsg(reason: string, cfg: PhotoCfg): string {
  if (reason === 'small') return t('⚠️ Նկարը շատ փոքր է։ Պետք է առնվազն {n}×{n} պիքսել։', { n: cfg.min_px });
  if (reason === 'color') return cfg.bg === 'white' ? t('⚠️ Ֆոնը պետք է սպիտակ լինի։ Նկարեք ապրանքը սպիտակ թղթի կամ պատի մոտ։') : t('⚠️ Ֆոնը պետք է բաց գույնի լինի (սպիտակ, մոխրագույն, բեժ)։');
  if (reason === 'format') return t('⚠️ Նկարը չի ճանաչվում։ Ընտրեք JPG կամ PNG նկար։');
  return t('⚠️ Ֆոնը խառն է։ Նկարեք ապրանքը սպիտակ կամ միագույն ֆոնի վրա (օր.՝ սպիտակ թղթի կամ պատի մոտ)։');
}

/**
 * §143. Ապրանքի նկար՝ ֆոնի ավտոմատ ստուգումով (photo-check ֆունկցիա, պարամետրերը՝ platform_settings.photo)։
 * reject՝ նկարը չի ընդունվում (`error`), warn՝ ընդունվում է զգուշացումով (`warn`)։
 */
export async function pickProductPhoto(firmId: string): Promise<{ url?: string; error?: string; warn?: string }> {
  const { data } = await supabase.from('platform_settings').select('value').eq('key', 'photo').maybeSingle();
  const cfg = data?.value as PhotoCfg | undefined;
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6, allowsEditing: true, aspect: cfg?.square ? [1, 1] : undefined });
  if (res.canceled || !res.assets?.[0]) return {};
  const a = res.assets[0];
  const ext = (a.mimeType?.split('/')[1] ?? 'jpg').replace('jpeg', 'jpg');
  const path = `firm/${firmId}/p/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const body = await (await fetch(a.uri)).arrayBuffer();
  const { error } = await supabase.storage.from('media').upload(path, body, { contentType: a.mimeType ?? 'image/jpeg' });
  if (error) return { error: error.message };
  const url = supabase.storage.from('media').getPublicUrl(path).data.publicUrl;
  if (!cfg?.on) return { url };
  const chk = await supabase.functions.invoke('photo-check', { body: { path } });
  const r = chk.data as { ok?: boolean; reason?: string } | null;
  if (chk.error || !r || r.ok || !r.reason) return { url }; // ստուգումը չաշխատեց՝ չենք խանգարում
  return cfg.mode === 'reject' ? { error: photoMsg(r.reason, cfg) } : { url, warn: photoMsg(r.reason, cfg) };
}

/**
 * Փակ փաստաթղթեր (նույնականացում). պահվում են «kyc» փակ պահոցում՝ <user_id>/... պանակում։
 * Վերադարձնում է պահոցի ուղին (հանրային հղում ՉԿԱ)։
 */
export async function pickPrivateDoc(
  userId: string,
  name: string,
  source: 'camera' | 'library',
  bucket: 'kyc' | 'receipts' = 'kyc', // receipts՝ վճարման չեկեր, պանակը՝ գնորդի id
): Promise<{ path?: string; previewUri?: string; error?: string }> {
  if (source === 'camera') {
    const p = await ImagePicker.requestCameraPermissionsAsync();
    if (!p.granted) return { error: t('Թույլ տվեք տեսախցիկի օգտագործումը') };
  }
  const opts = { mediaTypes: ['images'] as ImagePicker.MediaType[], quality: 0.7 };
  const res = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (res.canceled || !res.assets?.[0]) return {};
  const a = res.assets[0];
  const path = `${userId}/${name}-${Date.now()}.jpg`;
  const body = await (await fetch(a.uri)).arrayBuffer();
  const { error } = await supabase.storage.from(bucket).upload(path, body, { contentType: a.mimeType ?? 'image/jpeg' });
  return error ? { error: error.message } : { path, previewUri: a.uri };
}
