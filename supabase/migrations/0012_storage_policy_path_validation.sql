drop policy if exists "members upload own subscription proof" on storage.objects;
drop policy if exists "members and admins read subscription proof" on storage.objects;
create policy "members upload own subscription proof" on storage.objects for insert to authenticated
with check(bucket_id='subscription-proofs' and exists(select 1 from public.business_members m where m.business_id::text=(storage.foldername(name))[1] and m.user_id=auth.uid()));
create policy "members and admins read subscription proof" on storage.objects for select to authenticated
using(bucket_id='subscription-proofs' and (exists(select 1 from public.business_members m where m.business_id::text=(storage.foldername(name))[1] and m.user_id=auth.uid()) or exists(select 1 from public.platform_admins a where a.user_id=auth.uid())));
