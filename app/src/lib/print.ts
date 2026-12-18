// 🖨 Տպել (կայքում՝ տպելու պատուհան / PDF, հեռախոսում՝ կիսվել տեքստով). SPEC §82
import { Platform, Share } from 'react-native';
import { currentLang, t } from './i18n';

export const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c] as string);

/** pages՝ ամեն մեկը առանձին էջի վրա (html), text՝ հեռախոսի համար */
export async function printPages(title: string, pages: string[], text: string) {
  if (Platform.OS === 'web') {
    const w = window.open('', '_blank');
    if (!w) return;
    w.document.write(`<!doctype html><meta charset="utf-8"><title>${esc(title)}</title>
<style>body{font-family:sans-serif}table{border-collapse:collapse;width:100%}td,th{border:1px solid #333;padding:6px;text-align:left}.page{page-break-after:always}.page:last-child{page-break-after:auto}</style>
${pages.map((p) => `<div class="page">${p}</div>`).join('')}`);
    w.document.close();
    w.print();
    return;
  }
  await Share.share({ message: text });
}

export type PrintOrder = { shop: string; warehouse: string; created_at: string; items: { name: string; unit: string | null; qty: number }[] };

const when = (iso: string) => new Date(iso).toLocaleString(currentLang() === 'ru' ? 'ru-RU' : 'hy-AM', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/** Ներքին պատվերի թերթիկ՝ «Տրված» և «Ստորագրություն» դատարկ սյուներով */
export function printInternalOrders(orders: PrintOrder[]) {
  const pages = orders.map((o) => `<h2>📦 ${esc(o.warehouse)} → 🏪 ${esc(o.shop)}</h2><p>${t('Պատվեր՝')} ${when(o.created_at)} · ${t('Հավաքեց՝')} ____________ · ${t('Ստացավ՝')} ____________</p>
<table><tr><th>#</th><th>${t('Ապրանք')}</th><th>${t('Միավոր')}</th><th>${t('Պատվիրված')}</th><th>${t('Տրված')}</th></tr>${o.items
    .map((it, i) => `<tr><td>${i + 1}</td><td>${esc(it.name)}</td><td>${esc(t(it.unit ?? ''))}</td><td>${it.qty}</td><td style="width:20%"></td></tr>`).join('')}</table>`);
  const text = orders.map((o) => `📦 ${o.warehouse} → 🏪 ${o.shop} · ${when(o.created_at)}\n` + o.items.map((it, i) => `${i + 1}. ${it.name} — ${it.qty} ${t(it.unit ?? '')}`).join('\n')).join('\n\n');
  return printPages(t('Ներքին պատվեր'), pages, text);
}
