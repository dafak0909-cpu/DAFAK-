-- Lock down financial ledgers: mutations must pass through transactional RPCs.
drop policy if exists payments_staff_insert on public.payments;
drop policy if exists payments_staff_update on public.payments;
drop policy if exists payments_manager_delete on public.payments;
create policy "business members view payments" on public.payments for select to authenticated using(public.is_business_member(business_id));
drop policy if exists invoice_items_staff_insert on public.invoice_items;
drop policy if exists invoice_items_staff_update on public.invoice_items;
drop policy if exists invoice_items_manager_delete on public.invoice_items;
create policy "business members view invoice items" on public.invoice_items for select to authenticated using(public.is_business_member(business_id));
drop policy if exists stock_movements_staff_insert on public.stock_movements;
drop policy if exists stock_movements_staff_update on public.stock_movements;
drop policy if exists stock_movements_manager_delete on public.stock_movements;
create policy "business members view stock movements" on public.stock_movements for select to authenticated using(public.is_business_member(business_id));
drop policy if exists subscriptions_staff_insert on public.subscriptions;
drop policy if exists subscriptions_staff_update on public.subscriptions;
drop policy if exists subscriptions_manager_delete on public.subscriptions;
create policy "business owners view subscriptions" on public.subscriptions for select to authenticated using(public.is_business_member(business_id));
drop policy if exists payment_records_staff_insert on public.payment_records;
drop policy if exists payment_records_staff_update on public.payment_records;
drop policy if exists payment_records_manager_delete on public.payment_records;
drop policy if exists payment_records_member_select on public.payment_records;
create policy "business owners view payment records" on public.payment_records for select to authenticated using(public.is_business_member(business_id));
create policy "business owners submit payment records" on public.payment_records for insert to authenticated with check(public.has_business_role(business_id,array['owner','manager']::public.member_role[]) and status='pending');
drop policy if exists "platform admins review payment records" on public.payment_records;
create policy "platform admins review payment records" on public.payment_records for update to authenticated using(exists(select 1 from public.platform_admins a where a.user_id=auth.uid())) with check(exists(select 1 from public.platform_admins a where a.user_id=auth.uid()));
-- Product price and inventory changes are made through controlled stock functions; do not allow employee direct update.
drop policy if exists products_staff_update on public.products;
drop policy if exists products_manager_delete on public.products;
create policy "owners managers accountants update products" on public.products for update to authenticated using(public.has_business_role(business_id,array['owner','manager','accountant']::public.member_role[])) with check(public.has_business_role(business_id,array['owner','manager','accountant']::public.member_role[]));
-- Never allow direct edits to an invoice after it has been posted.
drop policy if exists invoices_staff_update on public.invoices;
drop policy if exists invoices_manager_delete on public.invoices;
create policy "business members read invoices" on public.invoices for select to authenticated using(public.is_business_member(business_id));
