// SPEC §143. 📷 Ապրանքի նկարի ֆոնի ավտոմատ ստուգում։ Հավելվածը նկարը բեռնում է media/firm/<firmId>/…, հետո կանչում է այս ֆունկցիան։
// Նայում ենք նկարի եզրերին. եթե strict_pct%-ը մեկ գույն է (և bg-ի պահանջով՝ բաց/սպիտակ), ֆոնը ճիշտ է։
// Կարգավորումները՝ platform_settings.photo (ադմինը փոխում է)։ mode = reject՝ սխալ նկարը ջնջվում է։
import { createClient } from 'npm:@supabase/supabase-js@2';
import { decode, Image } from 'https://deno.land/x/imagescript@1.3.0/mod.ts';

type Cfg = { on: boolean; strict_pct: number; bg: 'any' | 'light' | 'white'; min_px: number; square: boolean; mode: 'reject' | 'warn' };
const DEF: Cfg = { on: true, strict_pct: 80, bg: 'any', min_px: 600, square: false, mode: 'reject' };
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

/** Եզրերի գերիշխող գույնը և դրա բաժինը (0–1) */
function border(img: Image) {
  const s = img.resize(64, Image.RESIZE_AUTO);
  const { width: w, height: h, bitmap: b } = s;
  const band = 3;
  const px: [number, number, number][] = [];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (x >= band && x < w - band && y >= band && y < h - band) continue;
      const i = (y * w + x) * 4;
      px.push([b[i], b[i + 1], b[i + 2]]);
    }
  }
  const bins = new Map<number, number>();
  for (const [r, g, bl] of px) {
    const k = ((r >> 5) << 6) | ((g >> 5) << 3) | (bl >> 5);
    bins.set(k, (bins.get(k) ?? 0) + 1);
  }
  const top = [...bins.entries()].sort((a, z) => z[1] - a[1])[0][0];
  const inTop = px.filter(([r, g, bl]) => (((r >> 5) << 6) | ((g >> 5) << 3) | (bl >> 5)) === top);
  const mean = [0, 1, 2].map((c) => inTop.reduce((s2, p) => s2 + p[c], 0) / inTop.length);
  const near = px.filter((p) => Math.hypot(p[0] - mean[0], p[1] - mean[1], p[2] - mean[2]) < 48).length;
  return { share: near / px.length, color: mean };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const url = Deno.env.get('SUPABASE_URL')!;
  const user = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } });
  const { data: { user: u } } = await user.auth.getUser();
  if (!u) return json({ error: 'Մուտք գործեք' }, 401);

  const { path } = await req.json().catch(() => ({ path: null }));
  if (typeof path !== 'string' || !/^firm\/[0-9a-f-]{36}\/[\w.-]+$/.test(path)) return json({ error: 'Սխալ նկար' }, 400);
  // ստուգումները՝ մարդու իրավունքներով (RLS), ջնջումը՝ ծառայողական բանալիով
  const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const firmId = path.split('/')[1];
  const { data: emp } = await user.from('employees').select('id').eq('user_id', u.id).eq('firm_id', firmId).eq('active', true).limit(1);
  if (!emp?.length) return json({ error: 'Հասանելի չէ' }, 403);

  const { data: s } = await user.from('platform_settings').select('value').eq('key', 'photo').maybeSingle();
  const cfg: Cfg = { ...DEF, ...((s?.value ?? {}) as Partial<Cfg>) };
  if (!cfg.on) return json({ ok: true, cfg });

  const { data: file, error } = await user.storage.from('media').download(path);
  if (error || !file) return json({ error: 'Նկարը չգտնվեց' }, 404);
  let reason: 'small' | 'mixed' | 'color' | 'format' | null = null;
  try {
    const img = await decode(new Uint8Array(await file.arrayBuffer()));
    if (!(img instanceof Image)) reason = 'format';
    else if (Math.min(img.width, img.height) < cfg.min_px) reason = 'small';
    else {
      const { share, color: [r, g, b] } = border(img);
      const lum = 0.299 * r + 0.587 * g + 0.114 * b;
      const sat = Math.max(r, g, b) - Math.min(r, g, b);
      if (share * 100 < cfg.strict_pct) reason = 'mixed';
      else if (cfg.bg === 'light' && !(lum >= 170 && sat <= 60)) reason = 'color';
      else if (cfg.bg === 'white' && !(lum >= 215 && sat <= 35)) reason = 'color';
    }
  } catch {
    reason = 'format';
  }
  if (reason && cfg.mode === 'reject') {
    const { data: gone } = await user.storage.from('media').remove([path]);
    if (!gone?.length) await admin.storage.from('media').remove([path]);
  }
  return json({ ok: !reason, reason, cfg });
});
