begin;
select plan(25);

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
insert into public.suppliers(id,business_id,name) values
  ('77777777-7777-4777-8777-777777777777','22222222-2222-4222-8222-222222222222','Test supplier');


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

-- Expense writes are idempotent and reject a reused key with changed data.
create temporary table test_expense_ids(id uuid);
insert into test_expense_ids
select public.register_expense_idempotent(
  '88888888-8888-4888-8888-888888888888',
  '22222222-2222-4222-8222-222222222222','Test expense',12.50,null
);
select is(
  public.register_expense_idempotent(
    '88888888-8888-4888-8888-888888888888',
    '22222222-2222-4222-8222-222222222222','Test expense',12.50,null
  ),
  (select id from test_expense_ids),
  'a repeated expense request returns the original expense id'
);
select is(
  (select count(*)::integer from public.expenses where business_id='22222222-2222-4222-8222-222222222222' and title='Test expense'),
  1,
  'a repeated expense request creates only one expense'
);
select throws_ok(
  $q$select public.register_expense_idempotent(
    '88888888-8888-4888-8888-888888888888',
    '22222222-2222-4222-8222-222222222222','Changed expense',12.50,null
  )$q$,
  'P0001',
  'معرف الطلب مستخدم لبيانات مصروف مختلفة',
  'an expense request id cannot be reused with a changed payload'
);

-- Supplier purchases update inventory and their stock ledger only once.
create temporary table test_purchase_ids(id uuid);
insert into test_purchase_ids
select public.create_purchase_idempotent(
  '99999999-9999-4999-8999-999999999999',
  '22222222-2222-4222-8222-222222222222',
  '77777777-7777-4777-8777-777777777777','PUR-ONCE',
  '[{"product_id":"33333333-3333-4333-8333-333333333333","quantity":2,"unit_cost":1}]'::jsonb,
  0,null
);
select is(
  public.create_purchase_idempotent(
    '99999999-9999-4999-8999-999999999999',
    '22222222-2222-4222-8222-222222222222',
    '77777777-7777-4777-8777-777777777777','PUR-ONCE',
    '[{"product_id":"33333333-3333-4333-8333-333333333333","quantity":2,"unit_cost":1}]'::jsonb,
    0,null
  ),
  (select id from test_purchase_ids),
  'a repeated purchase request returns the original purchase id'
);
select is(
  (select count(*)::integer from public.purchases where purchase_number='PUR-ONCE'),
  1,
  'a repeated purchase request creates one purchase'
);
select is(
  (select quantity from public.products where id='33333333-3333-4333-8333-333333333333'),
  10.000::numeric,
  'a repeated purchase request increases stock only once'
);
select is(
  (select count(*)::integer from public.stock_movements where reference_id=(select id from test_purchase_ids) and reason='purchase'),
  1,
  'a repeated purchase request creates one stock ledger movement'
);
select is(
  (select count(*)::integer from public.purchase_items where purchase_id=(select id from test_purchase_ids)),
  1,
  'a repeated purchase request creates one purchase item'
);

-- Customer collections are recorded once and cannot exceed invoice balance.
create temporary table test_invoice_payment_ids(id uuid);
insert into test_invoice_payment_ids
select public.record_invoice_payment_idempotent(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '22222222-2222-4222-8222-222222222222',
  (select id from test_invoice_ids),1.50,'cash',null
);
select is(
  public.record_invoice_payment_idempotent(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '22222222-2222-4222-8222-222222222222',
    (select id from test_invoice_ids),1.50,'cash',null
  ),
  (select id from test_invoice_payment_ids),
  'a repeated invoice collection returns the original payment id'
);
select is(
  (select count(*)::integer from public.payments where invoice_id=(select id from test_invoice_ids)),
  1,
  'a repeated invoice collection creates one payment record'
);
select is(
  (select paid_total from public.invoices where id=(select id from test_invoice_ids)),
  1.50::numeric,
  'a repeated invoice collection updates the receivable once'
);
select throws_ok(
  $q$select public.record_invoice_payment_idempotent(
    'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    '22222222-2222-4222-8222-222222222222',
    (select id from test_invoice_ids),1.60,'cash',null
  )$q$,
  'P0001',
  'معرف الطلب مستخدم لبيانات تحصيل مختلفة',
  'an invoice collection request id cannot be reused with a changed payload'
);

-- Supplier settlements are also idempotent.
create temporary table test_supplier_payment_ids(id uuid);
insert into test_supplier_payment_ids
select public.record_supplier_payment_idempotent(
  'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  '22222222-2222-4222-8222-222222222222',
  (select id from test_purchase_ids),1.00,'cash',null
);
select is(
  public.record_supplier_payment_idempotent(
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    '22222222-2222-4222-8222-222222222222',
    (select id from test_purchase_ids),1.00,'cash',null
  ),
  (select id from test_supplier_payment_ids),
  'a repeated supplier settlement returns the original payment id'
);
select is(
  (select count(*)::integer from public.supplier_payments where purchase_id=(select id from test_purchase_ids)),
  1,
  'a repeated supplier settlement creates one payment record'
);
select is(
  (select paid_total from public.purchases where id=(select id from test_purchase_ids)),
  1.00::numeric,
  'a repeated supplier settlement updates the payable balance once'
);
select throws_ok(
  $q$select public.record_supplier_payment_idempotent(
    'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    '22222222-2222-4222-8222-222222222222',
    (select id from test_purchase_ids),0.90,'cash',null
  )$q$,
  'P0001',
  'معرف الطلب مستخدم لبيانات سداد مختلفة',
  'a supplier settlement request id cannot be reused with a changed payload'
);

select * from finish();
rollback;
