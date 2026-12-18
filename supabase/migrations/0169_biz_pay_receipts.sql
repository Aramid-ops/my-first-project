-- §212. Բիզնեսի հաշվետարը («💳 վճարել» թույլտվությամբ) կարող է կցել ու տեսնել կետի չեկերը
drop policy if exists receipts_upload on storage.objects;
create policy receipts_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'receipts' and (is_shop_member(((storage.foldername(name))[1])::uuid)
    or public.biz_can(((storage.foldername(name))[1])::uuid, 'pay')));
drop policy if exists receipts_read on storage.objects;
create policy receipts_read on storage.objects for select to authenticated using (
  bucket_id = 'receipts' and (is_shop_member(((storage.foldername(name))[1])::uuid)
    or public.biz_can(((storage.foldername(name))[1])::uuid, 'pay')
    or exists (select 1 from public.payments p where p.receipt_path = name and p.firm_id = (select (public.my_employee()).firm_id))));
