// Ֆիրմայի կառավարում՝ ապրանքներ, աշխատողներ, խանութների պայմաններ, գծեր, խմբեր։
import type { ShopFirmLink } from '../types';
import type { ActionCtx, FirmActions, LinePatch } from '../store-types';
import { supabase } from '../supabase';
import { optimistic, run } from './common';

/** Գծի դաշտերը → բազայի սյուներ */
const lineCols: Record<keyof LinePatch, string> = {
  name: 'name', deliveryDays: 'delivery_days', driverId: 'driver_id', orderCutoff: 'order_cutoff', reminderMinutes: 'reminder_minutes',
};

export function firmActions(c: ActionCtx): FirmActions {
  const linkQ = (shopId: string, firmId: string, patch: Record<string, unknown>) =>
    supabase.from('shop_firm_links').update(patch).eq('shop_id', shopId).eq('firm_id', firmId);
  const link = (shopId: string, firmId: string, patch: Record<string, unknown>) => run(c, linkQ(shopId, firmId, patch));
  /** Կապի պարզ դաշտեր՝ ակնթարթորեն (SPEC §87) */
  const linkNow = (shopId: string, firmId: string, local: Partial<ShopFirmLink>, patch: Record<string, unknown>) =>
    optimistic(c, (d) => ({ links: d.links.map((l) => (l.shopId === shopId && l.firmId === firmId ? { ...l, ...local } : l)) }), linkQ(shopId, firmId, patch));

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
      return run(c, p.id ? supabase.from('products').update(row).eq('id', p.id) : supabase.from('products').insert(row));
    },
    inviteEmployee: async (name, role, department, phone) => {
      const { data, error } = await supabase.rpc('invite_employee', { p_name: name, p_role: role, p_department: department, p_phone: phone });
      await c.reload();
      return error ? { error: error.message } : { code: data as string };
    },
    updateFirm: async (patch) => (c.me ? run(c, supabase.from('firms').update(patch).eq('id', c.me.firmId)) : 'Միայն ղեկավարը'),
    acceptRequest: async (shopId, lineId) => {
      const me = c.me;
      if (!me) return 'Մուտք գործեք որպես աշխատող';
      const current = c.links.find((l) => l.shopId === shopId && l.firmId === me.firmId);
      const managerId = me.role === 'manager' ? me.id : current?.managerId;
      if (!managerId) return 'Ընտրեք մենեջեր';
      return link(shopId, me.firmId, { status: 'active', manager_id: managerId, line_id: lineId });
    },
    confirmPayment: (paymentId) => run(c, supabase.from('payments').update({ confirmed_at: new Date().toISOString() }).eq('id', paymentId)),
    setLinkTerms: (shopId, firmId, discountPct, creditLimit, paymentDays, returnDays, blockOverLimit) =>
      linkNow(
        shopId,
        firmId,
        { discountPct, creditLimit: creditLimit ?? undefined, paymentDays: paymentDays ?? undefined,
          ...(returnDays !== undefined ? { returnDays: returnDays ?? undefined } : {}), ...(blockOverLimit !== undefined ? { blockOverLimit } : {}) },
        { discount_pct: discountPct, credit_limit: creditLimit, payment_days: paymentDays, ...(returnDays !== undefined ? { return_days: returnDays } : {}),
          ...(blockOverLimit !== undefined ? { block_over_limit: blockOverLimit } : {}) },
      ),
    setLinkLine: (shopId, firmId, lineId) => linkNow(shopId, firmId, { lineId: lineId ?? undefined }, { line_id: lineId }),
    setLinkManager: (shopId, firmId, managerId) => linkNow(shopId, firmId, { managerId }, { manager_id: managerId }),
    setLinkBlocked: async (shopId, firmId, blocked, reason) => {
      // պատճառը՝ առանձին աղյուսակում, որ խանութը չտեսնի
      const note = blocked
        ? await supabase.from('link_block_notes').upsert({ shop_id: shopId, firm_id: firmId, reason: reason ?? '' })
        : await supabase.from('link_block_notes').delete().eq('shop_id', shopId).eq('firm_id', firmId);
      if (note.error) return note.error.message;
      return link(shopId, firmId, { blocked });
    },
    offerPartnership: (shopId) => run(c, supabase.rpc('offer_partnership', { p_shop: shopId })),
    updateLine: (lineId, patch) => {
      const row = Object.fromEntries(Object.entries(patch).map(([k, v]) => [lineCols[k as keyof LinePatch], v ?? null]));
      return optimistic(c, (d) => ({ lines: d.lines.map((l) => (l.id === lineId ? { ...l, ...patch } : l)) }), supabase.from('lines').update(row).eq('id', lineId));
    },
    setLineCrew: (lineId, employeeId, on) =>
      optimistic(
        c,
        (d) => ({ lines: d.lines.map((l) => (l.id === lineId ? { ...l, crew: on ? [...l.crew, employeeId] : l.crew.filter((x) => x !== employeeId) } : l)) }),
        supabase.rpc('set_line_crew', { p_line: lineId, p_employee: employeeId, p_on: on }),
      ),
    forwardPayment: (paymentId, to) => run(c, supabase.rpc('forward_payment', { p_payment: paymentId, p_to: to })),
    markVerificationPaid: () => run(c, supabase.rpc('mark_verification_paid')),
    finishTextOrder: (id) => run(c, supabase.rpc('finish_text_order', { p_id: id })),
  };
}
