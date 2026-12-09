-- Ensure security-critical policies and RPC grants are consistent on a fresh database.
drop policy if exists "platform admins review payment records" on public.payment_records;
drop policy if exists "platform administrators review payment records" on public.payment_records;
create policy "platform administrators review payment records" on public.payment_records
 for update to authenticated
 using(exists(select 1 from public.platform_admins a where a.user_id=auth.uid()))
 with check(exists(select 1 from public.platform_admins a where a.user_id=auth.uid()));
-- Only a platform administrator may review a subscription proof.
revoke all on function public.review_subscription_payment(uuid,boolean) from public;
grant execute on function public.review_subscription_payment(uuid,boolean) to authenticated;
-- Revoke direct mutation paths for payment evidence; submissions use the validated RPC.
drop policy if exists "business owners submit payment records" on public.payment_records;
drop policy if exists "platform admins read payment submissions" on public.payment_records;
drop policy if exists "business owners view own subscription payment records" on public.payment_records;
drop policy if exists "business owners view payment records" on public.payment_records;
drop policy if exists "platform administrators review payment records" on public.payment_records;
create policy "business members and platform admins read payment records" on public.payment_records
 for select to authenticated using(
  public.is_business_member(business_id) or exists(select 1 from public.platform_admins a where a.user_id=auth.uid())
 );
create policy "platform administrators review payment records" on public.payment_records
 for update to authenticated
 using(exists(select 1 from public.platform_admins a where a.user_id=auth.uid()))
 with check(exists(select 1 from public.platform_admins a where a.user_id=auth.uid()));
-- Make sure no direct client inserts can bypass subscription proof validation.
