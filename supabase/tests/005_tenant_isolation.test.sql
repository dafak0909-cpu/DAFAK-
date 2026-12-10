begin;
select plan(9);

-- Two unrelated tenants: an authenticated owner of A must never see B's records.
insert into auth.users(
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values
  ('21111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'tenant-a@dafak.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()),
  ('22111111-1111-4111-8111-111111111111','authenticated','authenticated',
   'tenant-b@dafak.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now());

insert into public.businesses(id,name) values
  ('23111111-1111-4111-8111-111111111111','DAFAK tenant A'),
  ('23222222-2222-4222-8222-222222222222','DAFAK tenant B');

insert into public.business_members(business_id,user_id,role) values
  ('23111111-1111-4111-8111-111111111111','21111111-1111-4111-8111-111111111111','owner'),
  ('23222222-2222-4222-8222-222222222222','22111111-1111-4111-8111-111111111111','owner');

insert into public.customers(id,business_id,name) values
  ('24111111-1111-4111-8111-111111111111','23111111-1111-4111-8111-111111111111','Customer A'),
  ('24222222-2222-4222-8222-222222222222','23222222-2222-4222-8222-222222222222','Customer B');
insert into public.suppliers(id,business_id,name) values
  ('25111111-1111-4111-8111-111111111111','23111111-1111-4111-8111-111111111111','Supplier A'),
  ('25222222-2222-4222-8222-222222222222','23222222-2222-4222-8222-222222222222','Supplier B');
insert into public.products(id,business_id,name) values
  ('26111111-1111-4111-8111-111111111111','23111111-1111-4111-8111-111111111111','Product A'),
  ('26222222-2222-4222-8222-222222222222','23222222-2222-4222-8222-222222222222','Product B');
insert into public.invoices(id,business_id,invoice_number) values
  ('27111111-1111-4111-8111-111111111111','23111111-1111-4111-8111-111111111111','A-001'),
  ('27222222-2222-4222-8222-222222222222','23222222-2222-4222-8222-222222222222','B-001');
insert into public.expenses(id,business_id,title,amount) values
  ('28111111-1111-4111-8111-111111111111','23111111-1111-4111-8111-111111111111','Expense A',10),
  ('28222222-2222-4222-8222-222222222222','23222222-2222-4222-8222-222222222222','Expense B',10);

insert into public.purchases(id,business_id,supplier_id,purchase_number,subtotal,total,paid_total,status) values
  ('29111111-1111-4111-8111-111111111111','23111111-1111-4111-8111-111111111111','25111111-1111-4111-8111-111111111111','PA-001',10,10,0,'unpaid'),
  ('29222222-2222-4222-8222-222222222222','23222222-2222-4222-8222-222222222222','25222222-2222-4222-8222-222222222222','PB-001',10,10,0,'unpaid');
insert into public.purchase_items(id,business_id,purchase_id,product_id,description,quantity,unit_cost,line_total) values
  ('2a111111-1111-4111-8111-111111111111','23111111-1111-4111-8111-111111111111','29111111-1111-4111-8111-111111111111','26111111-1111-4111-8111-111111111111','Product A',1,10,10),
  ('2a222222-2222-4222-8222-222222222222','23222222-2222-4222-8222-222222222222','29222222-2222-4222-8222-222222222222','26222222-2222-4222-8222-222222222222','Product B',1,10,10);
insert into public.supplier_payments(id,business_id,purchase_id,amount,method) values
  ('2b111111-1111-4111-8111-111111111111','23111111-1111-4111-8111-111111111111','29111111-1111-4111-8111-111111111111',2,'cash'),
  ('2b222222-2222-4222-8222-222222222222','23222222-2222-4222-8222-222222222222','29222222-2222-4222-8222-222222222222',2,'cash');

set local role authenticated;
select set_config('request.jwt.claim.sub','21111111-1111-4111-8111-111111111111',true);

select is((select count(*)::int from public.businesses),1,'business list is isolated to the signed-in tenant');
select is((select count(*)::int from public.customers),1,'customer records are isolated to the signed-in tenant');
select is((select count(*)::int from public.suppliers),1,'supplier records are isolated to the signed-in tenant');
select is((select count(*)::int from public.products),1,'product and inventory records are isolated to the signed-in tenant');
select is((select count(*)::int from public.invoices),1,'sales invoices are isolated to the signed-in tenant');
select is((select count(*)::int from public.expenses),1,'expense records are isolated to the signed-in tenant');

select is((select count(*)::int from public.purchases),1,'purchase records are isolated to the signed-in tenant');
select is((select count(*)::int from public.purchase_items),1,'purchase line items are isolated to the signed-in tenant');
select is((select count(*)::int from public.supplier_payments),1,'supplier payment records are isolated to the signed-in tenant');

select * from finish();
rollback;
