import { t } from './i18n';
// Կայքի հասցեն (հրավերի հղումների համար)
const SITE = 'https://aramid-ops.github.io/my-first-project';
export const inviteLink = (code: string) => `${SITE}/signup?code=${code}`;
/** արդեն գրանցվածին՝ բացում է «💼 Աշխատանք»-ը և ինքնաբերաբար միանում (SPEC §94) */
const joinLink = (code: string) => `${SITE}/work?invite=${code}`;
/** հրավերի տեքստը՝ նոր և արդեն գրանցված մարդու համար */
export const inviteText = (who: string, code: string) =>
  t('{who} «Մատակարար»-ում։ Կոդը՝ {code} (48 ժամ)։\nՆոր եք՝ գրանցվեք՝ {a}\nԱրդեն գրանցված եք՝ {b} կամ հավելվածում «💼 Աշխատանք» → «🔑 Հրավերի կոդ»', { who, code, a: inviteLink(code), b: joinLink(code) });
/** Գաղտնաբառի վերականգնման նամակի հղումը բացում է այս էջը (Supabase → Redirect URLs-ում թույլատրված է) */
export const resetLink = `${SITE}/reset`;
/** §154. 📲 մենեջերը հրավիրում է գնորդին. նորը՝ գրանցում + միանալու հայտ, գրանցվածը՝ մատակարարի էջը */
export const shopInviteText = (firm: string, firmId: string, mgrId: string) =>
  t('Բարև։ «{firm}»-ը հրավիրում է ձեզ պատվիրել «Մատակարար» հավելվածով՝ գները, պատվերներն ու պարտքը մեկ տեղում։\nՆոր եք՝ գրանցվեք՝ {a}\nԱրդեն գրանցված եք՝ {b}', { firm, a: `${SITE}/signup?mgr=${mgrId}`, b: `${SITE}/shop/firm/${firmId}` });
export const directorLink = (code: string) => `${SITE}/director?code=${code}`;
