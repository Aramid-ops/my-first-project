// SPEC §89. AI Հետախույզ. Claude-ը գտնում է խանութներ և առաջարկում ≤8-ը։
// Ինքը ոչինչ չի ուղարկում. «✓ Ուղարկել»-ը սեղմում է օգտատերը (offer_partnership, օրական 8)։
// Բոլոր կանչերը՝ օգտատիրոջ JWT-ով, այսինքն միայն նրա իրավունքներով (RLS)։
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js@2';

const MAX_SHOPS = 8;
const MAX_TURNS = 6;

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

type Shop = { id: string; name: string; district: string | null; distance_km: number | null; is_client: boolean; qty_band?: string | null; unit?: string | null; last_band?: string | null; price_status?: string | null };

const SYSTEM = `You are "Scout", an assistant for a food/goods supplier in Armenia using the Matakarar app.
Goal: find shops, restaurants and cafes that are good candidates to become this supplier's clients.
Tools: find_buyers(product) shows who buys a product (monthly volume band, how they compare to this supplier's price); shop_list(district) lists all shops.
Rules:
- Pick at most ${MAX_SHOPS} shops. Never pick a shop where is_client is true.
- Prefer: price_status "pricier" (they pay more than our price), larger volume, closer distance, recent purchases.
- When done, call suggest exactly once with the chosen shops and a short reason for each, in Armenian.
- Reply text in Armenian, one or two short sentences. You cannot send offers yourself; the user confirms.`;

const tools: Anthropic.Tool[] = [
  {
    name: 'find_buyers',
    description: 'Shops that bought a product in the last 90 days. Returns id, name, district, distance_km, is_client, qty_band (monthly volume band), unit, last_band (when last bought), price_status (none | mine | cheaper | pricier | same, compared with our price).',
    input_schema: { type: 'object', properties: { product: { type: 'string', description: 'Product or category in Armenian, e.g. «ձու», «միս»' } }, required: ['product'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'shop_list',
    description: 'All listed shops, restaurants and cafes, optionally in one Yerevan district. Returns id, name, district, distance_km, is_client.',
    input_schema: { type: 'object', properties: { district: { type: 'string', description: 'District name in Armenian, or empty for all' } }, required: ['district'], additionalProperties: false },
    strict: true,
  },
  {
    name: 'suggest',
    description: `Final answer: the chosen shops (at most ${MAX_SHOPS}) with a short reason in Armenian for each.`,
    input_schema: {
      type: 'object',
      properties: {
        shops: {
          type: 'array',
          items: { type: 'object', properties: { id: { type: 'string' }, reason: { type: 'string' } }, required: ['id', 'reason'], additionalProperties: false },
        },
      },
      required: ['shops'],
      additionalProperties: false,
    },
    strict: true,
  },
];

/** Կարճ տեսք Claude-ի համար (հեռախոս/հասցե չի ուղարկվում) */
const brief = (rows: Shop[], limit: number) =>
  rows.slice(0, limit).map(({ id, name, district, distance_km, is_client, qty_band, unit, last_band, price_status }) =>
    ({ id, name, district, distance_km, is_client, qty_band, unit, last_band, price_status }));

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return json({ status: 'soon' });

  const auth = req.headers.get('Authorization') ?? '';
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false },
  });

  // թույլտվություն + օրական սահման (բազայում)
  const take = await db.rpc('ai_scout_take');
  if (take.error) return json({ status: 'error', error: take.error.message });

  const body = await req.json().catch(() => ({}));
  const goal = String(body?.goal ?? '').slice(0, 300).trim() || 'Գտիր ինձ համար լավագույն նոր հաճախորդներին';

  const seen = new Map<string, Shop>();
  const run = async (name: string, input: Record<string, unknown>): Promise<string> => {
    if (name === 'find_buyers') {
      const { data, error } = await db.rpc('shop_demand', { q: String(input.product ?? '') });
      if (error) return `Սխալ: ${error.message}`;
      const rows = (data ?? []) as Shop[];
      rows.forEach((r) => seen.set(r.id, r));
      return JSON.stringify(brief(rows, 40));
    }
    if (name === 'shop_list') {
      const { data, error } = await db.rpc('shop_directory');
      if (error) return `Սխալ: ${error.message}`;
      const d = String(input.district ?? '').trim();
      const rows = ((data ?? []) as Shop[]).filter((r) => !d || r.district === d);
      rows.forEach((r) => seen.set(r.id, r));
      return JSON.stringify(brief(rows, 60));
    }
    return 'Անհայտ գործիք';
  };

  const client = new Anthropic({ apiKey: key });
  const messages: Anthropic.Beta.BetaMessageParam[] = [{ role: 'user', content: goal }];
  let text = '';
  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const res = await client.beta.messages.create({
        model: 'claude-opus-5-5',
        max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'],
        // @ts-ignore: նոր պարամետր (հրաժարվելու դեպքում՝ այլ մոդել)
        fallbacks: 'default',
        system: SYSTEM,
        tools,
        messages,
      });
      text = res.content.filter((b) => b.type === 'text').map((b) => (b as { text: string }).text).join('\n').trim() || text;
      if (res.stop_reason === 'refusal') return json({ status: 'error', error: 'AI-ը չկարողացավ պատասխանել' });
      if (res.stop_reason !== 'tool_use') break;

      const uses = res.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === 'tool_use');
      const pick = uses.find((u) => u.name === 'suggest');
      if (pick) {
        // միայն իրական, դեռ ոչ հաճախորդ խանութներ, առավելագույնը 8
        const list = ((pick.input as { shops?: { id: string; reason: string }[] }).shops ?? [])
          .filter((s, i, a) => seen.has(s.id) && !seen.get(s.id)!.is_client && a.findIndex((x) => x.id === s.id) === i)
          .slice(0, MAX_SHOPS)
          .map((s) => ({ id: s.id, name: seen.get(s.id)!.name, district: seen.get(s.id)!.district, reason: String(s.reason).slice(0, 200) }));
        return json({ status: 'ok', text, shops: list, left: take.data });
      }
      messages.push({ role: 'assistant', content: res.content });
      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const u of uses) results.push({ type: 'tool_result', tool_use_id: u.id, content: await run(u.name, u.input as Record<string, unknown>) });
      messages.push({ role: 'user', content: results });
    }
  } catch (e) {
    console.error('ai-scout', e);
    return json({ status: 'error', error: 'AI-ը հիմա հասանելի չէ. փորձեք ավելի ուշ' });
  }
  return json({ status: 'ok', text, shops: [], left: take.data });
});
