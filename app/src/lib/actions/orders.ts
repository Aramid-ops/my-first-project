// Պատվերների ընթացքը՝ ընդունել, փոխանցել, առաքել, վերադարձնել։
import { isLoader } from '../flow';
import { deliveryLabel, nextDeliveryDate, toISODate } from '../rules';
import type { ActionCtx, OrderActions } from '../store-types';
import { supabase } from '../supabase';
import { addEvent, local, run } from './common';
import { t } from '../i18n';

export function orderActions(c: ActionCtx): OrderActions {
  const lineOf = (lineId?: string) => c.lines.find((x) => x.id === lineId);
  // էկրանը՝ միանգամից, սերվերը՝ հետին պլանում (SPEC §87)
  const move = async (orderId: string, patch: Record<string, unknown>, text: string) => {
    c.patch(local('orders', (o) => o.id === orderId, patch));
    const { error } = await supabase.from('orders').update(patch).eq('id', orderId);
    if (!error) await addEvent(orderId, text);
    if (error) await c.reload();
    else c.sync();
    return error?.message ?? null;
  };

  return {
    setStatus: (orderId, status) => move(orderId, { status }, status === 'delivered' ? 'Առաքեց' : 'Մեկնեց'),
    packOrder: (orderId) => run(c, supabase.rpc('pack_order', { p_order: orderId })),
    reviewPack: (orderId, accept, note) => run(c, supabase.rpc('review_pack', { p_order: orderId, p_accept: accept, p_note: note ?? null })),
    setInvoice: (orderId, num) => move(orderId, { invoice_number: num || null }, `Ֆակտուրա № ${num}`),
    accept: async (orderId) => {
      await move(orderId, { status: 'accepted' }, 'Ընդունեց');
    },
    returnOrder: async (orderId, reason) => {
      await move(orderId, { status: 'returned' }, `Վերադարձրեց. ${reason}`);
    },
    forward: async (orderId, to) => {
      const target = c.employees.find((x) => x.id === to);
      const order = c.orders.find((x) => x.id === orderId);
      // Վարորդին/առաքիչին փոխանցելիս գլխավորը փոխվում է, գծի խումբը մնում է (SPEC §70)։ Բանվորը՝ միայն ավելանում է խմբին (§127)
      const loader = isLoader(target);
      const crew = [to, ...(order?.crew ?? []).filter((x) => x !== to && (loader || x !== order?.driverId))];
      const patch = target?.role !== 'driver' ? { status: 'preparing', assignee_id: to, recipients: [] }
        : loader ? { status: 'preparing', crew } : { status: 'preparing', assignee_id: to, driver_id: to, crew, recipients: [] };
      await move(orderId, patch, `Փոխանցեց → ${target?.name ?? ''}`);
    },
    placeOrderForShop: async (shopId, items) => {
      if (!c.me) return t('Մուտք գործեք որպես մենեջեր');
      const link = c.links.find((l) => l.shopId === shopId && l.firmId === c.me!.firmId);
      return run(
        c,
        supabase.rpc('place_order_for_shop', {
          p_shop: shopId,
          p_firm: c.me.firmId,
          p_delivery: toISODate(nextDeliveryDate(link?.deliveryDays ?? [], new Date(), lineOf(link?.lineId)?.orderCutoff)),
          p_items: items.map((x) => ({ product_id: x.productId, qty: x.qty })),
        }),
      );
    },
    reportIssue: (orderId, productId, kind, qty, note, photoUrl) =>
      run(c, supabase.from('order_issues').insert({ order_id: orderId, product_id: productId, kind, qty, note: note || null, photo_url: photoUrl ?? null })),
    deliveryDate: (link) => nextDeliveryDate(link.deliveryDays, new Date(), lineOf(link.lineId)?.orderCutoff),
    cutoffOf: (link) => lineOf(link.lineId)?.orderCutoff,
    // §102. գծում օրեր և ժամ չկան → առաքումը՝ ըստ պայմանավորվածության (ոչ թե «վաղը»)
    deliveryText: (shopId, firmId, date) => {
      const link = c.links.find((l) => l.shopId === shopId && l.firmId === firmId);
      if (link && !link.deliveryDays.length && !lineOf(link.lineId)?.orderCutoff) return t('ըստ պայմանավորվածության');
      return deliveryLabel(date ? new Date(date + 'T00:00:00') : link ? nextDeliveryDate(link.deliveryDays, new Date(), lineOf(link.lineId)?.orderCutoff) : new Date());
    },
    forwardCandidates: (order) => {
      const me = c.me;
      if (!me) return [];
      const link = c.links.find((x) => x.shopId === order.shopId && x.firmId === order.firmId);
      const suggested = new Set([lineOf(link?.lineId)?.driverId, me.defaultForwardToId].filter(Boolean) as string[]);
      return c.employees
        // ֆիրմայի բոլոր ներքին աշխատողներն ու վարորդները; գծի վարորդը՝ առաջինը
        .filter((x) => x.id !== me.id && x.firmId === me.firmId && x.active !== false && (x.role === 'staff' || x.role === 'driver'))
        .map((x) => ({ employee: x, suggested: suggested.has(x.id) }))
        .sort((a, b) => Number(b.suggested) - Number(a.suggested));
    },
  };
}
