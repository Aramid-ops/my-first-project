// Կայքի հասցեն (հրավերի հղումների համար)
export const SITE = 'https://aramid-ops.github.io/my-first-project';
/** SPEC §84.6. Հրավերի հղում. մուտք գործածը միանում է ինքնաբերաբար, նորը՝ գրանցվում, հետո միանում */
export const inviteLink = (code: string) => `${SITE}/join?code=${code}`;
/** Գաղտնաբառի վերականգնման նամակի հղումը բացում է այս էջը (Supabase → Redirect URLs-ում թույլատրված է) */
export const resetLink = `${SITE}/reset`;
export const directorLink = (code: string) => `${SITE}/director?code=${code}`;
