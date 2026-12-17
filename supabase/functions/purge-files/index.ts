// SPEC §180. Գիշերային մաքրում. ջնջում է storage_purge հերթի նկարները (media bucket)։
// Կանչում է cron-ը (0161)։ Ուրիշ ոչինչ չի անում, դրա համար JWT պետք չէ։
import { createClient } from 'jsr:@supabase/supabase-js@2';

Deno.serve(async () => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let done = 0;
  for (let i = 0; i < 10; i++) {
    const { data, error } = await db.from('storage_purge').select('path').limit(500);
    if (error) return new Response(error.message, { status: 500 });
    const paths = (data ?? []).map((r) => r.path as string);
    if (!paths.length) break;
    const rm = await db.storage.from('media').remove(paths);
    if (rm.error) return new Response(rm.error.message, { status: 500 });
    await db.from('storage_purge').delete().in('path', paths);
    done += paths.length;
  }
  return Response.json({ deleted: done });
});
