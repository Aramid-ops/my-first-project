// Կայքի հասցեն (հրավերի հղումների համար)
export const SITE = 'https://aramid-ops.github.io/my-first-project';
export const inviteLink = (code: string) => `${SITE}/signup?code=${code}`;
/** արդեն գրանցվածին՝ բացում է «💼 Աշխատանք»-ը և ինքնաբերաբար միանում (SPEC §94) */
export const joinLink = (code: string) => `${SITE}/work?invite=${code}`;
/** հրավերի տեքստը՝ նոր և արդեն գրանցված մարդու համար */
export const inviteText = (who: string, code: string) =>
  `${who} «Մատակարար»-ում։ Կոդը՝ ${code} (48 ժամ)։\nՆոր եք՝ գրանցվեք՝ ${inviteLink(code)}\nԱրդեն գրանցված եք՝ ${joinLink(code)} կամ հավելվածում «💼 Աշխատանք» → «🔑 Հրավերի կոդ»`;
/** Գաղտնաբառի վերականգնման նամակի հղումը բացում է այս էջը (Supabase → Redirect URLs-ում թույլատրված է) */
export const resetLink = `${SITE}/reset`;
/** §154. 📲 մենեջերը հրավիրում է սպառողին. նորը՝ գրանցում + միանալու հայտ, գրանցվածը՝ մատակարարի էջը */
export const shopInviteText = (firm: string, firmId: string, mgrId: string) =>
  `Բարև։ «${firm}»-ը հրավիրում է ձեզ պատվիրել «Մատակարար» հավելվածով՝ գները, պատվերներն ու պարտքը մեկ տեղում։\nՆոր եք՝ գրանցվեք՝ ${SITE}/signup?mgr=${mgrId}\nԱրդեն գրանցված եք՝ ${SITE}/shop/firm/${firmId}`;
export const directorLink = (code: string) => `${SITE}/director?code=${code}`;
