-- Keep pgcrypto resolvable inside SECURITY DEFINER idempotency RPCs.
-- Supabase commonly installs extensions in the "extensions" schema, while
-- the original wrappers restricted search_path to "public" only.
alter function public.create_sales_invoice_idempotent(uuid,uuid,uuid,text,jsonb,numeric,text)
  set search_path = public, extensions;
alter function public.record_invoice_payment_idempotent(uuid,uuid,uuid,numeric,text,text)
  set search_path = public, extensions;
alter function public.register_expense_idempotent(uuid,uuid,text,numeric,text)
  set search_path = public, extensions;
alter function public.create_purchase_idempotent(uuid,uuid,uuid,text,jsonb,numeric,text)
  set search_path = public, extensions;
alter function public.record_supplier_payment_idempotent(uuid,uuid,uuid,numeric,text,text)
  set search_path = public, extensions;
alter function public.submit_subscription_proof_idempotent(uuid,uuid,text,text,text,text,text)
  set search_path = public, extensions;

-- Fail the migration if the configured extension schemas cannot resolve
-- SHA-256, rather than discovering this only when a customer submits a write.
set local search_path = public, extensions;
do $$
begin
  perform encode(digest(convert_to('DAFAK idempotency smoke test','UTF8'),'sha256'),'hex');
end
$$;
