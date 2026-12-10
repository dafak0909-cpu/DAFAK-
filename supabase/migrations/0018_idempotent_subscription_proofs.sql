-- Make subscription proof submission safe to retry after interrupted uploads or lost RPC responses.
alter table public.financial_request_deduplication
  drop constraint if exists financial_request_deduplication_operation_check;
alter table public.financial_request_deduplication
  add constraint financial_request_deduplication_operation_check
  check (operation in ('sales_invoice','invoice_payment','expense','purchase','supplier_payment','subscription_proof'));

create or replace function public.submit_subscription_proof_idempotent(
 p_request_id uuid,p_business_id uuid,p_plan_code text,p_provider text,
 p_sender_phone text,p_reference text,p_proof_path text
) returns uuid
language plpgsql security definer set search_path=public as $$
declare
 v_hash text;
 v_existing public.financial_request_deduplication%rowtype;
 v_result uuid;
begin
 if auth.uid() is null or p_request_id is null then
  raise exception 'جلسة الدخول ومعرف الطلب مطلوبان';
 end if;
 if not public.has_business_role(p_business_id,array['owner','manager']::public.member_role[]) then
  raise exception 'يجب أن تكون مالك النشاط أو مديره';
 end if;
 if p_proof_path is null or split_part(p_proof_path,'/',1)<>p_business_id::text then
  raise exception 'مسار إثبات الدفع غير صالح';
 end if;
 if not exists(select 1 from storage.objects where bucket_id='subscription-proofs' and name=p_proof_path) then
  raise exception 'لم يتم رفع إثبات الدفع';
 end if;
 v_hash:=encode(digest(convert_to(jsonb_build_object(
  'business_id',p_business_id,'plan_code',p_plan_code,'provider',p_provider,
  'sender_phone',p_sender_phone,'reference',p_reference,'proof_path',p_proof_path
 )::text,'UTF8'),'sha256'),'hex');
 perform pg_advisory_xact_lock(hashtextextended(
  auth.uid()::text||':'||p_business_id::text||':subscription_proof:'||p_request_id::text,0));
 select * into v_existing from public.financial_request_deduplication
 where business_id=p_business_id and user_id=auth.uid()
  and operation='subscription_proof' and request_id=p_request_id;
 if found then
  if v_existing.payload_hash<>v_hash then
   raise exception 'معرف الطلب مستخدم لبيانات اشتراك مختلفة';
  end if;
  return v_existing.response_id;
 end if;
 v_result:=public.submit_subscription_proof(
  p_business_id,p_plan_code,p_provider,p_sender_phone,p_reference,p_proof_path
 );
 insert into public.financial_request_deduplication(
  business_id,user_id,request_id,operation,payload_hash,response_id
 ) values(p_business_id,auth.uid(),p_request_id,'subscription_proof',v_hash,v_result);
 return v_result;
end $$;

revoke all on function public.submit_subscription_proof_idempotent(uuid,uuid,text,text,text,text,text) from public, anon;
grant execute on function public.submit_subscription_proof_idempotent(uuid,uuid,text,text,text,text,text) to authenticated;
