-- Խանութը կարող է փոխել իր լոգոն (SPEC §52, կետ 6). logo_url-ը բացակայում էր UPDATE-ի թույլատրված սյուներից,
-- այդ պատճառով նկարը վերբեռնվում էր, բայց խանութին չէր կցվում։ RLS-ը (shops_update_own՝ is_shop_member) չի փոխվում։
grant update (logo_url) on shops to authenticated;
