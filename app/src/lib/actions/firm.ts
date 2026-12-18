// Ֆիրմայի կառավարում՝ ապրանքներ, աշխատողներ, գնորդների պայմաններ, գծեր, խմբեր։
import type { ActionCtx, FirmActions } from '../store-types';
import { supabase } from '../supabase';
import { local, run } from './common';
import { t } from '../i18n';

export function firmActions(c: ActionCtx): FirmActions {
  const link = (shopId: string, firmId: string, patch: Record<string, unknown>) =>
    run(c, supabase.from('shop_firm_links').update(patch).eq('shop_id', shopId).eq('firm_id', firmId), local('links', (l) => l.shopId === shopId && l.firmId === firmId, patch));
  const line = (lineId: string, patch: Record<string, unknown>) => run(c, supabase.from('lines').update(patch).eq('id', lineId), local('lines', (l) => l.id === lineId, patch));

  return {
    saveProduct: (p) => {
      const row = {
        firm_id: p.firmId,
        name: p.name,
        unit: p.unit,
        pack_note: p.packNote || null,
        price: p.price,
        min_qty: p.minQty,
        step: p.step,
        weighed: !!p.weighed,
        in_stock: p.inStock ?? true,
        image_url: p.imageUrl || null,
        // ձեռքով ընտրված կատեգորիա, թե ավտոմատ
        ...(p.categoryAuto === false ? { category: p.category, category_auto: false } : { category_auto: true }),
      };
      return p.id ? run(c, supabase.from('products').update(row).eq('id', p.id), local('products', (x) => x.id === p.id, row)) : run(c, supabase.from('products').insert(row));
    },
    inviteEmployee: async (name, role, department, phone) => {
      const { data, error } = await supabase.rpc('invite_employee', { p_name: name, p_role: role, p_department: department, p_phone: phone });
      c.sync();
      return error ? { error: error.message } : { code: data as string };
    },
    updateFirm: async (patch) => (c.me ? run(c, supabase.from('firms').update(patch).eq('id', c.me.firmId), local('firms', (x) => x.id === c.me!.firmId, patch)) : 'Միայն ղեկավարը'),
    acceptRequest: async (shopId, lineId) => {
      const me = c.me;
      if (!me) return t('Մուտք գործեք որպես աշխատող');
      const current = c.links.find((l) => l.shopId === shopId && l.firmId === me.firmId);
      const managerId = me.role === 'manager' ? me.id : current?.managerId;
      if (!managerId) return t('Ընտրեք մենեջեր');
      return link(shopId, me.firmId, { status: 'active', manager_id: managerId, line_id: lineId });
    },
    confirmPayment: (paymentId) => run(c, supabase.from('payments').update({ confirmed_at: new Date().toISOString() }).eq('id', paymentId), local('payments', (x) => x.id === paymentId, { confirmed: true, confirmedAt: new Date().toISOString() })),
    setLinkTerms: (shopId, firmId, discountPct, creditLimit, paymentDays, returnDays, blockOverLimit) =>
      link(shopId, firmId, { discount_pct: discountPct, credit_limit: creditLimit, payment_days: paymentDays, ...(returnDays !== undefined ? { return_days: returnDays } : {}),
        ...(blockOverLimit !== undefined ? { block_over_limit: blockOverLimit } : {}) }),
    setLinkLine: (shopId, firmId, lineId) => link(shopId, firmId, { line_id: lineId }),
    setLinkManager: (shopId, firmId, managerId) => link(shopId, firmId, { manager_id: managerId }),
    setLinkBlocked: async (shopId, firmId, blocked, reason) => {
      // պատճառը՝ առանձին աղյուսակում, որ գնորդը չտեսնի
      const note = blocked
        ? await supabase.from('link_block_notes').upsert({ shop_id: shopId, firm_id: firmId, reason: reason ?? '' })
        : await supabase.from('link_block_notes').delete().eq('shop_id', shopId).eq('firm_id', firmId);
      if (note.error) return note.error.message;
      return link(shopId, firmId, { blocked });
    },
    offerPartnership: (shopId) => run(c, supabase.rpc('offer_partnership', { p_shop: shopId })),
    setLineDriver: (lineId, driverId) => line(lineId, { driver_id: driverId }),
    setLineCutoff: (lineId, cutoff) => line(lineId, { order_cutoff: cutoff }),
    setLineReminder: (lineId, minutes) => line(lineId, { reminder_minutes: minutes }),
    forwardPayment: (paymentId, to) => run(c, supabase.rpc('forward_payment', { p_payment: paymentId, p_to: to })),
    markVerificationPaid: () => run(c, supabase.rpc('mark_verification_paid')),
    finishTextOrder: (id) => run(c, supabase.rpc('finish_text_order', { p_id: id })),
  };
}
