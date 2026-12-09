-- Idempotent invoice submission: a retry after a lost network response returns
-- the original invoice instead of creating a second sale or decrementing stock twice.
create table public.financial_request_deduplication (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  request_id uuid not null,
  operation text not null check (operation in ('sales_invoice')),
  payload_hash text not null,
  response_id uuid not null,
  created_at timestamptz not null default now(),
  unique (business_id,user_id,operation,request_id)
);
alter table public.financial_request_deduplication enable row level security;
-- No client-side table policies: access is through the validated RPC only.
create or replace function public.create_sales_invoice_idempotent(
 p_request_id uuid,
 p_business_id uuid,
 p_customer_id uuid,
 p_invoice_number text,
 p_items jsonb,
 p_paid_amount numeric default 0,
 p_notes text default null
) returns uuid
language plpgsql security definer set search_path=public as $$
declare
 v_hash text;
 v_existing public.financial_request_deduplication%rowtype;
 v_invoice_id uuid;
begin
 if auth.uid() is null then raise exception 'يجب تسجيل الدخول'; end if;
 if p_request_id is null then raise exception 'معرف الطلب مطلوب'; end if;
 if not public.has_business_role(p_business_id,array['owner','manager','accountant']::public.member_role[]) then
  raise exception 'غير مصرح بإنشاء فاتورة لهذا النشاط';
 end if;
 v_hash:=encode(digest(convert_to(jsonb_build_object(
  'business_id',p_business_id,'customer_id',p_customer_id,'invoice_number',p_invoice_number,
  'items',p_items,'paid_amount',p_paid_amount,'notes',p_notes
 )::text,'UTF8'),'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text||':'||p_business_id::text||':sales_invoice:'||p_request_id::text,0));
 select * into v_existing from public.financial_request_deduplication
 where business_id=p_business_id and user_id=auth.uid() and operation='sales_invoice' and request_id=p_request_id;
 if found then
  if v_existing.payload_hash<>v_hash then raise exception 'معرف الطلب مستخدم لبيانات فاتورة مختلفة'; end if;
  return v_existing.response_id;
 end if;
 v_invoice_id:=public.create_sales_invoice(p_business_id,p_customer_id,p_invoice_number,p_items,p_paid_amount,p_notes);
 insert into public.financial_request_deduplication(business_id,user_id,request_id,operation,payload_hash,response_id)
 values(p_business_id,auth.uid(),p_request_id,'sales_invoice',v_hash,v_invoice_id);
 return v_invoice_id;
end $$;
revoke all on function public.create_sales_invoice_idempotent(uuid,uuid,uuid,text,jsonb,numeric,text) from public;
grant execute on function public.create_sales_invoice_idempotent(uuid,uuid,uuid,text,jsonb,numeric,text) to authenticated;
