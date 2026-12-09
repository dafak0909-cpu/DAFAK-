begin;
select plan(9);

insert into auth.users(
  id,aud,role,email,encrypted_password,email_confirmed_at,
  raw_app_meta_data,raw_user_meta_data,created_at,updated_at
) values (
  '11111111-1111-4111-8111-111111111111','authenticated','authenticated',
  'offline-test@dafak.invalid','',now(),'{}'::jsonb,'{}'::jsonb,now(),now()
);
insert into public.businesses(id,name) values
  ('22222222-2222-4222-8222-222222222222','DAFAK integration test');
insert into public.business_members(business_id,user_id,role) values
  ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','owner');
insert into public.products(id,business_id,name,cost_price,sale_price,quantity) values
  ('33333333-3333-4333-8333-333333333333','22222222-2222-4222-8222-222222222222','Regular item',1,2,10),
  ('44444444-4444-4444-8444-444444444444','22222222-2222-4222-8222-222222222222','Limited item',1,2,3);
select set_config('request.jwt.claim.sub','11111111-1111-4111-8111-111111111111',true);

create temporary table test_invoice_ids(id uuid);
insert into test_invoice_ids
select public.create_sales_invoice_idempotent(
  '55555555-5555-4555-8555-555555555555',
  '22222222-2222-4222-8222-222222222222',null,'TEST-ONCE',
  '[{"product_id":"33333333-3333-4333-8333-333333333333","description":"Regular item","quantity":2,"unit_price":2}]'::jsonb,
  0,null
);

select is(
  public.create_sales_invoice_idempotent(
    '55555555-5555-4555-8555-555555555555',
    '22222222-2222-4222-8222-222222222222',null,'TEST-ONCE',
    '[{"product_id":"33333333-3333-4333-8333-333333333333","description":"Regular item","quantity":2,"unit_price":2}]'::jsonb,
    0,null
  ),
  (select id from test_invoice_ids),
  'a repeated invoice request returns the original invoice id'
);
select is(
  (select count(*)::integer from public.invoices where business_id='22222222-2222-4222-8222-222222222222'),
  1,
  'a repeated request does not create a second invoice'
);
select is(
  (select quantity from public.products where id='33333333-3333-4333-8333-333333333333'),
  8.000::numeric,
  'a repeated request decrements stock only once'
);
select is(
  (select response_id from public.financial_request_deduplication where request_id='55555555-5555-4555-8555-555555555555'),
  (select id from test_invoice_ids),
  'the idempotency ledger stores the original response'
);
select throws_ok(
  $$select public.create_sales_invoice_idempotent(
    '55555555-5555-4555-8555-555555555555',
    '22222222-2222-4222-8222-222222222222',null,'TEST-ONCE',
    '[{"product_id":"33333333-3333-4333-8333-333333333333","description":"Regular item","quantity":2,"unit_price":2}]'::jsonb,
    1,null
  )$$,
  'P0001',
  'معرف الطلب مستخدم لبيانات فاتورة مختلفة',
  'reusing a request id with a different payload is rejected'
);
select throws_ok(
  $$select public.create_sales_invoice_idempotent(
    '66666666-6666-4666-8666-666666666666',
    '22222222-2222-4222-8222-222222222222',null,'TEST-OVERSELL',
    '[{"product_id":"44444444-4444-4444-8444-444444444444","description":"Limited item","quantity":2,"unit_price":2},{"product_id":"44444444-4444-4444-8444-444444444444","description":"Limited item","quantity":2,"unit_price":2}]'::jsonb,
    0,null
  )$$,
  'P0001',
  'المخزون غير كافٍ للمنتج: Limited item',
  'duplicate invoice lines cannot oversell combined available stock'
);
select is(
  (select quantity from public.products where id='44444444-4444-4444-8444-444444444444'),
  3.000::numeric,
  'a rejected oversell leaves stock unchanged'
);
select is(
  (select count(*)::integer from public.invoices where invoice_number='TEST-OVERSELL'),
  0,
  'a rejected oversell leaves no partial invoice'
);
select is(
  (select count(*)::integer from public.stock_movements where product_id='33333333-3333-4333-8333-333333333333'),
  1,
  'the stock ledger records exactly one sale movement for the idempotent invoice'
);
select * from finish();
rollback;
