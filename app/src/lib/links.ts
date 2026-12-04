// Կայքի հասցեն (հրավերի հղումների համար)
export const SITE = 'https://aramid-ops.github.io/my-first-project';
export const inviteLink = (code: string) => `${SITE}/signup?code=${code}`;
/** Գաղտնաբառի վերականգնման նամակի հղումը բացում է այս էջը (Supabase → Redirect URLs-ում թույլատրված է) */
export const resetLink = `${SITE}/reset`;
export const directorLink = (code: string) => `${SITE}/director?code=${code}`;
