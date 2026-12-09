begin;
select plan(4);

select ok(
  to_regprocedure('public.create_sales_invoice_idempotent(uuid,uuid,uuid,text,jsonb,numeric,text)') is not null,
  'sales invoice idempotency RPC exists'
);
select ok(
  to_regprocedure('public.record_invoice_payment_idempotent(uuid,uuid,uuid,numeric,text,text)') is not null
  and to_regprocedure('public.register_expense_idempotent(uuid,uuid,text,numeric,text)') is not null
  and to_regprocedure('public.create_purchase_idempotent(uuid,uuid,uuid,text,jsonb,numeric,text)') is not null
  and to_regprocedure('public.record_supplier_payment_idempotent(uuid,uuid,uuid,numeric,text,text)') is not null,
  'financial idempotency RPCs exist'
);
select ok(
  to_regprocedure('public.submit_subscription_proof_idempotent(uuid,uuid,text,text,text,text,text)') is not null,
  'subscription proof idempotency RPC exists'
);
set local search_path = public, extensions;
select ok(
  length(encode(digest(convert_to('DAFAK pgTAP SHA-256 check','UTF8'),'sha256'),'hex')) = 64,
  'pgcrypto digest resolves in the configured extension search path'
);

select * from finish();
rollback;
