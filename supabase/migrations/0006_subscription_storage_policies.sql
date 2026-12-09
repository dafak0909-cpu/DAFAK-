-- Admin-only read access and private proof storage policies.
create policy "platform admins read payment submissions" on public.payment_records for select to authenticated using (exists(select 1 from public.platform_admins a where a.user_id=auth.uid()));
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('subscription-proofs','subscription-proofs',false,5242880,array['image/jpeg','image/png','application/pdf'])
on conflict(id) do nothing;
create policy "members upload own subscription proof" on storage.objects for insert to authenticated
with check(bucket_id='subscription-proofs' and public.is_business_member((storage.foldername(name))[1]::uuid));
create policy "members and admins read subscription proof" on storage.objects for select to authenticated
using(bucket_id='subscription-proofs' and (public.is_business_member((storage.foldername(name))[1]::uuid) or exists(select 1 from public.platform_admins a where a.user_id=auth.uid())));
