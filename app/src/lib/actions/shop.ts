// Գնորդի գործողություններ՝ միանալ մատակարարին, տվյալներ, վճարում։
import type { ActionCtx, ShopActions } from '../store-types';
import { supabase } from '../supabase';
import { local, run } from './common';
import { t } from '../i18n';
import { refreshScores } from '../scores';

export function shopActions(c: ActionCtx): ShopActions {
  const shopId = c.session?.kind === 'shop' ? c.session.shopId : null;
  const notShop = async () => t('Մուտք գործեք որպես գնորդ');
  return {
    answerPartnership: (firmId, accept) => run(c, supabase.rpc('answer_partnership', { p_firm: firmId, p_accept: accept })),
    requestJoin: (firmId) => run(c, supabase.rpc('request_join', { p_firm: firmId })),
    // §209. պահելուց հետո՝ ✓-երը (ստուգման քարտը) միանգամից թարմանում են
    updateShop: async (patch) => {
      if (!shopId) return notShop();
      const err = await run(c, supabase.from('shops').update(patch).eq('id', shopId), local('shops', (x) => x.id === shopId, patch));
      if (!err) refreshScores();
      return err;
    },
    sendTextOrder: (firmId, text) => run(c, supabase.rpc('send_text_order', { p_firm: firmId, p_text: text })),
    markPaid: (firmId, amount, note, method, receiptPath, shop) =>
      shop ?? shopId
        ? run(c, supabase.from('payments').insert({ shop_id: shop ?? shopId, firm_id: firmId, amount, note: note || null, method, receipt_path: receiptPath ?? null }))
        : notShop(),
  };
}
